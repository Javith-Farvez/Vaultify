import crypto from 'crypto';
import prisma from '../src/config/database.js';
import { env } from '../src/config/environment.js';
import { logger } from '../src/utils/logger.js';

const DEMO_EMAIL = 'demo@vaultify.local';
const DEMO_NAME = 'Vaultify Demo User';
const DEMO_MASTER_PASSWORD = 'DemoPassword@2026!SecureKey';

// Domain constants exactly matching frontend cryptoTypes.ts
const DOMAIN_AUTHENTICATION = 'vaultify:auth:domain:v1';
const DOMAIN_AUTH_HASH_PREFIX = 'vaultify:proof:hash:v1:';

function encryptVerifier(verifier: string): string {
  const iv = crypto.randomBytes(12);
  const key = crypto.createHash('sha256').update(env.AUTH_PROTOCOL_SECRET).digest();
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  let encrypted = cipher.update(verifier, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted}`;
}

async function main() {
  logger.info('Seeding development database with zero-knowledge test user...');

  // 1. Check if demo user already exists
  const existingUser = await prisma.user.findUnique({
    where: { email: DEMO_EMAIL },
  });

  if (existingUser) {
    logger.info(`User ${DEMO_EMAIL} already exists in database. Skipping seed.`);
    return;
  }

  // 2. Generate 32-byte cryptographic salt
  const saltBytes = crypto.randomBytes(32);
  const saltBase64 = saltBytes.toString('base64');

  // 3. Derive domain-separated authentication salt: SHA-256(salt || domain)
  const domainSalt = crypto
    .createHash('sha256')
    .update(Buffer.concat([saltBytes, Buffer.from(DOMAIN_AUTHENTICATION, 'utf8')]))
    .digest();

  // 4. Derive 32-byte raw authentication key using PBKDF2 (600,000 iterations)
  const authKey = crypto.pbkdf2Sync(DEMO_MASTER_PASSWORD, domainSalt, 600000, 32, 'sha256');

  // 5. Compute one-way blind authentication proof hash
  const authProofHashHex = crypto
    .createHash('sha256')
    .update(Buffer.concat([Buffer.from(DOMAIN_AUTH_HASH_PREFIX, 'utf8'), authKey]))
    .digest('hex');

  // 6. Encrypt verifier at rest using AUTH_PROTOCOL_SECRET
  const encryptedVerifier = encryptVerifier(authProofHashHex);

  // 7. Insert Demo User
  const user = await prisma.user.create({
    data: {
      name: DEMO_NAME,
      email: DEMO_EMAIL,
      authSalt: saltBase64,
      authVerifier: encryptedVerifier,
      twoFactorEnabled: false,
    },
  });

  // 8. Create initialized empty vault
  await prisma.vault.create({
    data: {
      userId: user.id,
      version: 1,
      encryptedBlob: JSON.stringify({
        version: 1,
        algorithm: 'AES-256-GCM',
        initialized: true,
        empty: true,
        updatedAt: new Date().toISOString(),
      }),
    },
  });

  // 9. Add initial security audit log
  await prisma.securityEvent.create({
    data: {
      userId: user.id,
      eventType: 'USER_REGISTERED',
      metadata: JSON.stringify({ email: DEMO_EMAIL, seeded: true }),
    },
  });

  logger.info('Database seeded successfully!');
  logger.info('========================================================');
  logger.info('Demo Credentials (Development Only):');
  logger.info(`Email:           ${DEMO_EMAIL}`);
  logger.info(`Master Password: ${DEMO_MASTER_PASSWORD}`);
  logger.info('========================================================');
}

main()
  .catch((e) => {
    logger.error('Failed to seed database:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

