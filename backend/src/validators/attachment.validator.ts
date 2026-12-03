import { z } from 'zod';

export const MAX_ENCRYPTED_BLOB_CHARS = 900_000;

export const createAttachmentSchema = z.object({
  vaultItemId: z.string().min(1).max(120),
  encryptedMetadata: z.string().min(16).max(12000),
  ciphertextBlob: z
    .string()
    .min(16)
    .max(MAX_ENCRYPTED_BLOB_CHARS, 'Encrypted file exceeds 512 KB attachment limit'),
  iv: z.string().min(12).max(64),
  encryptedSizeBytes: z.number().int().min(1).max(700_000),
});

export type CreateAttachmentInput = z.infer<typeof createAttachmentSchema>;

