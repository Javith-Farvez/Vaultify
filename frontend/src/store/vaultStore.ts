import { create } from 'zustand';
import {
  VaultData,
  VaultItem,
  VaultItemType,
  VaultSyncStatus,
  VaultSortOption,
} from '../types';
import { ephemeralKeyManager } from '../lib/crypto';
import { useAuthStore } from './useAuthStore';
import { useNotificationStore } from './useNotificationStore';
import {
  createEmptyVaultData,
  vaultDataToItems,
  decryptRemoteVault,
  encryptAndSyncVault,
  checkVaultVersion,
  addPassword,
  updatePassword,
  deletePassword,
  addNote,
  updateNote,
  deleteNote,
  addIdentity,
  updateIdentity,
  deleteIdentity,
  addCard,
  updateCard,
  deleteCard,
  VaultConflictError,
  VaultNetworkError,
} from '../services/vaultService';

interface VaultStoreState {
  vaultData: VaultData;
  items: VaultItem[];
  selectedItem: VaultItem | null;
  vaultVersion: number;
  isLoading: boolean;
  isSyncing: boolean;
  syncStatus: VaultSyncStatus;
  pendingVaultData: VaultData | null;
  searchTerm: string;
  activeFilter: 'all' | VaultItemType | 'favorites';
  sortBy: VaultSortOption;
  error: string | null;

  // Core actions
  loadAndDecryptVault: () => Promise<void>;
  saveItem: (
    item: Omit<VaultItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<void>;
  deleteItem: (id: string) => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  retrySync: () => Promise<void>;
  resolveConflictUseRemote: () => Promise<void>;
  resolveConflictForceLocal: () => Promise<void>;

  // UI state actions
  selectItem: (item: VaultItem | null) => void;
  setSearchTerm: (term: string) => void;
  setActiveFilter: (filter: 'all' | VaultItemType | 'favorites') => void;
  setSortBy: (sort: VaultSortOption) => void;
  clearVaultMemory: () => void;
}

function applyVaultItemMutation(
  currentVault: VaultData,
  itemData: Omit<VaultItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): { nextVault: VaultData; targetId: string } {
  const category = itemData.category || 'General';
  const tags = itemData.tags || [];
  const favorite = Boolean(itemData.favorite);

  if (itemData.type === 'login') {
    if (itemData.id && currentVault.entries.some((e) => e.id === itemData.id)) {
      const { vault, updated } = updatePassword(currentVault, itemData.id, {
        websiteName: itemData.title,
        websiteUrl: itemData.url || undefined,
        username: itemData.username || undefined,
        email: itemData.email || undefined,
        password: itemData.password || '',
        category,
        notes: itemData.notes || undefined,
        tags,
        favorite,
      });
      return { nextVault: vault, targetId: updated.id };
    }
    const { vault, created } = addPassword(currentVault, {
      id: itemData.id,
      websiteName: itemData.title,
      websiteUrl: itemData.url || undefined,
      username: itemData.username || undefined,
      email: itemData.email || undefined,
      password: itemData.password || '',
      category,
      notes: itemData.notes || undefined,
      tags,
      favorite,
    });
    return { nextVault: vault, targetId: created.id };
  }

  if (itemData.type === 'note') {
    if (itemData.id && currentVault.notes.some((n) => n.id === itemData.id)) {
      const { vault, updated } = updateNote(currentVault, itemData.id, {
        title: itemData.title,
        content: itemData.notes || '',
        category,
        tags,
        favorite,
      });
      return { nextVault: vault, targetId: updated.id };
    }
    const { vault, created } = addNote(currentVault, {
      id: itemData.id,
      title: itemData.title,
      content: itemData.notes || '',
      category,
      tags,
      favorite,
    });
    return { nextVault: vault, targetId: created.id };
  }

  if (itemData.type === 'identity') {
    if (itemData.id && currentVault.identities.some((i) => i.id === itemData.id)) {
      const { vault, updated } = updateIdentity(currentVault, itemData.id, {
        title: itemData.title,
        fullName: itemData.fullName || itemData.title,
        dateOfBirth: itemData.dateOfBirth || undefined,
        email: itemData.email || undefined,
        phone: itemData.phone || undefined,
        address: itemData.address || undefined,
        city: itemData.city || undefined,
        state: itemData.state || undefined,
        postalCode: itemData.postalCode || undefined,
        country: itemData.country || undefined,
        category,
        notes: itemData.notes || undefined,
        favorite,
      });
      return { nextVault: vault, targetId: updated.id };
    }
    const { vault, created } = addIdentity(currentVault, {
      id: itemData.id,
      title: itemData.title,
      fullName: itemData.fullName || itemData.title,
      dateOfBirth: itemData.dateOfBirth || undefined,
      email: itemData.email || undefined,
      phone: itemData.phone || undefined,
      address: itemData.address || undefined,
      city: itemData.city || undefined,
      state: itemData.state || undefined,
      postalCode: itemData.postalCode || undefined,
      country: itemData.country || undefined,
      category,
      notes: itemData.notes || undefined,
      favorite,
    });
    return { nextVault: vault, targetId: created.id };
  }

  // card
  const [mm = '01', yy = '28'] = (itemData.cardExpiry || '01/28').split('/');
  const expMonth = (itemData.cardExpirationMonth || mm).padStart(2, '0');
  const expYear = itemData.cardExpirationYear || yy;

  if (itemData.id && currentVault.cards.some((c) => c.id === itemData.id)) {
    const { vault, updated } = updateCard(currentVault, itemData.id, {
      title: itemData.title,
      cardholderName: itemData.cardholderName || '',
      cardNumber: (itemData.cardNumber || '').replace(/\s+/g, ''),
      expirationMonth: expMonth,
      expirationYear: expYear,
      cvv: itemData.cardCvv || undefined,
      cardType: itemData.cardType || 'Visa',
      category,
      notes: itemData.notes || undefined,
      favorite,
    });
    return { nextVault: vault, targetId: updated.id };
  }
  const { vault, created } = addCard(currentVault, {
    id: itemData.id,
    title: itemData.title,
    cardholderName: itemData.cardholderName || '',
    cardNumber: (itemData.cardNumber || '').replace(/\s+/g, ''),
    expirationMonth: expMonth,
    expirationYear: expYear,
    cvv: itemData.cardCvv || undefined,
    cardType: itemData.cardType || 'Visa',
    category,
    notes: itemData.notes || undefined,
    favorite,
  });
  return { nextVault: vault, targetId: created.id };
}

function removeRecordById(vault: VaultData, id: string): VaultData {
  if (vault.entries.some((e) => e.id === id)) return deletePassword(vault, id);
  if (vault.notes.some((n) => n.id === id)) return deleteNote(vault, id);
  if (vault.identities.some((i) => i.id === id)) return deleteIdentity(vault, id);
  if (vault.cards.some((c) => c.id === id)) return deleteCard(vault, id);
  return vault;
}

export const useVaultStore = create<VaultStoreState>((set, get) => {
  // Automatically scrub decrypted vault from volatile memory when vault locks
  ephemeralKeyManager.onLock(() => {
    get().clearVaultMemory();
  });

  const syncVaultToCloud = async (
    nextVault: VaultData,
    selectedId?: string | null
  ): Promise<void> => {
    const { vaultVersion, selectedItem } = get();
    const nextItems = vaultDataToItems(nextVault);

    // Optimistically update in-memory state so edits are never silently lost
    set({
      vaultData: nextVault,
      items: nextItems,
      isSyncing: true,
      syncStatus: 'syncing',
      error: null,
      selectedItem:
        selectedId !== undefined
          ? nextItems.find((i) => i.id === selectedId) || null
          : selectedItem,
    });

    try {
      const authSalt = useAuthStore.getState().authSalt;
      const res = await encryptAndSyncVault(nextVault, vaultVersion, undefined, authSalt);
      set({
        vaultVersion: res.version,
        isSyncing: false,
        syncStatus: 'synced',
        pendingVaultData: null,
      });
    } catch (err: any) {
      if (err instanceof VaultConflictError || err?.status === 409) {
        set({
          isSyncing: false,
          syncStatus: 'conflict',
          pendingVaultData: nextVault,
          error: err.message,
        });
      } else if (
        (err instanceof VaultNetworkError && err.isOffline) ||
        (typeof navigator !== 'undefined' && navigator.onLine === false)
      ) {
        set({
          isSyncing: false,
          syncStatus: 'offline',
          pendingVaultData: nextVault,
          error: err.message,
        });
      } else {
        set({
          isSyncing: false,
          syncStatus: 'failed',
          pendingVaultData: nextVault,
          error: err?.message || 'Failed to sync encrypted vault',
        });
        useNotificationStore.getState().addNotification({
          dedupeKey: `sync-failed-${Math.floor(Date.now() / 60000)}`,
          type: 'vault_sync_failed',
          title: 'Vault Synchronization Failed',
          message: 'Encrypted vault changes remain queued locally. Check connectivity and click Retry.',
          severity: 'warning',
        });
      }
      throw err;
    }
  };

  return {
    vaultData: createEmptyVaultData(),
    items: [],
    selectedItem: null,
    vaultVersion: 1,
    isLoading: false,
    isSyncing: false,
    syncStatus: 'synced',
    pendingVaultData: null,
    searchTerm: '',
    activeFilter: 'all',
    sortBy: 'recently_updated',
    error: null,

    loadAndDecryptVault: async () => {
      if (!ephemeralKeyManager.isUnlocked()) return;
      set({ isLoading: true, error: null });
      try {
        const { vaultData, version } = await decryptRemoteVault();
        set({
          vaultData,
          items: vaultDataToItems(vaultData),
          vaultVersion: version,
          isLoading: false,
          syncStatus: 'synced',
          pendingVaultData: null,
        });
      } catch (err: any) {
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
        set({
          error: err?.message || 'Failed to decrypt vault contents',
          isLoading: false,
          syncStatus: offline ? 'offline' : 'failed',
        });
        throw err;
      }
    },

    saveItem: async (itemData) => {
      const { vaultData } = get();
      // Remove record from old bucket if type changed during edit
      const baseVault = itemData.id ? removeRecordById(vaultData, itemData.id) : vaultData;
      const { nextVault, targetId } = applyVaultItemMutation(baseVault, itemData);
      await syncVaultToCloud(nextVault, targetId);
    },

    deleteItem: async (id: string) => {
      const { vaultData, selectedItem } = get();
      const nextVault = removeRecordById(vaultData, id);
      await syncVaultToCloud(nextVault, selectedItem?.id === id ? null : undefined);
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

    retrySync: async () => {
      const { pendingVaultData, vaultData } = get();
      await syncVaultToCloud(pendingVaultData || vaultData);
    },

    resolveConflictUseRemote: async () => {
      await get().loadAndDecryptVault();
    },

    resolveConflictForceLocal: async () => {
      const { pendingVaultData, vaultData } = get();
      const latestVersion = await checkVaultVersion();
      set({ vaultVersion: latestVersion });
      await syncVaultToCloud(pendingVaultData || vaultData);
    },

    selectItem: (item) => set({ selectedItem: item }),
    setSearchTerm: (term) => set({ searchTerm: term }),
    setActiveFilter: (filter) => set({ activeFilter: filter }),
    setSortBy: (sortBy) => set({ sortBy }),
    clearVaultMemory: () =>
      set({
        vaultData: createEmptyVaultData(),
        items: [],
        selectedItem: null,
        pendingVaultData: null,
        error: null,
      }),
  };
});

