-- Phase 7: Advanced Security Features
-- Adds TOTP replay protection step tracking and session last activity timestamp

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "last_totp_step" INTEGER;
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "last_active_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

