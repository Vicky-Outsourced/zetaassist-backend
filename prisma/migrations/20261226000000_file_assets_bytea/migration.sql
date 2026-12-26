-- Migration: Store uploaded image binaries directly in PostgreSQL BYTEA on file_assets
-- Additive and idempotent: preserves all existing rows, relationships, and rollback safety.

ALTER TABLE "file_assets"
  ADD COLUMN IF NOT EXISTS "data" BYTEA,
  ADD COLUMN IF NOT EXISTS "checksum_sha256" TEXT,
  ADD COLUMN IF NOT EXISTS "created_by_admin_id" TEXT,
  ADD COLUMN IF NOT EXISTS "migration_status" TEXT,
  ADD COLUMN IF NOT EXISTS "migration_note" TEXT;

-- Ensure created_by_admin_id accepts non-UUID admin_users.id values (e.g. "adm_super")
ALTER TABLE "file_assets"
  ALTER COLUMN "created_by_admin_id" TYPE TEXT USING "created_by_admin_id"::text;

CREATE INDEX IF NOT EXISTS "file_assets_checksum_sha256_idx"
  ON "file_assets" ("checksum_sha256");

CREATE INDEX IF NOT EXISTS "file_assets_migration_status_idx"
  ON "file_assets" ("migration_status");
