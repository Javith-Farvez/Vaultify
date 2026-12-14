import prisma from '../config/database.js';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors.js';
import { MAX_VAULT_PAYLOAD_BYTES, UpdateVaultInput } from '../validators/vault.validator.js';
import { logger } from '../utils/logger.js';

export class VaultService {
  /**
   * Retrieves the encrypted vault for an authenticated user.
   * Under NO circumstances does the backend inspect or attempt decryption.
   */
  public static async getVault(userId: string) {
    const vault = await prisma.vault.findUnique({
      where: { userId },
    });

    if (!vault) {
      throw new NotFoundError('Vault not found. Please initialize a vault first.');
    }

    let parsedBlob: unknown;
    try {
      parsedBlob = JSON.parse(vault.encryptedBlob);
    } catch {
      parsedBlob = vault.encryptedBlob;
    }

    return {
      id: vault.id,
      userId: vault.userId,
      version: vault.version,
      encryptedPayload: parsedBlob,
      createdAt: vault.createdAt,
      updatedAt: vault.updatedAt,
    };
  }

  /**
   * Updates the user's encrypted vault with strict atomic optimistic concurrency control (OCC).
   * Enforces expectedVersion in the database update WHERE clause inside a transaction so
   * concurrent requests with the same expectedVersion cannot overwrite one another.
   */
  public static async updateVault(userId: string, input: UpdateVaultInput) {
    const serializedPayload = JSON.stringify(input.encryptedPayload);
    const payloadByteSize = Buffer.byteLength(serializedPayload, 'utf8');

    if (payloadByteSize > MAX_VAULT_PAYLOAD_BYTES) {
      throw new ValidationError(
        `Payload size (${Math.round(payloadByteSize / 1024)} KB) exceeds maximum allowed limit (${MAX_VAULT_PAYLOAD_BYTES / 1024} KB)`
      );
    }

    const updatedVault = await prisma.$transaction(async (tx) => {
      const updateResult = await tx.vault.updateMany({
        where: {
          userId,
          version: input.expectedVersion,
        },
        data: {
          encryptedBlob: serializedPayload,
          version: {
            increment: 1,
          },
        },
      });

      if (updateResult.count !== 1) {
        const currentVault = await tx.vault.findUnique({
          where: { userId },
          select: { version: true },
        });
        if (!currentVault) {
          throw new NotFoundError('Vault does not exist. Initialize it first.');
        }
        throw new ConflictError(
          `Vault version conflict: server has version ${currentVault.version}, while request specified version ${input.expectedVersion}. Please sync latest vault before saving.`
        );
      }

      const freshVault = await tx.vault.findUnique({
        where: { userId },
        select: {
          id: true,
          version: true,
          updatedAt: true,
        },
      });

      if (!freshVault) {
        throw new NotFoundError('Vault does not exist. Initialize it first.');
      }

      await tx.securityEvent.create({
        data: {
          userId,
          eventType: 'VAULT_UPDATED',
          metadata: JSON.stringify({
            newVersion: freshVault.version,
            byteSize: payloadByteSize,
          }),
        },
      });

      return freshVault;
    });

    logger.info('Encrypted vault updated successfully', {
      userId,
      version: updatedVault.version,
      bytes: payloadByteSize,
    });

    return {
      id: updatedVault.id,
      version: updatedVault.version,
      updatedAt: updatedVault.updatedAt,
    };
  }

  /**
   * Initializes an empty encrypted vault for the user if one does not already exist.
   */
  public static async initializeVault(userId: string, initialPayload?: unknown) {
    const existing = await prisma.vault.findUnique({
      where: { userId },
    });

    if (existing) {
      return {
        id: existing.id,
        version: existing.version,
        updatedAt: existing.updatedAt,
        message: 'Vault already initialized',
      };
    }

    const defaultEmptyPayload = initialPayload || {
      version: 1,
      initialized: true,
      empty: true,
      createdAt: new Date().toISOString(),
    };

    const newVault = await prisma.vault.create({
      data: {
        userId,
        version: 1,
        encryptedBlob: JSON.stringify(defaultEmptyPayload),
      },
    });

    await prisma.securityEvent.create({
      data: {
        userId,
        eventType: 'VAULT_INITIALIZED',
      },
    });

    return {
      id: newVault.id,
      version: newVault.version,
      createdAt: newVault.createdAt,
    };
  }
}

