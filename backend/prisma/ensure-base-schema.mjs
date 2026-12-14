import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const BASE_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
    "id" VARCHAR(36) NOT NULL,
    "checksum" VARCHAR(64) NOT NULL,
    "finished_at" TIMESTAMPTZ,
    "migration_name" VARCHAR(255) NOT NULL,
    "logs" TEXT,
    "rolled_back_at" TIMESTAMPTZ,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    "applied_steps_count" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "_prisma_migrations_pkey" PRIMARY KEY ("id")
  );`,

  `CREATE TABLE IF NOT EXISTS "users" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "auth_verifier" TEXT NOT NULL,
    "auth_salt" VARCHAR(255) NOT NULL,
    "two_factor_enabled" BOOLEAN NOT NULL DEFAULT false,
    "encrypted_totp_secret" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "users_email_key" ON "users"("email");`,
  `CREATE INDEX IF NOT EXISTS "users_email_idx" ON "users"("email");`,

  `CREATE TABLE IF NOT EXISTS "vaults" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "encrypted_blob" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "vaults_pkey" PRIMARY KEY ("id")
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "vaults_user_id_key" ON "vaults"("user_id");`,
  `CREATE INDEX IF NOT EXISTS "vaults_user_id_idx" ON "vaults"("user_id");`,

  `CREATE TABLE IF NOT EXISTS "sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" VARCHAR(255) NOT NULL,
    "user_agent" VARCHAR(500),
    "ip_address" VARCHAR(100),
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "sessions_token_hash_key" ON "sessions"("token_hash");`,
  `CREATE INDEX IF NOT EXISTS "sessions_user_id_idx" ON "sessions"("user_id");`,
  `CREATE INDEX IF NOT EXISTS "sessions_token_hash_idx" ON "sessions"("token_hash");`,

  `CREATE TABLE IF NOT EXISTS "security_events" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "event_type" VARCHAR(100) NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "metadata" TEXT,
    CONSTRAINT "security_events_pkey" PRIMARY KEY ("id")
  );`,
  `CREATE INDEX IF NOT EXISTS "security_events_user_id_idx" ON "security_events"("user_id");`,
  `CREATE INDEX IF NOT EXISTS "security_events_event_type_idx" ON "security_events"("event_type");`,
  `CREATE INDEX IF NOT EXISTS "security_events_timestamp_idx" ON "security_events"("timestamp");`,

  `CREATE TABLE IF NOT EXISTS "recovery_codes" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "code_hash" VARCHAR(255) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "recovery_codes_pkey" PRIMARY KEY ("id")
  );`,
  `CREATE INDEX IF NOT EXISTS "recovery_codes_user_id_idx" ON "recovery_codes"("user_id");`,

  `CREATE TABLE IF NOT EXISTS "auth_challenges" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "challenge" VARCHAR(255) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "auth_challenges_pkey" PRIMARY KEY ("id")
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "auth_challenges_challenge_key" ON "auth_challenges"("challenge");`,
  `CREATE INDEX IF NOT EXISTS "auth_challenges_user_id_idx" ON "auth_challenges"("user_id");`,
  `CREATE INDEX IF NOT EXISTS "auth_challenges_challenge_idx" ON "auth_challenges"("challenge");`,

  `DO $$ BEGIN
    ALTER TABLE "vaults" ADD CONSTRAINT "vaults_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `DO $$ BEGIN
    ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `DO $$ BEGIN
    ALTER TABLE "security_events" ADD CONSTRAINT "security_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `DO $$ BEGIN
    ALTER TABLE "recovery_codes" ADD CONSTRAINT "recovery_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `DO $$ BEGIN
    ALTER TABLE "auth_challenges" ADD CONSTRAINT "auth_challenges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
];

async function ensureBaseSchema() {
  const prisma = new PrismaClient();
  try {
    const rows = await prisma.$queryRawUnsafe(`
      SELECT
        to_regclass('public.users')::text AS users_tbl,
        to_regclass('public._prisma_migrations')::text AS mig_tbl
    `);
    const status = rows[0];

    if (status?.users_tbl || status?.mig_tbl) {
      console.log('Base PostgreSQL schema already present; proceeding directly to prisma migrate deploy.');
      return;
    }

    console.log('Fresh PostgreSQL database detected; initializing pre-migration base tables...');
    for (const stmt of BASE_STATEMENTS) {
      await prisma.$executeRawUnsafe(stmt);
    }
    console.log('Base tables initialized cleanly for prisma migrate deploy.');
  } finally {
    await prisma.$disconnect();
  }
}

ensureBaseSchema().catch((err) => {
  console.error('Failed to ensure base PostgreSQL schema:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});

