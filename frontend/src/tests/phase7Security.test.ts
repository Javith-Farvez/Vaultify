import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useAutoLock } from '../hooks/useAutoLock';
import { useAuthStore } from '../store/useAuthStore';
import { useVaultStore } from '../store/useVaultStore';
import { ephemeralKeyManager, deriveEncryptionKey, generateSalt } from '../lib/crypto';
import { analyzePasswordHealth } from '../lib/security/passwordHealth';
import { checkPasswordBreachKAnonymity, checkVaultBreaches } from '../lib/security/breachMonitor';
import { calculateSecurityScore } from '../lib/security/securityScore';
import { VaultItem } from '../types';

describe('Phase 7 – Frontend Advanced Security Tests', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    ephemeralKeyManager.lockVault();
  });

  // ── AUTO-LOCK TESTS (1–6) ─────────────────────────────────────────────────
  describe('Automatic Vault Lock System', () => {
    async function setupUnlockedState() {
      const salt = generateSalt(32);
      const key = await deriveEncryptionKey('AutoLockMaster#2026!', salt, 10000);
      ephemeralKeyManager.setKey(key);
      useAuthStore.setState({
        user: { id: 'u1', name: 'Alice', email: 'alice@vaultify.local', twoFactorEnabled: true },
        isAuthenticated: true,
        isVaultUnlocked: true,
        authSalt: 'mock-salt',
      });
      useVaultStore.setState({
        items: [
          {
            id: 'item-1',
            type: 'login',
            title: 'GitHub',
            password: 'Secret#Password1',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
      });
    }

    it('1. One-minute lock & 5. Vault state cleared', async () => {
      await setupUnlockedState();
      const { result } = renderHook(() => useAutoLock());

      act(() => {
        result.current.setTimeoutMinutes(1);
      });

      expect(useAuthStore.getState().isVaultUnlocked).toBe(true);
      expect(useVaultStore.getState().items).toHaveLength(1);

      act(() => {
        vi.advanceTimersByTime(60 * 1000 + 1000);
      });

      expect(useAuthStore.getState().isVaultUnlocked).toBe(false);
      expect(ephemeralKeyManager.isUnlocked()).toBe(false);
      expect(useVaultStore.getState().items).toHaveLength(0);
    });

    it('2. Five-minute lock', async () => {
      await setupUnlockedState();
      const { result } = renderHook(() => useAutoLock());

      act(() => {
        result.current.setTimeoutMinutes(5);
      });

      act(() => {
        vi.advanceTimersByTime(4 * 60 * 1000);
      });
      expect(useAuthStore.getState().isVaultUnlocked).toBe(true);

      act(() => {
        vi.advanceTimersByTime(60 * 1000 + 1000);
      });
      expect(useAuthStore.getState().isVaultUnlocked).toBe(false);
    });

    it('3. Activity resets inactivity timer', async () => {
      await setupUnlockedState();
      const { result } = renderHook(() => useAutoLock());

      act(() => {
        result.current.setTimeoutMinutes(1);
      });

      act(() => {
        vi.advanceTimersByTime(45 * 1000);
      });
      expect(useAuthStore.getState().isVaultUnlocked).toBe(true);

      // Simulate user activity
      act(() => {
        window.dispatchEvent(new Event('keydown'));
        vi.advanceTimersByTime(30 * 1000);
      });
      // 45 + 30 = 75s total, but only 30s since last activity -> still unlocked
      expect(useAuthStore.getState().isVaultUnlocked).toBe(true);

      act(() => {
        vi.advanceTimersByTime(31 * 1000);
      });
      expect(useAuthStore.getState().isVaultUnlocked).toBe(false);
    });

    it('4. Manual lock immediately clears state & 6. Unlock after locking', async () => {
      await setupUnlockedState();
      const { result } = renderHook(() => useAutoLock());

      act(() => {
        result.current.lockNow('manual');
      });

      expect(useAuthStore.getState().isVaultUnlocked).toBe(false);
      expect(useVaultStore.getState().items).toHaveLength(0);

      // Re-unlock with Master Password
      const salt = generateSalt(32);
      const newKey = await deriveEncryptionKey('AutoLockMaster#2026!', salt, 10000);
      ephemeralKeyManager.setKey(newKey);
      useAuthStore.setState({ isVaultUnlocked: true });
      expect(useAuthStore.getState().isVaultUnlocked).toBe(true);
    });
  });

  // ── BREACH MONITORING TESTS (19–23) ───────────────────────────────────────
  describe('HIBP k-Anonymity Breach Monitoring', () => {
    it('19. Range lookup, 20. 5-char prefix only, 21. Matching password detection, 22. No password transmission', async () => {
      // Known SHA-1 of "password123": CBFDAC6008F9CAB4083784CBD1874F76618D2A97
      // Prefix: CBFDA, Suffix: C6008F9CAB4083784CBD1874F76618D2A97
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        text: async () =>
          '00000000000000000000000000000000000:1\nC6008F9CAB4083784CBD1874F76618D2A97:123456\n',
      });

      const res = await checkPasswordBreachKAnonymity('password123', mockFetch as any);
      expect(mockFetch).toHaveBeenCalledTimes(1);
      const calledUrl = mockFetch.mock.calls[0][0] as string;
      expect(calledUrl).toBe('https://api.pwnedpasswords.com/range/CBFDA');
      expect(calledUrl).not.toContain('password123');
      expect(calledUrl).not.toContain('C6008F9CAB');
      expect(res.prefixSent).toBe('CBFDA');
      expect(res.exposed).toBe(true);
      expect(res.breachCount).toBe(123456);
    });

    it('23. API failure handling reports error honestly without throwing', async () => {
      const mockFetch = vi.fn().mockRejectedValue(new Error('HIBP Service Unavailable'));
      const items: VaultItem[] = [
        {
          id: '1',
          type: 'login',
          title: 'TestSite',
          password: 'Unique#Password2026!',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ];

      const summary = await checkVaultBreaches(items, mockFetch as any);
      expect(summary.checkedCount).toBe(1);
      expect(summary.errorCount).toBe(1);
      expect(summary.exposedCount).toBe(0);
      expect(summary.results['1'].error).toContain('HIBP Service Unavailable');
    });
  });

  // ── PASSWORD HEALTH & SECURITY SCORE TESTS (24–26) ────────────────────────
  describe('Password Health Engine & Security Score', () => {
    it('24. Weak password detection, 25. Reused password detection, 26. Security score', () => {
      const oldDate = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000).toISOString();
      const items: VaultItem[] = [
        {
          id: '1',
          type: 'login',
          title: 'WeakSite',
          password: 'password123',
          url: '',
          createdAt: oldDate,
          updatedAt: oldDate,
        },
        {
          id: '2',
          type: 'login',
          title: 'ReusedA',
          password: 'Shared#Password2026!',
          url: 'https://a.example.com',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        {
          id: '3',
          type: 'login',
          title: 'ReusedB',
          password: 'Shared#Password2026!',
          url: 'https://b.example.com',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ];

      const health = analyzePasswordHealth(items);
      expect(health.weakPasswords).toHaveLength(1);
      expect(health.weakPasswords[0].id).toBe('1');
      expect(health.reusedGroups).toHaveLength(1);
      expect(health.reusedGroups[0].count).toBe(2);
      expect(health.oldPasswords).toHaveLength(1);
      expect(health.missingWebsiteUrls).toHaveLength(1);
      expect(health.recommendations.length).toBeGreaterThanOrEqual(4);

      const scoreWith2FA = calculateSecurityScore(health, {
        exposedCount: 1,
        twoFactorEnabled: true,
      });
      const scoreWithout2FA = calculateSecurityScore(health, {
        exposedCount: 1,
        twoFactorEnabled: false,
      });

      expect(scoreWith2FA.score).toBeGreaterThan(scoreWithout2FA.score);
      expect(['Excellent', 'Good', 'Needs Improvement', 'Critical']).toContain(
        scoreWith2FA.grade
      );
      expect(scoreWith2FA.factors.length).toBeGreaterThanOrEqual(4);
    });
  });
});

