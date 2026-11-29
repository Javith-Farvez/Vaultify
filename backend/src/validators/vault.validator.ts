import { z } from 'zod';

// Maximum payload size for encrypted blob: 2MB limit
export const MAX_VAULT_PAYLOAD_BYTES = 2 * 1024 * 1024;

/**
 * Validates Base64 string format
 */
const base64Regex = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const base64String = z.string().refine((val) => val.length > 0 && base64Regex.test(val), {
  message: 'Must be a valid Base64 encoded string',
});

/**
 * Standard Encrypted Vault Payload Schema
 * Compliant with both Phase 2 envelope and Phase 3 nested structure
 */
export const encryptedVaultPayloadSchema = z.object({
  version: z.number().int().positive(),
  kdf: z
    .object({
      algorithm: z.string().default('PBKDF2'),
      hash: z.string().default('SHA-256'),
      iterations: z.number().int().min(1000),
      salt: base64String,
    })
    .optional(),
  encryption: z.object({
    algorithm: z.literal('AES-256-GCM'),
    iv: base64String,
    ciphertext: base64String,
    tag: base64String.optional(),
    aad: z.string().optional(),
  }),
});

export const updateVaultSchema = z.object({
  expectedVersion: z.number().int().positive({
    message: 'expectedVersion is required for optimistic concurrency check',
  }),
  encryptedPayload: encryptedVaultPayloadSchema,
});

export type EncryptedVaultPayload = z.infer<typeof encryptedVaultPayloadSchema>;
export type UpdateVaultInput = z.infer<typeof updateVaultSchema>;
