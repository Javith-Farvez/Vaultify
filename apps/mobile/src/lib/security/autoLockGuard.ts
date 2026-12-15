let activeSystemModalCount = 0;
let lastSystemModalEndedAt = 0;
export const SYSTEM_MODAL_POST_RETURN_GRACE_MS = 3000;

export function beginSystemModalInteraction(): void {
  activeSystemModalCount += 1;
}

export function endSystemModalInteraction(now: number = Date.now()): void {
  if (activeSystemModalCount > 0) {
    activeSystemModalCount -= 1;
    if (activeSystemModalCount === 0) {
      lastSystemModalEndedAt = now;
    }
  }
}

export function isSystemModalInteractionActive(): boolean {
  return activeSystemModalCount > 0;
}

/**
 * True while a system picker/share modal is active OR within a short post-return
 * grace window so Android OEM AppState focus jitter on Activity return cannot auto-lock.
 */
export function isSystemModalBypassActive(
  now: number = Date.now(),
  graceMs: number = SYSTEM_MODAL_POST_RETURN_GRACE_MS
): boolean {
  if (activeSystemModalCount > 0) {
    return true;
  }
  return lastSystemModalEndedAt > 0 && Math.max(0, now - lastSystemModalEndedAt) < graceMs;
}

/**
 * Executes an OS modal flow (Android DocumentPicker, SAF folder picker, Share Sheet)
 * without triggering lock-on-background while the OS activity covers the app.
 */
export async function runWithSystemPickerBypass<T>(fn: () => Promise<T>): Promise<T> {
  beginSystemModalInteraction();
  try {
    return await fn();
  } finally {
    endSystemModalInteraction();
  }
}

export function isInactivityTimeoutElapsed(
  lastActivityAt: number,
  autoLockMinutes: number,
  now: number = Date.now()
): boolean {
  if (!Number.isFinite(autoLockMinutes) || autoLockMinutes <= 0) {
    return false;
  }
  const idleMs = Math.max(0, now - lastActivityAt);
  return idleMs >= autoLockMinutes * 60 * 1000;
}

export function shouldAutoLockOnAppStateTransition(params: {
  prevState: string;
  nextState: string;
  lockOnBackground: boolean;
  status: string;
  systemModalActive: boolean;
}): boolean {
  return (
    params.prevState === 'active' &&
    (params.nextState === 'background' || params.nextState === 'inactive') &&
    params.lockOnBackground &&
    params.status === 'unlocked' &&
    !params.systemModalActive
  );
}

