-- AlterTable
ALTER TABLE "users" ADD COLUMN     "ecdh_public_key" TEXT,
ADD COLUMN     "encrypted_ecdh_private_key" TEXT,
ADD COLUMN     "key_fingerprint" VARCHAR(64),
ADD COLUMN     "notification_prefs" TEXT;

-- CreateTable
CREATE TABLE "credential_shares" (
    "id" UUID NOT NULL,
    "sender_id" UUID NOT NULL,
    "recipient_id" UUID NOT NULL,
    "vault_item_id" VARCHAR(120) NOT NULL,
    "ephemeral_public_key" TEXT NOT NULL,
    "hkdf_salt" VARCHAR(128) NOT NULL,
    "iv" VARCHAR(64) NOT NULL,
    "ciphertext" TEXT NOT NULL,
    "share_nonce" VARCHAR(64) NOT NULL,
    "sender_summary_blob" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credential_shares_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emergency_grants" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "contact_id" UUID NOT NULL,
    "waiting_period_seconds" INTEGER NOT NULL,
    "status" VARCHAR(32) NOT NULL DEFAULT 'PENDING_ACCEPTANCE',
    "authorized_item_count" INTEGER NOT NULL DEFAULT 0,
    "ephemeral_public_key" TEXT,
    "hkdf_salt" VARCHAR(128),
    "iv" VARCHAR(64),
    "grant_nonce" VARCHAR(64),
    "encrypted_payload" TEXT,
    "requested_at" TIMESTAMP(3),
    "unlocks_at" TIMESTAMP(3),
    "granted_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "emergency_grants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vault_attachments" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "vault_item_id" VARCHAR(120) NOT NULL,
    "encrypted_metadata" TEXT NOT NULL,
    "ciphertext_blob" TEXT NOT NULL,
    "iv" VARCHAR(64) NOT NULL,
    "encrypted_size_bytes" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vault_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "credential_shares_sender_id_idx" ON "credential_shares"("sender_id");

-- CreateIndex
CREATE INDEX "credential_shares_recipient_id_idx" ON "credential_shares"("recipient_id");

-- CreateIndex
CREATE INDEX "credential_shares_expires_at_idx" ON "credential_shares"("expires_at");

-- CreateIndex
CREATE INDEX "emergency_grants_owner_id_idx" ON "emergency_grants"("owner_id");

-- CreateIndex
CREATE INDEX "emergency_grants_contact_id_idx" ON "emergency_grants"("contact_id");

-- CreateIndex
CREATE INDEX "emergency_grants_status_idx" ON "emergency_grants"("status");

-- CreateIndex
CREATE INDEX "vault_attachments_user_id_idx" ON "vault_attachments"("user_id");

-- CreateIndex
CREATE INDEX "vault_attachments_vault_item_id_idx" ON "vault_attachments"("vault_item_id");

-- AddForeignKey
ALTER TABLE "credential_shares" ADD CONSTRAINT "credential_shares_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credential_shares" ADD CONSTRAINT "credential_shares_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_grants" ADD CONSTRAINT "emergency_grants_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emergency_grants" ADD CONSTRAINT "emergency_grants_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vault_attachments" ADD CONSTRAINT "vault_attachments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

