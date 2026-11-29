import { z } from 'zod';

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().toLowerCase().email('Invalid email address format').max(255),
  authSalt: z.string().min(16, 'authSalt must be at least 16 characters Base64').max(255),
  authVerifier: z.string().min(32, 'authVerifier must be valid proof material').max(512),
});

export const challengeRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address format'),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address format'),
  challenge: z.string().min(32, 'Challenge string must be at least 32 characters'),
  clientResponse: z.string().min(32, 'clientResponse must be a valid HMAC proof'),
  totpCode: z.string().optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type ChallengeRequestInput = z.infer<typeof challengeRequestSchema>;
export type LoginInput = z.infer<typeof loginSchema>;

