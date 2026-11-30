import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  deriveEncryptionKey,
  generateSalt,
  encryptVault,
  decryptVault,
  generateSecurePassword,
  ephemeralKeyManager,
} from '../lib/crypto';
import {
  createEmptyVaultData,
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
  encryptAndSyncVault,
  decryptRemoteVault,
  VaultConflictError,
  VaultNetworkError,
} from '../services/vaultService';
import { useVaultStore } from '../store/vaultStore';
import { api } from '../services/api';

describe('Phase 6 – Complete Password Vault Functionality', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    ephemeralKeyManager.lockVault();
    useVaultStore.getState().clearVaultMemory();
  });

  // ── PASSWORD TESTS (1–7) ──────────────────────────────────────────────────
  describe('Password CRUD, Favorites, Search & Generation', () => {
    it('1. Add password & 2. Retrieve password', () => {
      const vault = createEmptyVaultData();
      const { vault: updated, created } = addPassword(vault, {
        websiteName: 'GitHub',
        websiteUrl: 'https://github.com',
        username: 'alice_dev',
        email: 'alice@example.com',
        password: 'SuperSecret#Password2026!',
        category: 'Development',
        notes: 'Work GitHub',
        tags: ['git', 'dev'],
        favorite: false,
      });

      expect(updated.entries).toHaveLength(1);
      expect(updated.entries[0].id).toBe(created.id);
      expect(updated.entries[0].websiteName).toBe('GitHub');
      expect(updated.entries[0].password).toBe('SuperSecret#Password2026!');
    });

    it('3. Edit password', () => {
      const vault = createEmptyVaultData();
      const { vault: v1, created } = addPassword(vault, {
        websiteName: 'GitLab',
        websiteUrl: 'https://gitlab.com',
        username: 'alice',
        password: 'OldPassword#123',
        category: 'Development',
        tags: [],
        favorite: false,
      });

      const { vault: v2, updated } = updatePassword(v1, created.id, {
        password: 'NewRotated#Password456',
        websiteName: 'GitLab Enterprise',
      });

      expect(v2.entries).toHaveLength(1);
      expect(updated.websiteName).toBe('GitLab Enterprise');
      expect(updated.password).toBe('NewRotated#Password456');
    });

    it('4. Delete password', () => {
      const vault = createEmptyVaultData();
      const { vault: v1, created } = addPassword(vault, {
        websiteName: 'TempService',
        password: 'TempPassword!99',
        category: 'General',
        tags: [],
        favorite: false,
      });
      const v2 = deletePassword(v1, created.id);
      expect(v2.entries).toHaveLength(0);
    });

    it('5. Favorite password', () => {
      const vault = createEmptyVaultData();
      const { vault: v1, created } = addPassword(vault, {
        websiteName: 'AWS',
        password: 'AwsRoot#Password2026',
        category: 'Work',
        tags: ['cloud'],
        favorite: false,
      });
      const { vault: v2 } = updatePassword(v1, created.id, { favorite: true });
      expect(v2.entries[0].favorite).toBe(true);
    });

    it('6. Search password locally in decrypted memory', () => {
      let vault = createEmptyVaultData();
      vault = addPassword(vault, {
        websiteName: 'ProtonMail',
        username: 'alice.sec',
        password: 'Proton#Password1',
        category: 'Personal',
        tags: ['email'],
        favorite: false,
      }).vault;
      vault = addPassword(vault, {
        websiteName: 'Stripe',
        username: 'billing',
        password: 'Stripe#Password2',
        category: 'Finance',
        tags: ['payments'],
        favorite: false,
      }).vault;

      const query = 'proton';
      const matches = vault.entries.filter(
        (e) =>
          e.websiteName.toLowerCase().includes(query) ||
          e.username?.toLowerCase().includes(query) ||
          e.tags.some((t) => t.toLowerCase().includes(query))
      );
      expect(matches).toHaveLength(1);
      expect(matches[0].websiteName).toBe('ProtonMail');
    });

    it('7. Generate password using CSPRNG', () => {
      const pw = generateSecurePassword({
        length: 24,
        includeUppercase: true,
        includeLowercase: true,
        includeNumbers: true,
        includeSymbols: true,
        excludeAmbiguous: true,
      });
      expect(pw).toHaveLength(24);
      expect(/[A-Z]/.test(pw)).toBe(true);
      expect(/[a-z]/.test(pw)).toBe(true);
      expect(/[0-9]/.test(pw)).toBe(true);
    });
  });

  // ── NOTES TESTS (8–11) ────────────────────────────────────────────────────
  describe('Secure Notes CRUD & Search', () => {
    it('8. Create note, 9. Edit note, 10. Delete note, 11. Search note', () => {
      const vault = createEmptyVaultData();
      const { vault: v1, created } = addNote(vault, {
        title: 'SSH Recovery Key',
        content: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5...',
        category: 'Development',
        tags: ['ssh', 'backup'],
        favorite: false,
      });
      expect(v1.notes).toHaveLength(1);

      const { vault: v2 } = updateNote(v1, created.id, {
        title: 'SSH Recovery Key (Prod)',
        favorite: true,
      });
      expect(v2.notes[0].title).toBe('SSH Recovery Key (Prod)');
      expect(v2.notes[0].favorite).toBe(true);

      const searchMatches = v2.notes.filter((n) =>
        n.title.toLowerCase().includes('recovery')
      );
      expect(searchMatches).toHaveLength(1);

      const v3 = deleteNote(v2, created.id);
      expect(v3.notes).toHaveLength(0);
    });
  });

  // ── IDENTITY TESTS (12–14) ────────────────────────────────────────────────
  describe('Identity CRUD', () => {
    it('12. Create identity, 13. Edit identity, 14. Delete identity', () => {
      const vault = createEmptyVaultData();
      const { vault: v1, created } = addIdentity(vault, {
        title: 'Personal Identity',
        fullName: 'Alice Johnson',
        email: 'alice@example.com',
        phone: '+1-555-0100',
        address: '123 Privacy Lane',
        city: 'San Francisco',
        state: 'CA',
        postalCode: '94107',
        country: 'USA',
        category: 'Personal',
        favorite: false,
      });
      expect(v1.identities).toHaveLength(1);

      const { vault: v2 } = updateIdentity(v1, created.id, {
        city: 'Seattle',
        state: 'WA',
      });
      expect(v2.identities[0].city).toBe('Seattle');

      const v3 = deleteIdentity(v2, created.id);
      expect(v3.identities).toHaveLength(0);
    });
  });

  // ── CARD TESTS (15–17) ────────────────────────────────────────────────────
  describe('Card CRUD', () => {
    it('15. Create card, 16. Edit card, 17. Delete card', () => {
      const vault = createEmptyVaultData();
      const { vault: v1, created } = addCard(vault, {
        title: 'Corporate Visa',
        cardholderName: 'ALICE JOHNSON',
        cardNumber: '4242424242424242',
        expirationMonth: '08',
        expirationYear: '28',
        cvv: '123',
        cardType: 'Visa',
        category: 'Finance',
        favorite: false,
      });
      expect(v1.cards).toHaveLength(1);

      const { vault: v2 } = updateCard(v1, created.id, {
        expirationYear: '30',
        favorite: true,
      });
      expect(v2.cards[0].expirationYear).toBe('30');
      expect(v2.cards[0].favorite).toBe(true);

      const v3 = deleteCard(v2, created.id);
      expect(v3.cards).toHaveLength(0);
    });
  });

  // ── ENCRYPTION TESTS (18–22) ──────────────────────────────────────────────
  describe('Full Vault AES-256-GCM Encryption & Integrity', () => {
    it('18. Encrypt & 19. Decrypt complete vault', async () => {
      const salt = generateSalt(32);
      const key = await deriveEncryptionKey('MasterPass#2026!', salt, 10000);

      let vault = createEmptyVaultData();
      vault = addPassword(vault, {
        websiteName: 'GitHub',
        password: 'GhSecret#Password1',
        category: 'Development',
        tags: [],
        favorite: true,
      }).vault;
      vault = addNote(vault, {
        title: 'Secret Note',
        content: 'Top secret note content',
        category: 'Personal',
        tags: [],
        favorite: false,
      }).vault;

      const envelope = await encryptVault(vault, key);
      const decrypted = await decryptVault<typeof vault>(envelope, key);

      expect(decrypted.schemaVersion).toBe(1);
      expect(decrypted.entries[0].password).toBe('GhSecret#Password1');
      expect(decrypted.notes[0].content).toBe('Top secret note content');
    });

    it('20. Wrong Master Password fails decryption', async () => {
      const salt = generateSalt(32);
      const correctKey = await deriveEncryptionKey('CorrectMaster#2026', salt, 10000);
      const wrongKey = await deriveEncryptionKey('WrongMaster#2026', salt, 10000);

      const vault = createEmptyVaultData();
      const envelope = await encryptVault(vault, correctKey);

      await expect(decryptVault(envelope, wrongKey)).rejects.toThrow();
    });

    it('21. Modified ciphertext fails AES-GCM integrity verification', async () => {
      const salt = generateSalt(32);
      const key = await deriveEncryptionKey('MasterPass#2026!', salt, 10000);
      const vault = createEmptyVaultData();
      const envelope = await encryptVault(vault, key);

      const tampered = {
        ...envelope,
        ciphertext:
          (envelope.ciphertext[0] === 'A' ? 'B' : 'A') + envelope.ciphertext.slice(1),
      };

      await expect(decryptVault(tampered, key)).rejects.toThrow();
    });

    it('22. Unique IV verification per encryption', async () => {
      const salt = generateSalt(32);
      const key = await deriveEncryptionKey('MasterPass#2026!', salt, 10000);
      const vault = createEmptyVaultData();

      const env1 = await encryptVault(vault, key);
      const env2 = await encryptVault(vault, key);
      expect(env1.iv).not.toBe(env2.iv);
    });
  });

  // ── SYNCHRONIZATION TESTS (23–29) ─────────────────────────────────────────
  describe('Cloud Synchronization, Conflicts & Zero-Knowledge Invariant', () => {
    it('23. Upload encrypted vault, 24. Retrieve, 25. Reopen & decrypt, 29. Backend never sees plaintext', async () => {
      const salt = generateSalt(32);
      const key = await deriveEncryptionKey('SyncMaster#2026!', salt, 10000);
      ephemeralKeyManager.setKey(key);

      let storedPayload: any = null;
      let storedVersion = 1;

      const updateSpy = vi.spyOn(api.vault, 'update').mockImplementation(async (_v, payload) => {
        storedPayload = payload;
        storedVersion += 1;
        return {
          success: true,
          data: { id: 'vault-1', version: storedVersion, updatedAt: new Date().toISOString() },
        };
      });

      vi.spyOn(api.vault, 'get').mockImplementation(async () => ({
        success: true,
        data: {
          id: 'vault-1',
          userId: 'user-1',
          version: storedVersion,
          encryptedPayload: storedPayload,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      }));

      let vault = createEmptyVaultData();
      vault = addPassword(vault, {
        websiteName: 'BankOfPrivacy',
        username: 'alice_bank',
        password: 'UltraSecretBankPassword#99',
        category: 'Finance',
        tags: [],
        favorite: true,
      }).vault;

      const syncRes = await encryptAndSyncVault(vault, 1, key);
      expect(syncRes.version).toBe(2);

      // 29. Verify backend payload contains zero plaintext secrets
      const serialized = JSON.stringify(updateSpy.mock.calls[0][1]);
      expect(serialized).not.toContain('UltraSecretBankPassword#99');
      expect(serialized).not.toContain('BankOfPrivacy');
      expect(serialized).not.toContain('alice_bank');

      // 24 & 25. Retrieve & decrypt with key
      const remote = await decryptRemoteVault(key);
      expect(remote.version).toBe(2);
      expect(remote.vaultData.entries[0].websiteName).toBe('BankOfPrivacy');
      expect(remote.vaultData.entries[0].password).toBe('UltraSecretBankPassword#99');
    });

    it('26. Version conflict sets conflict status and preserves pending changes', async () => {
      const salt = generateSalt(32);
      const key = await deriveEncryptionKey('ConflictMaster#2026!', salt, 10000);
      ephemeralKeyManager.setKey(key);

      vi.spyOn(api.vault, 'update').mockRejectedValue(
        Object.assign(new Error('Version conflict'), { status: 409, code: 'VERSION_CONFLICT' })
      );

      await expect(
        useVaultStore.getState().saveItem({
          type: 'login',
          title: 'ConflictSite',
          password: 'Conflict#Password1',
          favorite: false,
        })
      ).rejects.toThrow(VaultConflictError);

      expect(useVaultStore.getState().syncStatus).toBe('conflict');
      expect(useVaultStore.getState().pendingVaultData?.entries).toHaveLength(1);
    });

    it('27. Network failure & 28. Retry synchronization', async () => {
      const salt = generateSalt(32);
      const key = await deriveEncryptionKey('RetryMaster#2026!', salt, 10000);
      ephemeralKeyManager.setKey(key);

      const updateSpy = vi
        .spyOn(api.vault, 'update')
        .mockRejectedValueOnce(new Error('Network down'))
        .mockRejectedValueOnce(new Error('Network down'))
        .mockRejectedValueOnce(new Error('Network down'))
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'v1', version: 2, updatedAt: new Date().toISOString() },
        });

      await expect(
        useVaultStore.getState().saveItem({
          type: 'login',
          title: 'RetrySite',
          password: 'Retry#Password1',
          favorite: false,
        })
      ).rejects.toThrow(VaultNetworkError);

      expect(useVaultStore.getState().syncStatus).toBe('failed');
      expect(useVaultStore.getState().pendingVaultData).not.toBeNull();

      await useVaultStore.getState().retrySync();
      expect(useVaultStore.getState().syncStatus).toBe('synced');
      expect(useVaultStore.getState().vaultVersion).toBe(2);
      expect(updateSpy).toHaveBeenCalledTimes(4);
    });
  });
});

