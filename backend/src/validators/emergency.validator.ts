import { z } from 'zod';

export const inviteEmergencyContactSchema = z.object({
  contactEmail: z.string().trim().toLowerCase().email('Invalid contact email address'),
  waitingPeriodSeconds: z
    .number()
    .int()
    .min(1, 'Waiting period must be at least 1 second')
    .max(31536000, 'Waiting period cannot exceed 365 days'),
});

export const confirmEmergencyGrantSchema = z.object({
  authorizedItemCount: z.number().int().min(1, 'Select at least 1 vault item to authorize'),
  ephemeralPublicKey: z.string().min(40).max(2000),
  hkdfSalt: z.string().min(16).max(128),
  iv: z.string().min(12).max(64),
  encryptedPayload: z.string().min(16).max(500000),
  grantNonce: z.string().min(16).max(64),
});

export type InviteEmergencyContactInput = z.infer<typeof inviteEmergencyContactSchema>;
export type ConfirmEmergencyGrantInput = z.infer<typeof confirmEmergencyGrantSchema>;

