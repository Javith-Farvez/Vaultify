import { PasswordEntry } from './password';
import { NoteEntry } from './notes';
import { IdentityEntry } from './identity';
import { CardEntry } from './card';

export interface VaultDataMetadata {
  createdAt: string;
  updatedAt: string;
}

export interface VaultData {
  schemaVersion: 1;
  entries: PasswordEntry[];
  notes: NoteEntry[];
  identities: IdentityEntry[];
  cards: CardEntry[];
  metadata: VaultDataMetadata;
}

export type VaultSyncStatus =
  | 'synced'
  | 'syncing'
  | 'offline'
  | 'failed'
  | 'conflict';

export type VaultSortOption = 'alphabetical' | 'recently_added' | 'recently_updated';

