import { api } from './api';
import {
  encryptVault,
  decryptVault,
  ephemeralKeyManager,
  EncryptedVaultEnvelope,
  CRYPTO_CONSTANTS,
} from '../lib/crypto';
import {
  VaultData,
  VaultItem,
  VaultMetadata,
  PasswordEntry,
  NoteEntry,
  IdentityEntry,
  CardEntry,
} from '../types';
import {
  passwordEntrySchema,
  noteEntrySchema,
  identityEntrySchema,
  cardEntrySchema,
  vaultDataSchema,
  assertUniqueVaultIds,
} from '../validators/vaultSchemas';

export class VaultConflictError extends Error {
  public readonly status = 409;
  public readonly code = 'VERSION_CONFLICT';
  constructor(message = 'Vault version conflict detected: a newer version exists on the server.') {
    super(message);
    this.name = 'VaultConflictError';
  }
}

export class VaultNetworkError extends Error {
  public readonly isOffline: boolean;
  constructor(message: string, isOffline = false) {
    super(message);
    this.name = 'VaultNetworkError';
    this.isOffline = isOffline;
  }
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

/**
 * Converts legacy VaultItem[] format into structured VaultData v1.
 */
export function legacyItemsToVaultData(items: VaultItem[]): VaultData {
  const base = createEmptyVaultData();
  for (const item of items) {
    const createdAt = item.createdAt || base.metadata.createdAt;
    const updatedAt = item.updatedAt || base.metadata.updatedAt;
    const category = item.category || 'General';
    const favorite = Boolean(item.favorite);

    if (item.type === 'login') {
      base.entries.push({
        id: item.id,
        websiteName: item.title,
        websiteUrl: item.url || undefined,
        username: item.username || undefined,
        email: item.email || undefined,
        password: item.password || '',
        category,
        notes: item.notes || undefined,
        tags: item.tags || [],
        favorite,
        createdAt,
        updatedAt,
      });
    } else if (item.type === 'note') {
      base.notes.push({
        id: item.id,
        title: item.title,
        content: item.notes || '',
        category,
        tags: item.tags || [],
        favorite,
        createdAt,
        updatedAt,
      });
    } else if (item.type === 'identity') {
      base.identities.push({
        id: item.id,
        title: item.title,
        fullName: item.fullName || item.title,
        dateOfBirth: item.dateOfBirth || undefined,
        email: item.email || undefined,
        phone: item.phone || undefined,
        address: item.address || undefined,
        city: item.city || undefined,
        state: item.state || undefined,
        postalCode: item.postalCode || undefined,
        country: item.country || undefined,
        category,
        notes: item.notes || undefined,
        favorite,
        createdAt,
        updatedAt,
      });
    } else if (item.type === 'card') {
      const [mm = '01', yy = '28'] = (item.cardExpiry || '01/28').split('/');
      base.cards.push({
        id: item.id,
        title: item.title,
        cardholderName: item.cardholderName || '',
        cardNumber: (item.cardNumber || '').replace(/\s+/g, ''),
        expirationMonth: item.cardExpirationMonth || mm.padStart(2, '0'),
        expirationYear: item.cardExpirationYear || yy,
        cvv: item.cardCvv || undefined,
        cardType: item.cardType || 'Visa',
        category,
        notes: item.notes || undefined,
        favorite,
        createdAt,
        updatedAt,
      });
    }
  }
  return base;
}

/**
 * Converts structured VaultData v1 into unified VaultItem[] for UI & auditor compatibility.
 */
export function vaultDataToItems(vault: VaultData): VaultItem[] {
  const items: VaultItem[] = [];

  for (const e of vault.entries) {
    items.push({
      id: e.id,
      type: 'login',
      title: e.websiteName,
      username: e.username,
      email: e.email,
      password: e.password,
      url: e.websiteUrl,
      notes: e.notes,
      tags: e.tags,
      category: e.category,
      favorite: e.favorite,
      createdAt: e.createdAt,
      updatedAt: e.updatedAt,
    });
  }

  for (const n of vault.notes) {
    items.push({
      id: n.id,
      type: 'note',
      title: n.title,
      notes: n.content,
      tags: n.tags,
      category: n.category,
      favorite: n.favorite,
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
    });
  }

  for (const id of vault.identities) {
    items.push({
      id: id.id,
      type: 'identity',
      title: id.title,
      fullName: id.fullName,
      dateOfBirth: id.dateOfBirth,
      email: id.email,
      phone: id.phone,
      address: id.address,
      city: id.city,
      state: id.state,
      postalCode: id.postalCode,
      country: id.country,
      category: id.category,
      notes: id.notes,
      favorite: id.favorite,
      createdAt: id.createdAt,
      updatedAt: id.updatedAt,
    });
  }

  for (const c of vault.cards) {
    items.push({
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
      category: c.category,
      notes: c.notes,
      favorite: c.favorite,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    });
  }

  return items.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

// ── Remote Vault API Operations ─────────────────────────────────────────────

export async function getVault(): Promise<VaultMetadata> {
  const res = await api.vault.get();
  if (!res.data) {
    throw new Error('Failed to fetch vault metadata from server');
  }
  return res.data;
}

export async function initializeVault(): Promise<{ id: string; version: number }> {
  const res = await api.vault.initialize();
  if (!res.data) {
    throw new Error('Failed to initialize vault');
  }
  return res.data;
}

export async function checkVaultVersion(): Promise<number> {
  const vault = await getVault();
  return vault.version;
}

function isRetryableNetworkError(err: any): boolean {
  if (!err) return false;
  if (err.status === 409 || err.code === 'VERSION_CONFLICT') return false;
  if (err.status && err.status >= 400 && err.status < 500) return false;
  return true;
}

export async function saveVault(
  expectedVersion: number,
  encryptedPayload: unknown,
  maxRetries = 2
): Promise<{ id: string; version: number; updatedAt: string }> {
  let lastError: any;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await api.vault.update(expectedVersion, encryptedPayload);
      if (!res.data) {
        throw new Error('Empty response from vault update');
      }
      return res.data;
    } catch (err: any) {
      lastError = err;
      if (err?.status === 409 || err?.code === 'VERSION_CONFLICT') {
        throw new VaultConflictError(err.message);
      }
      if (!isRetryableNetworkError(err) || attempt === maxRetries) {
        break;
      }
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
    }
  }

  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  throw new VaultNetworkError(
    lastError?.message || 'Network error while syncing encrypted vault',
    offline
  );
}

/**
 * Encrypts the complete VaultData locally with a fresh random IV using AES-256-GCM
 * and uploads the opaque ciphertext envelope to the backend with OCC version check.
 */
export async function encryptAndSyncVault(
  vaultData: VaultData,
  expectedVersion: number,
  key?: CryptoKey,
  kdfSalt?: string | null
): Promise<{ version: number; updatedAt: string; envelope: EncryptedVaultEnvelope }> {
  const activeKey = key || ephemeralKeyManager.getKey();
  const parsed = vaultDataSchema.parse(vaultData);
  assertUniqueVaultIds(parsed);

  const envelope = await encryptVault(parsed, activeKey);

  const payloadToSend = {
    version: envelope.version,
    ...(kdfSalt
      ? {
          kdf: {
            algorithm: 'PBKDF2',
            hash: 'SHA-256',
            iterations: CRYPTO_CONSTANTS.DEFAULT_PBKDF2_ITERATIONS,
            salt: kdfSalt,
          },
        }
      : {}),
    encryption: {
      algorithm: envelope.algorithm,
      iv: envelope.iv,
      ciphertext: envelope.ciphertext,
      tag: envelope.tag,
      aad: envelope.aad,
    },
  };

  const result = await saveVault(expectedVersion, payloadToSend);
  return {
    version: result.version,
    updatedAt: result.updatedAt,
    envelope,
  };
}

/**
 * Retrieves the encrypted vault blob from the backend and decrypts it locally
 * in browser memory using the non-extractable Master Encryption Key (MEK).
 */
export async function decryptRemoteVault(
  key?: CryptoKey
): Promise<{ vaultData: VaultData; version: number }> {
  const activeKey = key || ephemeralKeyManager.getKey();
  const vaultMeta = await getVault();
  const rawPayload = vaultMeta.encryptedPayload;

  if (
    !rawPayload ||
    rawPayload.empty ||
    (!rawPayload.ciphertext && !rawPayload.encryption?.ciphertext)
  ) {
    return {
      vaultData: createEmptyVaultData(),
      version: vaultMeta.version,
    };
  }

  const envelope: EncryptedVaultEnvelope = rawPayload.encryption
    ? {
        version: rawPayload.version || 1,
        algorithm: rawPayload.encryption.algorithm || 'AES-256-GCM',
        iv: rawPayload.encryption.iv,
        ciphertext: rawPayload.encryption.ciphertext,
        tag: rawPayload.encryption.tag || '',
        aad: rawPayload.encryption.aad,
        encryptedAt: rawPayload.encryptedAt || new Date().toISOString(),
      }
    : rawPayload;

  const decrypted = await decryptVault<VaultData | VaultItem[]>(envelope, activeKey);

  if (Array.isArray(decrypted)) {
    return {
      vaultData: legacyItemsToVaultData(decrypted),
      version: vaultMeta.version,
    };
  }

  const validated = vaultDataSchema.parse(decrypted);
  return {
    vaultData: validated,
    version: vaultMeta.version,
  };
}

// ── Reusable Validated CRUD Operations ──────────────────────────────────────

type NewRecordInput<T> = Omit<T, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };

export function addPassword(
  vault: VaultData,
  input: NewRecordInput<PasswordEntry>
): { vault: VaultData; created: PasswordEntry } {
  const now = new Date().toISOString();
  const record = passwordEntrySchema.parse({
    ...input,
    id: input.id || crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
  });
  const next: VaultData = {
    ...vault,
    entries: [record, ...vault.entries],
    metadata: { ...vault.metadata, updatedAt: now },
  };
  assertUniqueVaultIds(next);
  return { vault: next, created: record };
}

export function updatePassword(
  vault: VaultData,
  id: string,
  updates: Partial<Omit<PasswordEntry, 'id' | 'createdAt'>>
): { vault: VaultData; updated: PasswordEntry } {
  const existing = vault.entries.find((e) => e.id === id);
  if (!existing) throw new Error(`Password entry not found: ${id}`);
  const now = new Date().toISOString();
  const updated = passwordEntrySchema.parse({
    ...existing,
    ...updates,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: now,
  });
  return {
    vault: {
      ...vault,
      entries: vault.entries.map((e) => (e.id === id ? updated : e)),
      metadata: { ...vault.metadata, updatedAt: now },
    },
    updated,
  };
}

export function deletePassword(vault: VaultData, id: string): VaultData {
  const now = new Date().toISOString();
  return {
    ...vault,
    entries: vault.entries.filter((e) => e.id !== id),
    metadata: { ...vault.metadata, updatedAt: now },
  };
}

export function addNote(
  vault: VaultData,
  input: NewRecordInput<NoteEntry>
): { vault: VaultData; created: NoteEntry } {
  const now = new Date().toISOString();
  const record = noteEntrySchema.parse({
    ...input,
    id: input.id || crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
  });
  const next: VaultData = {
    ...vault,
    notes: [record, ...vault.notes],
    metadata: { ...vault.metadata, updatedAt: now },
  };
  assertUniqueVaultIds(next);
  return { vault: next, created: record };
}

export function updateNote(
  vault: VaultData,
  id: string,
  updates: Partial<Omit<NoteEntry, 'id' | 'createdAt'>>
): { vault: VaultData; updated: NoteEntry } {
  const existing = vault.notes.find((n) => n.id === id);
  if (!existing) throw new Error(`Note not found: ${id}`);
  const now = new Date().toISOString();
  const updated = noteEntrySchema.parse({
    ...existing,
    ...updates,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: now,
  });
  return {
    vault: {
      ...vault,
      notes: vault.notes.map((n) => (n.id === id ? updated : n)),
      metadata: { ...vault.metadata, updatedAt: now },
    },
    updated,
  };
}

export function deleteNote(vault: VaultData, id: string): VaultData {
  const now = new Date().toISOString();
  return {
    ...vault,
    notes: vault.notes.filter((n) => n.id !== id),
    metadata: { ...vault.metadata, updatedAt: now },
  };
}

export function addIdentity(
  vault: VaultData,
  input: NewRecordInput<IdentityEntry>
): { vault: VaultData; created: IdentityEntry } {
  const now = new Date().toISOString();
  const record = identityEntrySchema.parse({
    ...input,
    id: input.id || crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
  });
  const next: VaultData = {
    ...vault,
    identities: [record, ...vault.identities],
    metadata: { ...vault.metadata, updatedAt: now },
  };
  assertUniqueVaultIds(next);
  return { vault: next, created: record };
}

export function updateIdentity(
  vault: VaultData,
  id: string,
  updates: Partial<Omit<IdentityEntry, 'id' | 'createdAt'>>
): { vault: VaultData; updated: IdentityEntry } {
  const existing = vault.identities.find((i) => i.id === id);
  if (!existing) throw new Error(`Identity not found: ${id}`);
  const now = new Date().toISOString();
  const updated = identityEntrySchema.parse({
    ...existing,
    ...updates,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: now,
  });
  return {
    vault: {
      ...vault,
      identities: vault.identities.map((i) => (i.id === id ? updated : i)),
      metadata: { ...vault.metadata, updatedAt: now },
    },
    updated,
  };
}

export function deleteIdentity(vault: VaultData, id: string): VaultData {
  const now = new Date().toISOString();
  return {
    ...vault,
    identities: vault.identities.filter((i) => i.id !== id),
    metadata: { ...vault.metadata, updatedAt: now },
  };
}

export function addCard(
  vault: VaultData,
  input: NewRecordInput<CardEntry>
): { vault: VaultData; created: CardEntry } {
  const now = new Date().toISOString();
  const record = cardEntrySchema.parse({
    ...input,
    id: input.id || crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
  });
  const next: VaultData = {
    ...vault,
    cards: [record, ...vault.cards],
    metadata: { ...vault.metadata, updatedAt: now },
  };
  assertUniqueVaultIds(next);
  return { vault: next, created: record };
}

export function updateCard(
  vault: VaultData,
  id: string,
  updates: Partial<Omit<CardEntry, 'id' | 'createdAt'>>
): { vault: VaultData; updated: CardEntry } {
  const existing = vault.cards.find((c) => c.id === id);
  if (!existing) throw new Error(`Card not found: ${id}`);
  const now = new Date().toISOString();
  const updated = cardEntrySchema.parse({
    ...existing,
    ...updates,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: now,
  });
  return {
    vault: {
      ...vault,
      cards: vault.cards.map((c) => (c.id === id ? updated : c)),
      metadata: { ...vault.metadata, updatedAt: now },
    },
    updated,
  };
}

export function deleteCard(vault: VaultData, id: string): VaultData {
  const now = new Date().toISOString();
  return {
    ...vault,
    cards: vault.cards.filter((c) => c.id !== id),
    metadata: { ...vault.metadata, updatedAt: now },
  };
}

