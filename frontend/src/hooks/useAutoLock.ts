import { useState, useEffect, useRef, useCallback } from 'react';
import { useAuthStore } from '../store/useAuthStore';
import { useVaultStore } from '../store/useVaultStore';
import { ephemeralKeyManager } from '../lib/crypto';
import { api } from '../services/api';

export const AUTO_LOCK_OPTIONS = [1, 5, 10, 15, 30] as const;
export type AutoLockMinutes = (typeof AUTO_LOCK_OPTIONS)[number];

const STORAGE_KEY = 'vaultify_autolock_minutes';

export function getSavedAutoLockMinutes(): AutoLockMinutes {
  if (typeof localStorage === 'undefined') return 15;
  const raw = Number(localStorage.getItem(STORAGE_KEY));
  return (AUTO_LOCK_OPTIONS as readonly number[]).includes(raw)
    ? (raw as AutoLockMinutes)
    : 15;
}

export function formatCountdown(totalSeconds: number): string {
  const mins = Math.floor(Math.max(0, totalSeconds) / 60);
  const secs = Math.max(0, totalSeconds) % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Automatic inactivity vault-lock hook.
 *
 * Tracks user interaction events, updates a live countdown, and performs
 * best-effort memory clearing of decrypted vault state and key references
 * when the configured timeout elapses or when locked manually.
 */
export function useAutoLock() {
  const { isAuthenticated, isVaultUnlocked, lockVault } = useAuthStore();
  const clearVaultMemory = useVaultStore((s) => s.clearVaultMemory);

  const [timeoutMinutes, setTimeoutMinutesState] = useState<AutoLockMinutes>(
    getSavedAutoLockMinutes
  );
  const [remainingSeconds, setRemainingSeconds] = useState<number>(
    () => getSavedAutoLockMinutes() * 60
  );

  const lastActivityRef = useRef<number>(Date.now());

  const lockNow = useCallback(
    (reason: 'manual' | 'auto_lock' = 'manual') => {
      clearVaultMemory();
      lockVault();
      if (isAuthenticated) {
        api.security.recordVaultLocked(reason).catch(() => {});
      }
    },
    [clearVaultMemory, lockVault, isAuthenticated]
  );

  const resetActivity = useCallback(() => {
    lastActivityRef.current = Date.now();
    setRemainingSeconds(timeoutMinutes * 60);
  }, [timeoutMinutes]);

  const setTimeoutMinutes = useCallback((minutes: AutoLockMinutes) => {
    setTimeoutMinutesState(minutes);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, String(minutes));
    }
    ephemeralKeyManager.setAutoLockMinutes(minutes);
    lastActivityRef.current = Date.now();
    setRemainingSeconds(minutes * 60);
  }, []);

  useEffect(() => {
    ephemeralKeyManager.setAutoLockMinutes(timeoutMinutes);
  }, [timeoutMinutes]);

  useEffect(() => {
    if (!isAuthenticated || !isVaultUnlocked) {
      return;
    }

    lastActivityRef.current = Date.now();
    setRemainingSeconds(timeoutMinutes * 60);

    const handleActivity = () => {
      lastActivityRef.current = Date.now();
    };

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        const elapsedSec = Math.floor((Date.now() - lastActivityRef.current) / 1000);
        if (elapsedSec >= timeoutMinutes * 60) {
          lockNow('auto_lock');
        }
      }
    };

    const events: (keyof WindowEventMap)[] = [
      'mousemove',
      'keydown',
      'mousedown',
      'touchstart',
      'scroll',
    ];

    events.forEach((ev) => window.addEventListener(ev, handleActivity, { passive: true }));
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    const intervalId = setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - lastActivityRef.current) / 1000);
      const remaining = Math.max(0, timeoutMinutes * 60 - elapsedSec);
      setRemainingSeconds(remaining);

      if (remaining === 0) {
        lockNow('auto_lock');
      }
    }, 1000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, handleActivity));
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      clearInterval(intervalId);
    };
  }, [isAuthenticated, isVaultUnlocked, timeoutMinutes, lockNow]);

  return {
    timeoutMinutes,
    setTimeoutMinutes,
    remainingSeconds,
    formattedCountdown: formatCountdown(remainingSeconds),
    resetActivity,
    lockNow,
  };
}

