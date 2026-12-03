import { ExtensionCredential } from '../types/extension';

/**
 * Extracts normalized login credentials from decrypted VaultData v1 or legacy VaultItem[].
 */
export function extractLoginCredentials(decrypted: unknown): ExtensionCredential[] {
  if (!decrypted) return [];

  // Legacy array format
  if (Array.isArray(decrypted)) {
    return decrypted
      .filter((item: any) => item && item.type === 'login')
      .map((item: any) => ({
        id: String(item.id || ''),
        title: String(item.title || 'Untitled'),
        username: String(item.username || item.email || ''),
        email: item.email ? String(item.email) : undefined,
        password: String(item.password || ''),
        url: item.url ? String(item.url) : undefined,
        notes: item.notes ? String(item.notes) : undefined,
        category: item.category ? String(item.category) : 'General',
        favorite: Boolean(item.favorite),
        updatedAt: String(item.updatedAt || new Date().toISOString()),
      }));
  }

  // VaultData v1 object
  const data = decrypted as { entries?: any[] };
  if (Array.isArray(data.entries)) {
    return data.entries.map((entry: any) => ({
      id: String(entry.id || ''),
      title: String(entry.websiteName || entry.title || 'Untitled'),
      username: String(entry.username || entry.email || ''),
      email: entry.email ? String(entry.email) : undefined,
      password: String(entry.password || ''),
      url: entry.websiteUrl || entry.url ? String(entry.websiteUrl || entry.url) : undefined,
      notes: entry.notes ? String(entry.notes) : undefined,
      category: entry.category ? String(entry.category) : 'General',
      favorite: Boolean(entry.favorite),
      updatedAt: String(entry.updatedAt || new Date().toISOString()),
    }));
  }

  return [];
}

