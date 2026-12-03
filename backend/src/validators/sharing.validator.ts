import { z } from 'zod';

export const registerKeysSchema = z.object({
  ecdhPublicKey: z.string().min(40, 'Invalid ECDH public key').max(2000),
  encryptedEcdhPrivateKey: z.string().min(20, 'Invalid encrypted private key envelope').max(12000),
  keyFingerprint: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, 'keyFingerprint must be a 64-char SHA-256 hex digest'),
});

export const createShareSchema = z.object({
  recipientEmail: z.string().trim().toLowerCase().email('Invalid recipient email'),
  vaultItemId: z.string().min(1).max(120),
  ephemeralPublicKey: z.string().min(40).max(2000),
  hkdfSalt: z.string().min(16).max(128),
  iv: z.string().min(12).max(64),
  ciphertext: z.string().min(16).max(120000),
  shareNonce: z.string().min(16).max(64),
  senderSummaryBlob: z.string().min(16).max(12000),
  expiresInHours: z.number().min(0).max(8760).nullable().optional(),
});

export type RegisterKeysInput = z.infer<typeof registerKeysSchema>;
export type CreateShareInput = z.infer<typeof createShareSchema>;

