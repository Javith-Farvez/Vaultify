import { useEffect, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { useAppStore } from '../store/useAppStore';
import {
  isInactivityTimeoutElapsed,
  isSystemModalBypassActive,
  shouldAutoLockOnAppStateTransition,
} from '../lib/security/autoLockGuard';

function getScreenCaptureModule(): any {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('expo-screen-capture');
  } catch {
    return null;
  }
}

function getClipboardModule(): any {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('expo-clipboard');
  } catch {
    return null;
  }
}

let activeClipboardTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Copies sensitive text to OS clipboard and schedules best-effort clearing after 30s
 * (Android 13+ & iOS 16+ limit background clipboard replacement, so timer runs best-effort
 * and updates user banner cleanly).
 */
export async function copySensitiveWithAutoClear(
  label: string,
  secretValue: string,
  clearAfterMs = 30000
): Promise<void> {
  const Clipboard = getClipboardModule();
  if (Clipboard?.setStringAsync) {
    await Clipboard.setStringAsync(secretValue);
  }
  useAppStore
    .getState()
    .setClipboardBanner(`${label} copied (auto-clear in ${Math.round(clearAfterMs / 1000)}s)`);

  if (activeClipboardTimer) {
    clearTimeout(activeClipboardTimer);
  }

  activeClipboardTimer = setTimeout(async () => {
    try {
      if (Clipboard?.getStringAsync && Clipboard?.setStringAsync) {
        const current = await Clipboard.getStringAsync();
        if (current === secretValue) {
          await Clipboard.setStringAsync('');
        }
      }
    } catch {
      // Best-effort clipboard clearing when OS restricts background clipboard writes
    } finally {
      useAppStore.getState().setClipboardBanner(null);
      activeClipboardTimer = null;
    }
  }, clearAfterMs);
}

/**
 * Enforces mobile runtime security posture:
 * - Immediate lock when app moves to background/inactive if `lockOnBackground` enabled.
 * - Periodic inactivity auto-lock check against `settings.autoLockMinutes`.
 * - Screenshot / app-switcher preview blocking via `expo-screen-capture` (FLAG_SECURE on Android).
 */
export function useMobileSecurityLifecycle() {
  const status = useAppStore((s) => s.status);
  const settings = useAppStore((s) => s.settings);
  const lockVault = useAppStore((s) => s.lockVault);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  useEffect(() => {
    const ScreenCapture = getScreenCaptureModule();
    if (!ScreenCapture) return;

    let active = true;
    const syncCapture = async () => {
      try {
        if (settings.screenshotProtection && active) {
          await ScreenCapture.preventScreenCaptureAsync?.('vaultify-mobile-protection');
        } else {
          await ScreenCapture.allowScreenCaptureAsync?.('vaultify-mobile-protection');
        }
      } catch {
        // Unsupported runtime environment (e.g. web preview)
      }
    };
    syncCapture();

    return () => {
      active = false;
      ScreenCapture.allowScreenCaptureAsync?.('vaultify-mobile-protection').catch(() => { });
    };
  }, [settings.screenshotProtection]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const prev = appStateRef.current;
      appStateRef.current = nextState;

      const currentState = useAppStore.getState();
      const modalBypassActive = isSystemModalBypassActive();
      if (
        shouldAutoLockOnAppStateTransition({
          prevState: prev,
          nextState,
          lockOnBackground: currentState.settings.lockOnBackground,
          status: currentState.status,
          systemModalActive: modalBypassActive,
        })
      ) {
        lockVault('auto_lock');
      } else if (nextState === 'active' && currentState.status === 'unlocked') {
        if (
          !modalBypassActive &&
          isInactivityTimeoutElapsed(
            currentState.lastActivityAt,
            currentState.settings.autoLockMinutes
          )
        ) {
          lockVault('auto_lock');
        } else if (!modalBypassActive && currentState.hasUnsyncedChanges) {
          currentState.syncVault().catch(() => {});
        }
      }
    });

    return () => sub.remove();
  }, [settings.lockOnBackground, settings.autoLockMinutes, lockVault]);

  useEffect(() => {
    if (status !== 'unlocked') return;
    const interval = setInterval(() => {
      const state = useAppStore.getState();
      if (state.status !== 'unlocked' || isSystemModalBypassActive()) return;
      if (isInactivityTimeoutElapsed(state.lastActivityAt, state.settings.autoLockMinutes)) {
        state.lockVault('auto_lock');
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [status, settings.autoLockMinutes]);
}

