import { z } from 'zod';

export const VAULT_CATEGORIES = [
  'General',
  'Work',
  'Personal',
  'Finance',
  'Social',
  'Development',
  'Shopping',
  'Other',
] as const;

export const CARD_BRANDS = [
  'Visa',
  'Mastercard',
  'Amex',
  'Discover',
  'Other',
] as const;

const optionalEmailSchema = z
  .string()
  .trim()
  .max(254, 'Email must be at most 254 characters')
  .refine((val) => val === '' || z.string().email().safeParse(val).success, {
    message: 'Invalid email address format',
  })
  .optional();

const optionalUrlSchema = z
  .string()
  .trim()
  .max(2048, 'URL must be at most 2048 characters')
  .refine(
    (val) => {
      if (!val) return true;
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'URL must start with http:// or https://' }
  )
  .optional();

const categorySchema = z
  .enum(VAULT_CATEGORIES)
  .or(z.string().trim().min(1).max(50))
  .default('General');

const tagsSchema = z
  .array(z.string().trim().min(1).max(32))
  .max(20, 'Maximum 20 tags allowed')
  .default([]);

export const passwordEntrySchema = z.object({
  id: z.string().uuid('Invalid record UUID'),
  websiteName: z
    .string()
    .trim()
    .min(1, 'Website / service name is required')
    .max(150, 'Website name must be at most 150 characters'),
  websiteUrl: optionalUrlSchema,
  username: z.string().trim().max(150, 'Username must be at most 150 characters').optional(),
  email: optionalEmailSchema,
  password: z
    .string()
    .min(1, 'Password is required')
    .max(512, 'Password must be at most 512 characters'),
  category: categorySchema,
  notes: z.string().max(10000, 'Notes must be at most 10,000 characters').optional(),
  tags: tagsSchema,
  favorite: z.boolean().default(false),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const noteEntrySchema = z.object({
  id: z.string().uuid('Invalid record UUID'),
  title: z
    .string()
    .trim()
    .min(1, 'Note title is required')
    .max(150, 'Note title must be at most 150 characters'),
  content: z
    .string()
    .min(1, 'Note content is required')
    .max(50000, 'Note content must be at most 50,000 characters'),
  category: categorySchema,
  tags: tagsSchema,
  favorite: z.boolean().default(false),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const identityEntrySchema = z.object({
  id: z.string().uuid('Invalid record UUID'),
  title: z
    .string()
    .trim()
    .min(1, 'Identity title is required')
    .max(150, 'Title must be at most 150 characters'),
  fullName: z
    .string()
    .trim()
    .min(1, 'Full name is required')
    .max(150, 'Full name must be at most 150 characters'),
  dateOfBirth: z
    .string()
    .trim()
    .max(20)
    .refine((val) => !val || /^\d{4}-\d{2}-\d{2}$/.test(val), {
      message: 'Date of birth must be in YYYY-MM-DD format',
    })
    .optional(),
  email: optionalEmailSchema,
  phone: z.string().trim().max(40, 'Phone must be at most 40 characters').optional(),
  address: z.string().trim().max(250, 'Address must be at most 250 characters').optional(),
  city: z.string().trim().max(100, 'City must be at most 100 characters').optional(),
  state: z.string().trim().max(100, 'State must be at most 100 characters').optional(),
  postalCode: z.string().trim().max(30, 'Postal code must be at most 30 characters').optional(),
  country: z.string().trim().max(100, 'Country must be at most 100 characters').optional(),
  category: categorySchema,
  notes: z.string().max(10000, 'Notes must be at most 10,000 characters').optional(),
  favorite: z.boolean().default(false),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const cardEntrySchema = z.object({
  id: z.string().uuid('Invalid record UUID'),
  title: z
    .string()
    .trim()
    .min(1, 'Card title is required')
    .max(150, 'Card title must be at most 150 characters'),
  cardholderName: z
    .string()
    .trim()
    .min(1, 'Cardholder name is required')
    .max(150, 'Cardholder name must be at most 150 characters'),
  cardNumber: z
    .string()
    .trim()
    .transform((v) => v.replace(/\s+/g, ''))
    .refine((v) => /^\d{12,19}$/.test(v), {
      message: 'Card number must contain 12 to 19 digits',
    }),
  expirationMonth: z
    .string()
    .trim()
    .refine((v) => /^(0[1-9]|1[0-2])$/.test(v), {
      message: 'Expiration month must be 01–12',
    }),
  expirationYear: z
    .string()
    .trim()
    .refine((v) => /^(\d{2}|\d{4})$/.test(v), {
      message: 'Expiration year must be YY or YYYY',
    }),
  cvv: z
    .string()
    .trim()
    .refine((v) => !v || /^\d{3,4}$/.test(v), {
      message: 'CVV must be 3 or 4 digits',
    })
    .optional(),
  cardType: z.enum(CARD_BRANDS).or(z.string().trim().min(1).max(30)).default('Visa'),
  category: categorySchema,
  notes: z.string().max(10000, 'Notes must be at most 10,000 characters').optional(),
  favorite: z.boolean().default(false),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const vaultDataSchema = z.object({
  schemaVersion: z.literal(1),
  entries: z.array(passwordEntrySchema),
  notes: z.array(noteEntrySchema),
  identities: z.array(identityEntrySchema),
  cards: z.array(cardEntrySchema),
  metadata: z.object({
    createdAt: z.string(),
    updatedAt: z.string(),
  }),
});

/**
 * Ensures all record IDs across a VaultData structure are unique.
 */
export function assertUniqueVaultIds(vault: z.infer<typeof vaultDataSchema>): void {
  const seen = new Set<string>();
  const all = [...vault.entries, ...vault.notes, ...vault.identities, ...vault.cards];
  for (const rec of all) {
    if (seen.has(rec.id)) {
      throw new Error(`Duplicate record identifier detected: ${rec.id}`);
    }
    seen.add(rec.id);
  }
}

