import { create } from 'zustand';
import { VaultItem, VaultItemType } from '../types';
import { api } from '../services/api';
import {
  encryptVault,
  decryptVault,
  ephemeralKeyManager,
  EncryptedVaultEnvelope,
} from '../lib/crypto';

interface VaultState {
  items: VaultItem[];
  selectedItem: VaultItem | null;
  vaultVersion: number;
  isLoading: boolean;
  isSyncing: boolean;
  searchTerm: string;
  activeFilter: 'all' | VaultItemType | 'favorites';
  error: string | null;

  // Actions
  loadAndDecryptVault: () => Promise<void>;
  saveItem: (item: Omit<VaultItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<void>;
  deleteItem: (id: string) => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  selectItem: (item: VaultItem | null) => void;
  setSearchTerm: (term: string) => void;
  setActiveFilter: (filter: 'all' | VaultItemType | 'favorites') => void;
  clearVaultMemory: () => void;
}

export const useVaultStore = create<VaultState>((set, get) => ({
  items: [],
  selectedItem: null,
  vaultVersion: 1,
  isLoading: false,
  isSyncing: false,
  searchTerm: '',
  activeFilter: 'all',
  error: null,

  loadAndDecryptVault: async () => {
    if (!ephemeralKeyManager.isUnlocked()) {
      return;
    }

    set({ isLoading: true, error: null });
    try {
      const res = await api.vault.get();
      const vaultData = res.data!;
      set({ vaultVersion: vaultData.version });

      const rawPayload = vaultData.encryptedPayload;

      // Handle unpopulated initial empty vault
      if (!rawPayload || rawPayload.empty || !rawPayload.ciphertext && !rawPayload.encryption?.ciphertext) {
        set({ items: [], isLoading: false });
        return;
      }

      // Resolve envelope structure (whether direct or nested under encryption)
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

      // Decrypt using non-extractable MEK from ephemeral memory
      const key = ephemeralKeyManager.getKey();
      const decryptedItems = await decryptVault<VaultItem[]>(envelope, key);

      set({
        items: Array.isArray(decryptedItems) ? decryptedItems : [],
        isLoading: false,
      });
    } catch (err: any) {
      set({
        error: err.message || 'Failed to decrypt vault contents',
        isLoading: false,
      });
      throw err;
    }
  },

  saveItem: async (itemData) => {
    const { items, vaultVersion } = get();
    const key = ephemeralKeyManager.getKey();

    set({ isSyncing: true, error: null });
    try {
      const now = new Date().toISOString();
      let updatedItems: VaultItem[];

      if (itemData.id) {
        // Edit existing item
        updatedItems = items.map((it) =>
          it.id === itemData.id
            ? ({ ...it, ...itemData, updatedAt: now } as VaultItem)
            : it
        );
      } else {
        // Create new item
        const newItem: VaultItem = {
          ...itemData,
          id: crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
        };
        updatedItems = [newItem, ...items];
      }

      // 1. Client-Side Encryption with AES-256-GCM
      const envelope = await encryptVault(updatedItems, key);

      // 2. Package into backend-compatible schema
      const payloadToSend = {
        version: envelope.version,
        encryption: {
          algorithm: envelope.algorithm,
          iv: envelope.iv,
          ciphertext: envelope.ciphertext,
          tag: envelope.tag,
          aad: envelope.aad,
        },
      };

      // 3. Synchronize to untrusted backend with OCC check
      const res = await api.vault.update(vaultVersion, payloadToSend);

      set({
        items: updatedItems,
        vaultVersion: res.data!.version,
        isSyncing: false,
        selectedItem: itemData.id
          ? updatedItems.find((i) => i.id === itemData.id) || null
          : updatedItems[0],
      });
    } catch (err: any) {
      set({ isSyncing: false, error: err.message || 'Failed to save item' });
      throw err;
    }
  },

  deleteItem: async (id: string) => {
    const { items, vaultVersion, selectedItem } = get();
    const key = ephemeralKeyManager.getKey();

    set({ isSyncing: true, error: null });
    try {
      const updatedItems = items.filter((it) => it.id !== id);

      // Client-Side Encryption
      const envelope = await encryptVault(updatedItems, key);
      const payloadToSend = {
        version: envelope.version,
        encryption: {
          algorithm: envelope.algorithm,
          iv: envelope.iv,
          ciphertext: envelope.ciphertext,
          tag: envelope.tag,
        },
      };

      const res = await api.vault.update(vaultVersion, payloadToSend);

      set({
        items: updatedItems,
        vaultVersion: res.data!.version,
        isSyncing: false,
        selectedItem: selectedItem?.id === id ? null : selectedItem,
      });
    } catch (err: any) {
      set({ isSyncing: false, error: err.message || 'Failed to delete item' });
      throw err;
    }
  },

  toggleFavorite: async (id: string) => {
    const { items } = get();
    const target = items.find((it) => it.id === id);
    if (!target) return;

    await get().saveItem({
      ...target,
      favorite: !target.favorite,
    });
  },

  selectItem: (item) => set({ selectedItem: item }),
  setSearchTerm: (term) => set({ searchTerm: term }),
  setActiveFilter: (filter) => set({ activeFilter: filter }),
  clearVaultMemory: () => set({ items: [], selectedItem: null, error: null }),
}));

