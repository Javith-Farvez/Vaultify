import { describe, it, expect, beforeEach } from 'vitest';
import {
  generatePassphrase,
  estimateSecretStrength,
  PASSPHRASE_WORD_LIST,
} from '../lib/crypto/passphrase';
import {
  exportEncryptedBackup,
  importEncryptedBackup,
  importFromCSV,
  deduplicateImportedItems,
} from '../lib/crypto/backup';
import { analyzePasswordHealth } from '../lib/security/passwordHealth';
import {
  useNotificationStore,
  DEFAULT_NOTIFICATION_PREFERENCES,
} from '../store/useNotificationStore';
import { VaultItem } from '../types';

function makeLogin(overrides: Partial<VaultItem>): VaultItem {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    type: 'login',
    title: 'Sample',
    username: 'user@example.com',
    password: 'StrongPassword#2026!',
    url: 'https://example.com',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('Phase 12 – Generator, Insights, Backup & Notification Features', () => {
  beforeEach(() => {
    useNotificationStore.setState({
      notifications: [],
      preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES },
    });
  });

  it('generates unbiased CSPRNG passphrases from the 512-word list and estimates strength', () => {
    expect(PASSPHRASE_WORD_LIST.length).toBe(512);
    const p1 = generatePassphrase({ wordCount: 5, separator: '-', capitalize: true, includeNumber: true });
    const p2 = generatePassphrase({ wordCount: 5, separator: '-', capitalize: true, includeNumber: true });
    expect(p1).not.toBe(p2);
    expect(p1.split('-').length).toBe(5);
    expect(/\d/.test(p1)).toBe(true);

    const est = estimateSecretStrength(p1, 'passphrase', { wordCount: 5, includeNumber: true });
    expect(est.entropyBits).toBeGreaterThanOrEqual(50);
    expect(est.crackTimeOffline).toBeTruthy();
    expect(est.criteria.every((c) => c.met)).toBe(true);
  });

  it('detects duplicate credentials locally by normalized host and username', () => {
    const items: VaultItem[] = [
      makeLogin({ id: '1', title: 'GitHub Work', url: 'https://github.com/login', username: 'alice@dev.io' }),
      makeLogin({ id: '2', title: 'GitHub Alias', url: 'https://github.com/settings', username: 'Alice@Dev.io', password: 'DifferentStrong#Password99!' }),
      makeLogin({ id: '3', title: 'GitLab', url: 'https://gitlab.com', username: 'alice@dev.io', password: 'AnotherStrong#Password88!' }),
    ];

    const report = analyzePasswordHealth(items);
    expect(report.duplicateCredentials).toHaveLength(1);
    expect(report.duplicateCredentials[0].items.map((i) => i.id)).toEqual(['1', '2']);
    expect(report.recommendations.some((r) => r.category === 'duplicate')).toBe(true);
  });

  it('enforces backup integrity SHA-256 verification, version checks, RFC 4180 CSV parsing, and non-destructive merge', async () => {
    const items = [
      makeLogin({ id: 'a1', title: 'Acme', username: 'alice', password: 'Secret#Password1' }),
    ];
    const json = await exportEncryptedBackup(items, 'BackupStrong#2026', 1000);
    const parsed = JSON.parse(json);
    expect(parsed.formatVersion).toBe(1);
    expect(parsed.integritySha256).toMatch(/^[0-9a-f]{64}$/);

    // Integrity check rejects modified ciphertext/metadata BEFORE decryption
    const tamperedJson = JSON.stringify({
      ...parsed,
      integritySha256: '0'.repeat(64),
    });
    await expect(importEncryptedBackup(tamperedJson, 'BackupStrong#2026')).rejects.toThrow(
      /integrity check failed/i
    );

    // Unsupported version rejected cleanly
    const futureJson = JSON.stringify({ ...parsed, formatVersion: 99 });
    await expect(importEncryptedBackup(futureJson, 'BackupStrong#2026')).rejects.toThrow(
      /Unsupported backup formatVersion/i
    );

    // Valid import succeeds
    const restored = await importEncryptedBackup(json, 'BackupStrong#2026');
    expect(restored).toHaveLength(1);

    // RFC 4180 CSV handles quoted commas & escaped quotes cleanly
    const csv = [
      'name,url,username,password,note',
      '"Acme, Inc.",https://acme.test,alice,"Pa""ss,123","line one"',
      'GitLab,https://gitlab.com,bob,AnotherPass#99,',
    ].join('\n');
    const csvItems = importFromCSV(csv);
    expect(csvItems).toHaveLength(2);
    expect(csvItems[0].title).toBe('Acme, Inc.');
    expect(csvItems[0].password).toBe('Pa"ss,123');

    // Non-destructive deduplication skips exact match
    const merge = deduplicateImportedItems(items, [
      { ...items[0], title: 'Acme' },
      ...csvItems,
    ]);
    expect(merge.skippedDuplicates).toBe(1);
    expect(merge.uniqueToImport).toHaveLength(2);
  });

  it('respects user notification preferences and suppresses disabled alert categories', () => {
    const store = useNotificationStore.getState();
    store.setPreferences({ newLogin: false, emergencyRequests: true });

    useNotificationStore.getState().addNotification({
      type: 'new_login',
      title: 'New Sign-In',
      message: 'Should be suppressed',
      severity: 'info',
    });
    expect(useNotificationStore.getState().notifications).toHaveLength(0);

    useNotificationStore.getState().addNotification({
      type: 'emergency_access',
      title: 'Emergency Access Requested',
      message: 'Contact requested access.',
      severity: 'critical',
    });
    expect(useNotificationStore.getState().notifications).toHaveLength(1);
  });
});

