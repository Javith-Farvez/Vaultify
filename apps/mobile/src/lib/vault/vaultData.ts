import { z } from 'zod';
import {
  CardEntry,
  EncryptedVaultEnvelope,
  IdentityEntry,
  NoteEntry,
  PasswordEntry,
  VaultData,
  VaultItem,
  VaultItemType,
} from '../../types/vault';
import { bytesToHex, generateRandomBytes } from '../crypto/core';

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

export const CARD_BRANDS = ['Visa', 'Mastercard', 'Amex', 'Discover', 'Other'] as const;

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

const tagsSchema = z.array(z.string().trim().min(1).max(32)).max(20).default([]);

export const passwordEntrySchema = z.object({
  id: z.string().min(1),
  websiteName: z.string().trim().min(1, 'Website / service name is required').max(150),
  websiteUrl: optionalUrlSchema,
  username: z.string().trim().max(150).optional(),
  email: optionalEmailSchema,
  password: z.string().min(1, 'Password is required').max(512),
  category: categorySchema,
  notes: z.string().max(10000).optional(),
  tags: tagsSchema,
  favorite: z.boolean().default(false),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const noteEntrySchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1, 'Note title is required').max(150),
  content: z.string().min(1, 'Note content is required').max(50000),
  category: categorySchema,
  tags: tagsSchema,
  favorite: z.boolean().default(false),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const identityEntrySchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1, 'Identity label is required').max(150),
  fullName: z.string().trim().min(1, 'Full name is required').max(150),
  email: optionalEmailSchema,
  phone: z.string().trim().max(40).optional(),
  address: z.string().trim().max(300).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  postalCode: z.string().trim().max(30).optional(),
  country: z.string().trim().max(100).optional(),
  dateOfBirth: z.string().trim().max(30).optional(),
  category: categorySchema,
  notes: z.string().max(10000).optional(),
  favorite: z.boolean().default(false),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const cardEntrySchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1, 'Card nickname is required').max(150),
  cardholderName: z.string().trim().min(1, 'Cardholder name is required').max(150),
  cardNumber: z
    .string()
    .trim()
    .transform((s) => s.replace(/[\s-]/g, ''))
    .refine((val) => /^\d{12,19}$/.test(val), {
      message: 'Card number must be 12 to 19 digits',
    }),
  expirationMonth: z
    .string()
    .trim()
    .regex(/^(0[1-9]|1[0-2])$/, 'Expiration month must be 01-12'),
  expirationYear: z
    .string()
    .trim()
    .regex(/^\d{4}$/, 'Expiration year must be 4 digits'),
  cvv: z
    .string()
    .trim()
    .regex(/^\d{3,4}$/, 'CVV must be 3 or 4 digits'),
  cardType: z.string().trim().max(40).optional(),
  category: categorySchema,
  notes: z.string().max(10000).optional(),
  favorite: z.boolean().default(false),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const vaultDataSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  entries: z.array(passwordEntrySchema).default([]),
  notes: z.array(noteEntrySchema).default([]),
  identities: z.array(identityEntrySchema).default([]),
  cards: z.array(cardEntrySchema).default([]),
  metadata: z
    .object({
      createdAt: z.string().min(1),
      updatedAt: z.string().min(1),
    })
    .default(() => {
      const now = new Date().toISOString();
      return { createdAt: now, updatedAt: now };
    }),
});

export function generateUuid(): string {
  const bytes = generateRandomBytes(16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytesToHex(bytes);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function createEmptyVaultData(): VaultData {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    entries: [],
    notes: [],
    identities: [],
    cards: [],
    metadata: {
      createdAt: now,
      updatedAt: now,
    },
  };
}

export function vaultDataToItems(data: VaultData): VaultItem[] {
  const logins: VaultItem[] = (data.entries || []).map((e) => ({
    id: e.id,
    type: 'login',
    title: e.websiteName,
    url: e.websiteUrl,
    username: e.username,
    email: e.email,
    password: e.password,
    category: e.category || 'General',
    notes: e.notes,
    tags: e.tags || [],
    favorite: Boolean(e.favorite),
    createdAt: e.createdAt,
    updatedAt: e.updatedAt,
  }));

  const notes: VaultItem[] = (data.notes || []).map((n) => ({
    id: n.id,
    type: 'note',
    title: n.title,
    notes: n.content,
    category: n.category || 'General',
    tags: n.tags || [],
    favorite: Boolean(n.favorite),
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
  }));

  const identities: VaultItem[] = (data.identities || []).map((i) => ({
    id: i.id,
    type: 'identity',
    title: i.title,
    fullName: i.fullName,
    email: i.email,
    phone: i.phone,
    address: i.address,
    city: i.city,
    state: i.state,
    postalCode: i.postalCode,
    country: i.country,
    dateOfBirth: i.dateOfBirth,
    category: i.category || 'Personal',
    notes: i.notes,
    favorite: Boolean(i.favorite),
    createdAt: i.createdAt,
    updatedAt: i.updatedAt,
  }));

  const cards: VaultItem[] = (data.cards || []).map((c) => ({
    id: c.id,
    type: 'card',
    title: c.title,
    cardholderName: c.cardholderName,
    cardNumber: c.cardNumber,
    cardExpiry: `${c.expirationMonth}/${c.expirationYear}`,
    cardExpirationMonth: c.expirationMonth,
    cardExpirationYear: c.expirationYear,
    cardCvv: c.cvv,
    cardType: c.cardType,
    category: c.category || 'Finance',
    notes: c.notes,
    favorite: Boolean(c.favorite),
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  }));

  return [...logins, ...notes, ...identities, ...cards].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

export function itemsToVaultData(items: VaultItem[], prevMeta?: VaultData['metadata']): VaultData {
  const now = new Date().toISOString();
  const data: VaultData = {
    schemaVersion: 1,
    entries: [],
    notes: [],
    identities: [],
    cards: [],
    metadata: {
      createdAt: prevMeta?.createdAt || now,
      updatedAt: now,
    },
  };

  for (const item of items) {
    if (item.type === 'login') {
      const entry: PasswordEntry = {
        id: item.id,
        websiteName: item.title,
        websiteUrl: item.url || undefined,
        username: item.username || undefined,
        email: item.email || undefined,
        password: item.password || '',
        category: item.category || 'General',
        notes: item.notes || undefined,
        tags: item.tags || [],
        favorite: Boolean(item.favorite),
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      };
      data.entries.push(entry);
    } else if (item.type === 'note') {
      const note: NoteEntry = {
        id: item.id,
        title: item.title,
        content: item.notes || '',
        category: item.category || 'General',
        tags: item.tags || [],
        favorite: Boolean(item.favorite),
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      };
      data.notes.push(note);
    } else if (item.type === 'identity') {
      const identity: IdentityEntry = {
        id: item.id,
        title: item.title,
        fullName: item.fullName || item.title,
        email: item.email || undefined,
        phone: item.phone || undefined,
        address: item.address || undefined,
        city: item.city || undefined,
        state: item.state || undefined,
        postalCode: item.postalCode || undefined,
        country: item.country || undefined,
        dateOfBirth: item.dateOfBirth || undefined,
        category: item.category || 'Personal',
        notes: item.notes || undefined,
        favorite: Boolean(item.favorite),
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      };
      data.identities.push(identity);
    } else if (item.type === 'card') {
      const [expM, expY] = (item.cardExpiry || '01/2028').split('/');
      const card: CardEntry = {
        id: item.id,
        title: item.title,
        cardholderName: item.cardholderName || '',
        cardNumber: (item.cardNumber || '').replace(/[\s-]/g, ''),
        expirationMonth: item.cardExpirationMonth || expM || '01',
        expirationYear: item.cardExpirationYear || expY || '2028',
        cvv: item.cardCvv || '000',
        cardType: item.cardType || 'Other',
        category: item.category || 'Finance',
        notes: item.notes || undefined,
        favorite: Boolean(item.favorite),
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      };
      data.cards.push(card);
    }
  }

  return data;
}

export function buildVaultItemCandidate(
  draft: {
    type: VaultItemType;
    title: string;
    category: string;
    username?: string;
    email?: string;
    password?: string;
    url?: string;
    notes?: string;
    fullName?: string;
    phone?: string;
    address?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
    dateOfBirth?: string;
    cardholderName?: string;
    cardNumber?: string;
    cardExpirationMonth?: string;
    cardExpirationYear?: string;
    cardCvv?: string;
    cardType?: string;
  },
  existing?: VaultItem,
  now: string = new Date().toISOString()
): VaultItem {
  const preserveOrTrim = (val: string | undefined, fallback?: string): string | undefined => {
    if (val !== undefined) {
      return val.trim() || undefined;
    }
    return fallback?.trim() || undefined;
  };

  return {
    id: existing?.id || generateUuid(),
    type: draft.type,
    title: draft.title.trim(),
    category: draft.category,
    username: preserveOrTrim(draft.username, existing?.username),
    email: preserveOrTrim(draft.email, existing?.email),
    password: draft.password || undefined,
    url: preserveOrTrim(draft.url, existing?.url),
    notes: draft.notes !== undefined ? draft.notes || undefined : existing?.notes,
    fullName: preserveOrTrim(draft.fullName, existing?.fullName),
    phone: preserveOrTrim(draft.phone, existing?.phone),
    address: preserveOrTrim(draft.address, existing?.address),
    city: preserveOrTrim(draft.city, existing?.city),
    state: preserveOrTrim(draft.state, existing?.state),
    postalCode: preserveOrTrim(draft.postalCode, existing?.postalCode),
    country: preserveOrTrim(draft.country, existing?.country),
    dateOfBirth: preserveOrTrim(draft.dateOfBirth, existing?.dateOfBirth),
    cardholderName: preserveOrTrim(draft.cardholderName, existing?.cardholderName),
    cardNumber: preserveOrTrim(draft.cardNumber, existing?.cardNumber),
    cardExpirationMonth: preserveOrTrim(draft.cardExpirationMonth, existing?.cardExpirationMonth),
    cardExpirationYear: preserveOrTrim(draft.cardExpirationYear, existing?.cardExpirationYear),
    cardExpiry:
      draft.cardExpirationMonth && draft.cardExpirationYear
        ? `${draft.cardExpirationMonth.trim()}/${draft.cardExpirationYear.trim()}`
        : existing?.cardExpiry,
    cardCvv: preserveOrTrim(draft.cardCvv, existing?.cardCvv),
    cardType: draft.cardType ?? existing?.cardType,
    favorite: existing?.favorite || false,
    tags: existing?.tags || [],
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
}

export function validateVaultItem(item: VaultItem): VaultItem {
  if (item.type === 'login') {
    const parsed = passwordEntrySchema.parse({
      id: item.id,
      websiteName: item.title,
      websiteUrl: item.url || undefined,
      username: item.username || undefined,
      email: item.email || undefined,
      password: item.password || '',
      category: item.category || 'General',
      notes: item.notes || undefined,
      tags: item.tags || [],
      favorite: Boolean(item.favorite),
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    });
    return {
      ...item,
      title: parsed.websiteName,
      url: parsed.websiteUrl,
      username: parsed.username,
      email: parsed.email,
      password: parsed.password,
      category: parsed.category,
      notes: parsed.notes,
      tags: parsed.tags,
      favorite: parsed.favorite,
    };
  }
  if (item.type === 'note') {
    const parsed = noteEntrySchema.parse({
      id: item.id,
      title: item.title,
      content: item.notes || '',
      category: item.category || 'General',
      tags: item.tags || [],
      favorite: Boolean(item.favorite),
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    });
    return {
      ...item,
      title: parsed.title,
      notes: parsed.content,
      category: parsed.category,
      tags: parsed.tags,
      favorite: parsed.favorite,
    };
  }
  if (item.type === 'identity') {
    const parsed = identityEntrySchema.parse({
      id: item.id,
      title: item.title,
      fullName: item.fullName || '',
      email: item.email || undefined,
      phone: item.phone || undefined,
      address: item.address || undefined,
      city: item.city || undefined,
      state: item.state || undefined,
      postalCode: item.postalCode || undefined,
      country: item.country || undefined,
      dateOfBirth: item.dateOfBirth || undefined,
      category: item.category || 'Personal',
      notes: item.notes || undefined,
      favorite: Boolean(item.favorite),
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    });
    return {
      ...item,
      title: parsed.title,
      fullName: parsed.fullName,
      email: parsed.email,
      phone: parsed.phone,
      address: parsed.address,
      city: parsed.city,
      state: parsed.state,
      postalCode: parsed.postalCode,
      country: parsed.country,
      dateOfBirth: parsed.dateOfBirth,
      category: parsed.category,
      notes: parsed.notes,
      favorite: parsed.favorite,
    };
  }
  const [expM, expY] = (item.cardExpiry || '').split('/');
  const parsed = cardEntrySchema.parse({
    id: item.id,
    title: item.title,
    cardholderName: item.cardholderName || '',
    cardNumber: item.cardNumber || '',
    expirationMonth: item.cardExpirationMonth || expM || '',
    expirationYear: item.cardExpirationYear || expY || '',
    cvv: item.cardCvv || '',
    cardType: item.cardType || 'Other',
    category: item.category || 'Finance',
    notes: item.notes || undefined,
    favorite: Boolean(item.favorite),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  });
  return {
    ...item,
    title: parsed.title,
    cardholderName: parsed.cardholderName,
    cardNumber: parsed.cardNumber,
    cardExpirationMonth: parsed.expirationMonth,
    cardExpirationYear: parsed.expirationYear,
    cardExpiry: `${parsed.expirationMonth}/${parsed.expirationYear}`,
    cardCvv: parsed.cvv,
    cardType: parsed.cardType,
    category: parsed.category,
    notes: parsed.notes,
    favorite: parsed.favorite,
  };
}

export function packRemoteVaultPayload(envelope: EncryptedVaultEnvelope) {
  return {
    version: envelope.version,
    encryption: {
      algorithm: 'AES-256-GCM' as const,
      iv: envelope.iv,
      ciphertext: envelope.ciphertext,
      tag: envelope.tag,
      ...(envelope.aad ? { aad: envelope.aad } : {}),
    },
  };
}

export function unpackRemoteVaultEnvelope(rawPayload: any): EncryptedVaultEnvelope | null {
  if (!rawPayload || rawPayload.empty) {
    return null;
  }
  if (rawPayload.encryption?.ciphertext) {
    return {
      version: Number(rawPayload.version || 1),
      algorithm: 'AES-256-GCM',
      iv: rawPayload.encryption.iv,
      ciphertext: rawPayload.encryption.ciphertext,
      tag: rawPayload.encryption.tag || '',
      aad: rawPayload.encryption.aad,
      encryptedAt: rawPayload.encryptedAt || new Date().toISOString(),
    };
  }
  if (rawPayload.ciphertext) {
    return rawPayload as EncryptedVaultEnvelope;
  }
  return null;
}

export function normalizeDecryptedVault(decrypted: unknown): VaultData {
  if (Array.isArray(decrypted)) {
    return itemsToVaultData(decrypted as VaultItem[]);
  }
  return vaultDataSchema.parse(decrypted);
}

export function formatItemSubtitle(item: VaultItem): string {
  switch (item.type) {
    case 'login':
      return item.username || item.email || item.url || 'Login credential';
    case 'note':
      return item.category || 'Secure Note';
    case 'identity':
      return item.fullName || item.email || 'Identity Profile';
    case 'card': {
      const digits = (item.cardNumber || '').replace(/\D/g, '');
      const last4 = digits.length >= 4 ? digits.slice(-4) : '••••';
      return `${item.cardType || 'Card'} •••• ${last4}`;
    }
    default:
      return '';
  }
}

export function maskSecret(value: string | undefined, visibleTail = 0): string {
  if (!value) return '••••••••';
  if (visibleTail > 0 && value.length > visibleTail) {
    return `•••• •••• •••• ${value.slice(-visibleTail)}`;
  }
  return '••••••••••••';
}

export function filterVaultItems(
  items: VaultItem[],
  options: {
    type?: VaultItemType | 'all';
    favoritesOnly?: boolean;
    category?: string;
    query?: string;
  }
): VaultItem[] {
  const q = (options.query || '').trim().toLowerCase();
  return items.filter((item) => {
    if (options.type && options.type !== 'all' && item.type !== options.type) return false;
    if (options.favoritesOnly && !item.favorite) return false;
    if (options.category && options.category !== 'All' && item.category !== options.category) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      item.title,
      item.username,
      item.email,
      item.url,
      item.category,
      item.fullName,
      item.cardholderName,
      ...(item.tags || []),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

