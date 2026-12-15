let activeSystemModalCount = 0;

export function beginSystemModalInteraction(): void {
  activeSystemModalCount += 1;
}

export function endSystemModalInteraction(): void {
  if (activeSystemModalCount > 0) {
    activeSystemModalCount -= 1;
  }
}

export function isSystemModalInteractionActive(): boolean {
  return activeSystemModalCount > 0;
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

