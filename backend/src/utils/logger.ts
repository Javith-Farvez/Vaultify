import { env } from '../config/environment.js';

type LogLevel = 'info' | 'warn' | 'error' | 'security';

// Sensitive keys to redact from logs
const REDACTED_KEYS = [
  'password',
  'masterpassword',
  'token',
  'sessiontoken',
  'ciphertext',
  'encryptedblob',
  'secret',
  'totp',
  'authverifier',
  'authsalt',
  'clientresponse',
  'derivedkey',
  'mek',
  'challenge',
  'cookie',
  'authorization',
];

const sanitizeLogData = (data: unknown): unknown => {
  if (!data || typeof data !== 'object') {
    return data;
  }

  if (Array.isArray(data)) {
    return data.map(sanitizeLogData);
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    const lowerKey = key.toLowerCase();
    if (REDACTED_KEYS.some((k) => lowerKey.includes(k))) {
      sanitized[key] = '[REDACTED_SECRET]';
    } else if (typeof value === 'object' && value !== null) {
      sanitized[key] = sanitizeLogData(value);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
};

class StructuredLogger {
  private log(level: LogLevel, message: string, meta?: unknown) {
    if (env.NODE_ENV === 'test' && level !== 'error') {
      return; // Keep test logs clean
    }

    const payload = {
      level,
      message,
      timestamp: new Date().toISOString(),
      ...(meta !== undefined ? { details: sanitizeLogData(meta) } : {}),
    };

    if (level === 'error') {
      console.error(JSON.stringify(payload));
    } else if (level === 'warn') {
      console.warn(JSON.stringify(payload));
    } else {
      console.log(JSON.stringify(payload));
    }
  }

  public info(message: string, meta?: unknown) {
    this.log('info', message, meta);
  }

  public warn(message: string, meta?: unknown) {
    this.log('warn', message, meta);
  }

  public error(message: string, meta?: unknown) {
    this.log('error', message, meta);
  }

  public security(message: string, meta?: unknown) {
    this.log('security', `[SECURITY EVENT] ${message}`, meta);
  }
}

export const logger = new StructuredLogger();

