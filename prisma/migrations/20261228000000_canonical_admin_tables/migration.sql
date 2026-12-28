-- Migration: Canonical Admin-owned tables (idempotent & non-destructive)
-- Customer API owns the shared PostgreSQL migration history.
-- Preserves all existing data, TEXT actor/legacy IDs, and BIGINT paise columns.
-- Deprecated unused objects (admin_media_blobs, admin_product_catalog_ext.mrp_paise)
-- are intentionally omitted from new initialization and never dropped from existing DBs.

CREATE TABLE IF NOT EXISTS "admin_users" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "last_login_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admin_users_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "admin_users_email_key" ON "admin_users"("email");

CREATE TABLE IF NOT EXISTS "admin_sessions" (
    "id" TEXT NOT NULL,
    "admin_user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_sessions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "admin_sessions_token_hash_key" ON "admin_sessions"("token_hash");
CREATE INDEX IF NOT EXISTS "admin_sessions_admin_user_id_revoked_at_idx" ON "admin_sessions"("admin_user_id", "revoked_at");

CREATE TABLE IF NOT EXISTS "admin_audit_logs" (
    "id" TEXT NOT NULL,
    "actor_admin_id" TEXT NOT NULL,
    "actor_name" TEXT NOT NULL,
    "actor_role" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "record_id" TEXT NOT NULL,
    "previous_value" JSONB,
    "updated_value" JSONB,
    "remarks" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "admin_audit_logs_module_record_id_created_at_idx" ON "admin_audit_logs"("module", "record_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "admin_audit_logs_created_at_idx" ON "admin_audit_logs"("created_at" DESC);

CREATE TABLE IF NOT EXISTS "admin_entity_meta" (
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admin_entity_meta_pkey" PRIMARY KEY ("entity_type","entity_id")
);

CREATE TABLE IF NOT EXISTS "admin_stock_adjustments" (
    "id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "product_name" TEXT NOT NULL,
    "adjustment_type" TEXT NOT NULL,
    "quantity_delta" INTEGER NOT NULL,
    "previous_stock" INTEGER NOT NULL,
    "new_stock" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "actor_admin_id" TEXT NOT NULL,
    "actor_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_stock_adjustments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "admin_stock_adjustments_product_id_created_at_idx" ON "admin_stock_adjustments"("product_id", "created_at" DESC);

CREATE TABLE IF NOT EXISTS "admin_notification_campaigns" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "target_audience" TEXT NOT NULL,
    "target_customer_ids" JSONB NOT NULL,
    "recipient_count" INTEGER NOT NULL,
    "sent_by_admin_id" TEXT NOT NULL,
    "sent_by_name" TEXT NOT NULL,
    "delivery_status" TEXT NOT NULL DEFAULT 'DISPATCHED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_notification_campaigns_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "admin_settings" (
    "singleton_key" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admin_settings_pkey" PRIMARY KEY ("singleton_key")
);

CREATE TABLE IF NOT EXISTS "admin_product_catalog_ext" (
    "product_id" UUID NOT NULL,
    "brand" TEXT NOT NULL DEFAULT '',
    "variant" TEXT NOT NULL DEFAULT '',
    "pack_size" TEXT NOT NULL DEFAULT '',
    "mrp_applicable" BOOLEAN NOT NULL DEFAULT false,
    "attributes" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admin_product_catalog_ext_pkey" PRIMARY KEY ("product_id")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'admin_product_catalog_ext_product_id_fkey'
  ) THEN
    ALTER TABLE "admin_product_catalog_ext"
      ADD CONSTRAINT "admin_product_catalog_ext_product_id_fkey"
      FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "admin_service_catalog_ext" (
    "service_id" UUID NOT NULL,
    "scope" TEXT NOT NULL DEFAULT '',
    "inclusions" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "exclusions" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "conditions" TEXT,
    "attributes" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admin_service_catalog_ext_pkey" PRIMARY KEY ("service_id")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'admin_service_catalog_ext_service_id_fkey'
  ) THEN
    ALTER TABLE "admin_service_catalog_ext"
      ADD CONSTRAINT "admin_service_catalog_ext_service_id_fkey"
      FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "admin_offering_audit_history" (
    "id" TEXT NOT NULL,
    "offering_type" TEXT NOT NULL,
    "offering_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "store_code" TEXT NOT NULL DEFAULT '',
    "item_id" TEXT NOT NULL,
    "item_name" TEXT NOT NULL DEFAULT '',
    "event_type" TEXT NOT NULL,
    "previous_price_paise" BIGINT,
    "new_price_paise" BIGINT,
    "previous_availability" TEXT,
    "new_availability" TEXT,
    "reason" TEXT,
    "actor_admin_id" TEXT NOT NULL,
    "actor_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_offering_audit_history_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "admin_offering_audit_history_store_id_created_at_idx" ON "admin_offering_audit_history"("store_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "admin_offering_audit_history_offering_id_created_at_idx" ON "admin_offering_audit_history"("offering_id", "created_at" DESC);

CREATE TABLE IF NOT EXISTS "admin_store_terms_versions" (
    "id" TEXT NOT NULL,
    "version_code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content_markdown" TEXT NOT NULL,
    "content_checksum" TEXT NOT NULL,
    "effective_date" DATE NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "created_by_admin_id" TEXT NOT NULL,
    "created_by_admin_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admin_store_terms_versions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "admin_store_terms_versions_version_code_key" ON "admin_store_terms_versions"("version_code");

CREATE TABLE IF NOT EXISTS "admin_store_terms_acceptances" (
    "id" TEXT NOT NULL,
    "store_id" UUID NOT NULL,
    "terms_version_id" TEXT NOT NULL,
    "terms_version_code_snapshot" TEXT NOT NULL,
    "terms_checksum_snapshot" TEXT NOT NULL,
    "authorized_person_name" TEXT NOT NULL,
    "authorized_person_role" TEXT,
    "accepted_manually" BOOLEAN NOT NULL DEFAULT true,
    "acceptance_method" TEXT NOT NULL DEFAULT 'MANUAL_ADMIN_ASSISTED',
    "accepted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recorded_by_admin_id" TEXT NOT NULL,
    "recorded_by_admin_name" TEXT NOT NULL,
    "remarks" TEXT,

    CONSTRAINT "admin_store_terms_acceptances_pkey" PRIMARY KEY ("id")
);

-- Safely align existing TEXT store_id column to UUID when all rows are valid UUIDs
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'admin_store_terms_acceptances'
      AND column_name = 'store_id'
      AND data_type = 'text'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM "admin_store_terms_acceptances"
      WHERE "store_id"::text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    ) THEN
      ALTER TABLE "admin_store_terms_acceptances"
        ALTER COLUMN "store_id" TYPE UUID USING "store_id"::uuid;
    END IF;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'admin_store_terms_acceptances_terms_version_id_fkey'
  ) THEN
    ALTER TABLE "admin_store_terms_acceptances"
      ADD CONSTRAINT "admin_store_terms_acceptances_terms_version_id_fkey"
      FOREIGN KEY ("terms_version_id") REFERENCES "admin_store_terms_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'admin_store_terms_acceptances'
      AND column_name = 'store_id'
      AND udt_name = 'uuid'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'admin_store_terms_acceptances_store_id_fkey'
  ) THEN
    ALTER TABLE "admin_store_terms_acceptances"
      ADD CONSTRAINT "admin_store_terms_acceptances_store_id_fkey"
      FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "admin_store_terms_acceptances_store_id_idx" ON "admin_store_terms_acceptances"("store_id");
CREATE INDEX IF NOT EXISTS "admin_store_terms_acceptances_terms_version_id_idx" ON "admin_store_terms_acceptances"("terms_version_id");

CREATE TABLE IF NOT EXISTS "admin_purchase_item_sources" (
    "id" TEXT NOT NULL,
    "purchase_id" TEXT NOT NULL,
    "purchase_reference" TEXT NOT NULL,
    "purchase_item_ref" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "product_name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_label" TEXT NOT NULL DEFAULT 'unit',
    "sourcing_status" TEXT NOT NULL DEFAULT 'UNASSIGNED',
    "original_store_id" TEXT,
    "original_store_code" TEXT,
    "original_store_name" TEXT,
    "original_offering_id" TEXT,
    "current_store_id" TEXT,
    "current_store_code" TEXT,
    "current_store_name" TEXT,
    "current_offering_id" TEXT,
    "accepted_unit_price_paise" BIGINT NOT NULL,
    "accepted_line_total_paise" BIGINT NOT NULL,
    "current_unit_price_paise" BIGINT NOT NULL,
    "current_line_total_paise" BIGINT NOT NULL,
    "pending_approval_id" TEXT,
    "last_pricing_context_status" TEXT NOT NULL DEFAULT 'UNKNOWN_DEFERRED',
    "is_connected_store_context" BOOLEAN NOT NULL DEFAULT false,
    "unavailability_reason" TEXT,
    "last_switched_at" TIMESTAMPTZ(3),
    "last_switched_by_admin_id" TEXT,
    "last_switched_by_admin_name" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admin_purchase_item_sources_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "admin_purchase_item_sources_purchase_id_purchase_item_ref_key"
  ON "admin_purchase_item_sources"("purchase_id", "purchase_item_ref");

CREATE TABLE IF NOT EXISTS "admin_purchase_payment_reconciliation" (
    "purchase_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NOT_REQUIRED',
    "original_total_paise" BIGINT NOT NULL,
    "revised_accepted_total_paise" BIGINT NOT NULL,
    "collected_amount_paise" BIGINT NOT NULL,
    "overpayment_delta_paise" BIGINT NOT NULL DEFAULT 0,
    "settled_overpayment_paise" BIGINT NOT NULL DEFAULT 0,
    "reconciled_overpayment_paise" BIGINT NOT NULL DEFAULT 0,
    "remaining_unreconciled_paise" BIGINT NOT NULL DEFAULT 0,
    "effective_net_collected_paise" BIGINT NOT NULL DEFAULT 0,
    "additional_amount_due_paise" BIGINT NOT NULL DEFAULT 0,
    "reconciled_via" TEXT,
    "reconciliation_reference" TEXT,
    "reconciliation_notes" TEXT,
    "flagged_at" TIMESTAMPTZ(3),
    "flagged_by_admin_id" TEXT,
    "flagged_by_admin_name" TEXT,
    "reconciled_at" TIMESTAMPTZ(3),
    "reconciled_by_admin_id" TEXT,
    "reconciled_by_admin_name" TEXT,
    "history" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admin_purchase_payment_reconciliation_pkey" PRIMARY KEY ("purchase_id")
);
