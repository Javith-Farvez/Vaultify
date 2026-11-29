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
   * Updates the user's encrypted vault with strict optimistic concurrency control (OCC).
   * Verifies maximum payload size and increments version monotonically.
   */
  public static async updateVault(userId: string, input: UpdateVaultInput) {
    const existingVault = await prisma.vault.findUnique({
      where: { userId },
    });

    if (!existingVault) {
      throw new NotFoundError('Vault does not exist. Initialize it first.');
    }

    // Optimistic Concurrency Control Check
    if (existingVault.version !== input.expectedVersion) {
      throw new ConflictError(
        `Vault version conflict: server has version ${existingVault.version}, while request specified version ${input.expectedVersion}. Please sync latest vault before saving.`
      );
    }

    const serializedPayload = JSON.stringify(input.encryptedPayload);
    const payloadByteSize = Buffer.byteLength(serializedPayload, 'utf8');

    if (payloadByteSize > MAX_VAULT_PAYLOAD_BYTES) {
      throw new ValidationError(
        `Payload size (${Math.round(payloadByteSize / 1024)} KB) exceeds maximum allowed limit (${MAX_VAULT_PAYLOAD_BYTES / 1024} KB)`
      );
    }

    const updatedVault = await prisma.vault.update({
      where: { userId },
      data: {
        encryptedBlob: serializedPayload,
        version: {
          increment: 1,
        },
      },
    });

    await prisma.securityEvent.create({
      data: {
        userId,
        eventType: 'VAULT_UPDATED',
        metadata: JSON.stringify({
          newVersion: updatedVault.version,
          byteSize: payloadByteSize,
        }),
      },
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

