import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';

// Load environment configuration: always prioritize .env.test during test/Vitest runs
const isTestRuntime =
  process.env.VITEST === 'true' ||
  process.env.NODE_ENV === 'test';

if (isTestRuntime) {
  process.env.NODE_ENV = 'test';
  const localEnvTest = path.resolve(process.cwd(), '.env.test');
  const workspaceEnvTest = path.resolve(process.cwd(), 'backend', '.env.test');
  const testEnvPath = fs.existsSync(localEnvTest) ? localEnvTest : workspaceEnvTest;
  dotenv.config({ path: testEnvPath, override: true });
} else {
  dotenv.config();
}

const environmentSchema = z.object({
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  PORT: z.coerce.number().default(5000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  FRONTEND_URL: z.string().default('http://localhost:5173'),
  EXTENSION_ORIGINS: z.string().default(''),
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  
  // High-entropy cryptographic secrets
  // SESSION_SECRET is optional/reserved (SessionService uses 256-bit CSPRNG opaque tokens + SHA-256)
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters when set').optional(),
  AUTH_PROTOCOL_SECRET: z.string().min(32, 'AUTH_PROTOCOL_SECRET must be at least 32 characters'),
  TOTP_ENCRYPTION_KEY: z.string().min(32, 'TOTP_ENCRYPTION_KEY must be at least 32 characters'),

  // Rate Limiting
  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(900000), // 15 mins
  RATE_LIMIT_MAX: z.coerce.number().default(100),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().default(10),

  // API Config
  API_PREFIX: z.string().default('/api'),
  API_VERSION: z.string().default('v1'),
});

const validateEnvironment = () => {
  const parsed = environmentSchema.safeParse(process.env);
  if (!parsed.success) {
    // Sanitize error format: ensure no secrets are printed in output
    const issues = parsed.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    console.error('❌ Environment validation failed:', JSON.stringify(issues, null, 2));
    throw new Error('Invalid environment configuration');
  }
  if (parsed.data.NODE_ENV === 'production') {
    const insecureMarkers = [
      'change_me',
      'generate_strong',
      'test_session_secret',
      'test_auth_secret',
      '0123456789abcdef0123456789abcdef',
    ];
    for (const secretVal of [
      parsed.data.SESSION_SECRET,
      parsed.data.AUTH_PROTOCOL_SECRET,
      parsed.data.TOTP_ENCRYPTION_KEY,
    ]) {
      if (secretVal && insecureMarkers.some((m) => secretVal.includes(m))) {
        throw new Error('Insecure placeholder secret detected in production environment');
      }
    }
  }
  return parsed.data;
};

export const env = validateEnvironment();
export type Environment = z.infer<typeof environmentSchema>;

