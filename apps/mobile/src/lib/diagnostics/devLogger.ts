const FORBIDDEN_LOG_KEYS = [
  'password',
  'masterpassword',
  'confirmpassword',
  'mek',
  'activemek',
  'pendingmek',
  'token',
  'twofactortoken',
  'authverifier',
  'authproof',
  'clientresponse',
  'secret',
  'privatekey',
  'plaintext',
  'keybytes',
  'wrapsecret',
  'derivedkey',
  'authkey',
  'challenge',
  'authsalt',
  'saltb64',
  'recoverycode',
  'totpcode',
  'otpauth',
  'verifier',
  'passphrase',
  'backuppassword',
  'ciphertext',
  'rawjson',
  'vaultdata',
  'cardnumber',
  'cvv',
  'username',
];

function isDevLoggingEnabled(): boolean {
  if (typeof globalThis !== 'undefined' && (globalThis as any).__DEV__ === true) {
    return true;
  }
  return typeof process !== 'undefined' && process.env?.NODE_ENV === 'development';
}

export function sanitizeStageMeta(
  meta?: Record<string, unknown>
): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    const lower = key.toLowerCase();
    if (FORBIDDEN_LOG_KEYS.some((forbidden) => lower.includes(forbidden))) {
      clean[key] = '[REDACTED]';
      continue;
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      clean[key] = sanitizeStageMeta(value as Record<string, unknown>);
    } else {
      clean[key] = value;
    }
  }
  return clean;
}

export type StageLogSink = (message: string, meta?: Record<string, unknown>) => void;

let customDevSink: StageLogSink | null = null;

export function setDevStageLogSink(sink: StageLogSink | null): void {
  customDevSink = sink;
}

/**
 * Logs non-sensitive development lifecycle events during mobile registration.
 * Never logs passwords, master keys, MEKs, tokens, or plaintext secrets.
 */
export function logRegistrationStage(
  stage: string,
  meta?: Record<string, unknown>
): void {
  const safeMeta = sanitizeStageMeta(meta);
  if (customDevSink) {
    customDevSink(`[Vaultify:Register] ${stage}`, safeMeta);
    return;
  }
  if (!isDevLoggingEnabled()) {
    return;
  }
  if (safeMeta) {
    console.info(`[Vaultify:Register] ${stage}`, JSON.stringify(safeMeta));
  } else {
    console.info(`[Vaultify:Register] ${stage}`);
  }
}

/**
 * Logs non-sensitive development lifecycle events during mobile login, unlock, and 2FA.
 * Never logs passwords, derived keys, authentication verifiers, MEKs, salts, or tokens.
 */
export function logAuthStage(
  stage: string,
  meta?: Record<string, unknown>
): void {
  const safeMeta = sanitizeStageMeta(meta);
  if (customDevSink) {
    customDevSink(`[Vaultify:Auth] ${stage}`, safeMeta);
    return;
  }
  if (!isDevLoggingEnabled()) {
    return;
  }
  if (safeMeta) {
    console.info(`[Vaultify:Auth] ${stage}`, JSON.stringify(safeMeta));
  } else {
    console.info(`[Vaultify:Auth] ${stage}`);
  }
}

/**
 * Logs non-sensitive diagnostic stages during encrypted backup restore, forwarding
 * to both JS console and native Logcat (`VaultifyRestore`) when running on Android.
 * Never logs passphrases, keys, raw backup payloads, or decrypted vault items.
 */
export function logRestoreStage(
  stage: string,
  meta?: Record<string, unknown>
): void {
  const safeMeta = sanitizeStageMeta(meta);
  if (customDevSink) {
    customDevSink(`[Vaultify:Restore] ${stage}`, safeMeta);
    return;
  }

  const serializedMeta = safeMeta ? JSON.stringify(safeMeta) : '';
  if (serializedMeta) {
    console.info(`[Vaultify:Restore] ${stage}`, serializedMeta);
  } else {
    console.info(`[Vaultify:Restore] ${stage}`);
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const rn = require('react-native');
    const nativeCrypto = rn?.NativeModules?.VaultifyCrypto;
    if (typeof nativeCrypto?.logRestoreDiagnostic === 'function') {
      nativeCrypto.logRestoreDiagnostic(stage, serializedMeta);
    }
  } catch {
    // Non-RN runtime (Vitest / Web)
  }
}

