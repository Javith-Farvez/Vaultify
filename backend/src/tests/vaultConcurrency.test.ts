import { afterEach, describe, expect, it, vi } from 'vitest';
import prisma from '../config/database.js';
import { VaultService } from '../services/vault.service.js';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors.js';
import { MAX_VAULT_PAYLOAD_BYTES } from '../validators/vault.validator.js';

function makeEncryptedPayload(label: string) {
  return {
    version: 1,
    kdf: {
      algorithm: 'PBKDF2',
      hash: 'SHA-256',
      iterations: 600000,
      salt: Buffer.from(`salt-${label}`).toString('base64'),
    },
    encryption: {
      algorithm: 'AES-256-GCM' as const,
      iv: Buffer.from('123456789012').toString('base64'),
      ciphertext: Buffer.from(`cipher-${label}`).toString('base64'),
    },
  };
}

describe('VaultService.updateVault Atomic OCC Concurrency', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects one of two concurrent updates with the same expectedVersion and never overwrites newer ciphertext', async () => {
    const dbState = {
      id: 'vault-uuid-1',
      userId: 'user-uuid-1',
      version: 1,
      encryptedBlob: JSON.stringify(makeEncryptedPayload('initial')),
      updatedAt: new Date('2026-12-14T00:00:00.000Z'),
    };
    const recordedEvents: Array<{ eventType: string; metadata: string }> = [];

    // Simulate PostgreSQL row-level serialization of atomic updateMany({ where: { userId, version } })
    let txLock: Promise<void> = Promise.resolve();
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => {
      const releasePrev = txLock;
      let releaseNext!: () => void;
      txLock = new Promise<void>((resolve) => {
        releaseNext = resolve;
      });
      await releasePrev;

      try {
        const txMock = {
          vault: {
            updateMany: vi.fn(async ({ where, data }: any) => {
              if (where.userId === dbState.userId && where.version === dbState.version) {
                dbState.encryptedBlob = data.encryptedBlob;
                dbState.version += data.version.increment;
                dbState.updatedAt = new Date();
                return { count: 1 };
              }
              return { count: 0 };
            }),
            findUnique: vi.fn(async ({ where }: any) => {
              if (where.userId !== dbState.userId) return null;
              return {
                id: dbState.id,
                version: dbState.version,
                updatedAt: dbState.updatedAt,
              };
            }),
          },
          securityEvent: {
            create: vi.fn(async ({ data }: any) => {
              recordedEvents.push({
                eventType: data.eventType,
                metadata: data.metadata,
              });
              return data;
            }),
          },
        };
        return await callback(txMock);
      } finally {
        releaseNext();
      }
    });

    const firstPayload = makeEncryptedPayload('concurrent-A');
    const secondPayload = makeEncryptedPayload('concurrent-B');

    const [firstResult, secondResult] = await Promise.allSettled([
      VaultService.updateVault('user-uuid-1', {
        expectedVersion: 1,
        encryptedPayload: firstPayload,
      }),
      VaultService.updateVault('user-uuid-1', {
        expectedVersion: 1,
        encryptedPayload: secondPayload,
      }),
    ]);

    expect(firstResult.status).toBe('fulfilled');
    if (firstResult.status === 'fulfilled') {
      expect(firstResult.value.version).toBe(2);
    }

    expect(secondResult.status).toBe('rejected');
    if (secondResult.status === 'rejected') {
      expect(secondResult.reason).toBeInstanceOf(ConflictError);
      expect(secondResult.reason.message).toContain('server has version 2');
      expect(secondResult.reason.message).toContain('request specified version 1');
    }

    // Newer version 2 ciphertext stays intact and only 1 VAULT_UPDATED audit event was written
    expect(dbState.version).toBe(2);
    expect(dbState.encryptedBlob).toBe(JSON.stringify(firstPayload));
    expect(recordedEvents).toHaveLength(1);
    expect(recordedEvents[0].eventType).toBe('VAULT_UPDATED');
  });

  it('throws NotFoundError when no vault row exists for user', async () => {
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => {
      const txMock = {
        vault: {
          updateMany: vi.fn(async () => ({ count: 0 })),
          findUnique: vi.fn(async () => null),
        },
        securityEvent: {
          create: vi.fn(),
        },
      };
      return callback(txMock);
    });

    await expect(
      VaultService.updateVault('missing-user', {
        expectedVersion: 1,
        encryptedPayload: makeEncryptedPayload('missing'),
      })
    ).rejects.toThrow(NotFoundError);
  });

  it('rejects oversized encrypted vault payloads before executing DB transaction', async () => {
    const txSpy = vi.spyOn(prisma, '$transaction');
    const oversizedCipher = Buffer.alloc(MAX_VAULT_PAYLOAD_BYTES + 1024, 65).toString('base64');

    await expect(
      VaultService.updateVault('user-uuid-1', {
        expectedVersion: 1,
        encryptedPayload: {
          version: 1,
          encryption: {
            algorithm: 'AES-256-GCM',
            iv: Buffer.from('123456789012').toString('base64'),
            ciphertext: oversizedCipher,
          },
        },
      })
    ).rejects.toThrow(ValidationError);

    expect(txSpy).not.toHaveBeenCalled();
  });
});

