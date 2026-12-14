import { z } from 'zod';

/**
 * Shared Zod validation schema for Vaultify mobile account registration.
 */
export const registerFormSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
    email: z.string().trim().toLowerCase().email('Enter a valid email address'),
    masterPassword: z
      .string()
      .min(12, 'Master Password must be at least 12 characters')
      .max(128, 'Master Password must be at most 128 characters'),
    confirmPassword: z.string().min(1, 'Please confirm your Master Password'),
  })
  .refine((data) => data.masterPassword === data.confirmPassword, {
    message: 'Master Passwords do not match',
    path: ['confirmPassword'],
  });

export type RegisterFormValues = z.infer<typeof registerFormSchema>;

