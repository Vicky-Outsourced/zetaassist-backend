-- CreateEnum
CREATE TYPE "StoreStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'TEMPORARILY_CLOSED', 'DRAFT');

-- CreateEnum
CREATE TYPE "StoreMembershipStatus" AS ENUM ('ACTIVE', 'REMOVAL_PENDING', 'REMOVED');

-- CreateEnum
CREATE TYPE "StoreRemovalRequestStatus" AS ENUM ('PENDING', 'COMPLETED', 'DECLINED_BLOCKED');

-- CreateEnum
CREATE TYPE "StoreLeaveScheduleAction" AS ENUM ('CONTINUE', 'REQUEST_CANCELLATION');

-- CreateEnum
CREATE TYPE "StorePriceApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "StorePriceApprovalScope" AS ENUM ('PURCHASE', 'BOOKING', 'RECURRING_DELIVERY');

-- CreateEnum
CREATE TYPE "StoreSourceChangeType" AS ENUM ('SAME_OR_LOWER_AUTO', 'HIGHER_APPROVED');

-- AlterEnum
ALTER TYPE "NotificationRelatedType" ADD VALUE 'PRICE_APPROVAL';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'STORE_PRICE_APPROVAL_REQUIRED';
ALTER TYPE "NotificationType" ADD VALUE 'STORE_PRICE_APPROVAL_RESOLVED';
ALTER TYPE "NotificationType" ADD VALUE 'STORE_SOURCE_CHANGED';
ALTER TYPE "NotificationType" ADD VALUE 'STORE_MEMBERSHIP_REMOVAL_COMPLETED';
ALTER TYPE "NotificationType" ADD VALUE 'STORE_MEMBERSHIP_REMOVAL_BLOCKED';

-- DropForeignKey
ALTER TABLE "admin_product_catalog_ext" DROP CONSTRAINT "admin_product_catalog_ext_product_id_fkey";

-- DropForeignKey
ALTER TABLE "admin_service_catalog_ext" DROP CONSTRAINT "admin_service_catalog_ext_service_id_fkey";

-- DropForeignKey
ALTER TABLE "admin_store_product_offerings" DROP CONSTRAINT "admin_store_product_offerings_product_id_fkey";

-- DropForeignKey
ALTER TABLE "admin_store_product_offerings" DROP CONSTRAINT "admin_store_product_offerings_store_id_fkey";

-- DropForeignKey
ALTER TABLE "admin_store_service_offerings" DROP CONSTRAINT "admin_store_service_offerings_service_id_fkey";

-- DropForeignKey
ALTER TABLE "admin_store_service_offerings" DROP CONSTRAINT "admin_store_service_offerings_store_id_fkey";

-- DropForeignKey
ALTER TABLE "admin_store_terms_acceptances" DROP CONSTRAINT "admin_store_terms_acceptances_store_id_fkey";

-- DropForeignKey
ALTER TABLE "admin_store_terms_acceptances" DROP CONSTRAINT "admin_store_terms_acceptances_terms_version_id_fkey";

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "store_branch_snapshot" TEXT,
ADD COLUMN     "store_id" UUID,
ADD COLUMN     "store_name_snapshot" TEXT,
ADD COLUMN     "store_service_offering_id" UUID;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "mrp" DECIMAL(10,2);

-- AlterTable
ALTER TABLE "purchases" ADD COLUMN     "store_branch_snapshot" TEXT,
ADD COLUMN     "store_id" UUID,
ADD COLUMN     "store_name_snapshot" TEXT,
ADD COLUMN     "store_product_offering_id" UUID;

-- AlterTable
ALTER TABLE "recurring_orders" ADD COLUMN     "preferred_store_id" UUID,
ADD COLUMN     "preferred_store_name_snapshot" TEXT,
ADD COLUMN     "preferred_store_product_offering_id" UUID;

-- DropTable
DROP TABLE "admin_audit_logs";

-- DropTable
DROP TABLE "admin_entity_meta";

-- DropTable
DROP TABLE "admin_media_blobs";

-- DropTable
DROP TABLE "admin_notification_campaigns";

-- DropTable
DROP TABLE "admin_offering_audit_history";

-- DropTable
DROP TABLE "admin_order_price_approvals";

-- DropTable
DROP TABLE "admin_order_sourcing_history";

-- DropTable
DROP TABLE "admin_product_catalog_ext";

-- DropTable
DROP TABLE "admin_purchase_item_sources";

-- DropTable
DROP TABLE "admin_purchase_payment_reconciliation";

-- DropTable
DROP TABLE "admin_service_catalog_ext";

-- DropTable
DROP TABLE "admin_sessions";

-- DropTable
DROP TABLE "admin_settings";

-- DropTable
DROP TABLE "admin_stock_adjustments";

-- DropTable
DROP TABLE "admin_store_product_offerings";

-- DropTable
DROP TABLE "admin_store_service_offerings";

-- DropTable
DROP TABLE "admin_store_terms_acceptances";

-- DropTable
DROP TABLE "admin_store_terms_versions";

-- DropTable
DROP TABLE "admin_stores";

-- DropTable
DROP TABLE "admin_users";

-- CreateTable
CREATE TABLE "stores" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "branch_area" TEXT NOT NULL,
    "qr_identifier" TEXT NOT NULL,
    "status" "StoreStatus" NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_store_memberships" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "status" "StoreMembershipStatus" NOT NULL DEFAULT 'ACTIVE',
    "joined_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customer_store_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_membership_removal_requests" (
    "id" UUID NOT NULL,
    "membership_id" UUID NOT NULL,
    "status" "StoreRemovalRequestStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(3),

    CONSTRAINT "store_membership_removal_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_membership_leave_schedule_choices" (
    "id" UUID NOT NULL,
    "removal_request_id" UUID NOT NULL,
    "recurring_order_id" UUID NOT NULL,
    "cancellation_request_id" UUID,
    "action" "StoreLeaveScheduleAction" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_membership_leave_schedule_choices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recurring_order_store_pricing_exclusions" (
    "id" UUID NOT NULL,
    "recurring_order_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recurring_order_store_pricing_exclusions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_product_offerings" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "base_price" DECIMAL(10,2) NOT NULL,
    "is_available" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "store_product_offerings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_service_offerings" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "store_price" DECIMAL(10,2) NOT NULL,
    "is_available" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "store_service_offerings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_price_approvals" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "scope" "StorePriceApprovalScope" NOT NULL,
    "purchase_id" UUID,
    "booking_id" UUID,
    "original_store_id" UUID,
    "original_store_name_snapshot" TEXT,
    "proposed_store_id" UUID NOT NULL,
    "proposed_store_name_snapshot" TEXT NOT NULL,
    "proposed_store_product_offering_id" UUID,
    "proposed_store_service_offering_id" UUID,
    "original_price" DECIMAL(10,2) NOT NULL,
    "proposed_price" DECIMAL(10,2) NOT NULL,
    "price_difference" DECIMAL(10,2) NOT NULL,
    "quantity" DECIMAL(10,3),
    "reason" TEXT NOT NULL,
    "status" "StorePriceApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "customer_note" TEXT,
    "decided_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "store_price_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "store_source_changes" (
    "id" UUID NOT NULL,
    "purchase_id" UUID,
    "booking_id" UUID,
    "change_type" "StoreSourceChangeType" NOT NULL,
    "previous_store_id" UUID,
    "previous_store_name_snapshot" TEXT,
    "new_store_id" UUID NOT NULL,
    "new_store_name_snapshot" TEXT NOT NULL,
    "previous_store_product_offering_id" UUID,
    "new_store_product_offering_id" UUID,
    "previous_store_service_offering_id" UUID,
    "new_store_service_offering_id" UUID,
    "previous_price" DECIMAL(10,2) NOT NULL,
    "new_price" DECIMAL(10,2) NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_source_changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "internal_audit_logs" (
    "id" UUID NOT NULL,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "metadata" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "internal_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "stores_code_key" ON "stores"("code");

-- CreateIndex
CREATE UNIQUE INDEX "stores_qr_identifier_key" ON "stores"("qr_identifier");

-- CreateIndex
CREATE INDEX "stores_status_idx" ON "stores"("status");

-- CreateIndex
CREATE INDEX "customer_store_memberships_customer_id_status_idx" ON "customer_store_memberships"("customer_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "customer_store_memberships_customer_id_store_id_key" ON "customer_store_memberships"("customer_id", "store_id");

-- CreateIndex
CREATE INDEX "store_membership_removal_requests_membership_id_status_idx" ON "store_membership_removal_requests"("membership_id", "status");

-- CreateIndex
CREATE INDEX "store_membership_leave_schedule_choices_cancellation_reques_idx" ON "store_membership_leave_schedule_choices"("cancellation_request_id");

-- CreateIndex
CREATE UNIQUE INDEX "store_membership_leave_schedule_choices_removal_request_id__key" ON "store_membership_leave_schedule_choices"("removal_request_id", "recurring_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "recurring_order_store_pricing_exclusions_recurring_order_id_key" ON "recurring_order_store_pricing_exclusions"("recurring_order_id", "store_id");

-- CreateIndex
CREATE INDEX "store_product_offerings_product_id_is_active_is_available_idx" ON "store_product_offerings"("product_id", "is_active", "is_available");

-- CreateIndex
CREATE UNIQUE INDEX "store_product_offerings_store_id_product_id_key" ON "store_product_offerings"("store_id", "product_id");

-- CreateIndex
CREATE INDEX "store_service_offerings_service_id_is_active_is_available_idx" ON "store_service_offerings"("service_id", "is_active", "is_available");

-- CreateIndex
CREATE UNIQUE INDEX "store_service_offerings_store_id_service_id_key" ON "store_service_offerings"("store_id", "service_id");

-- CreateIndex
CREATE INDEX "store_price_approvals_customer_id_status_created_at_idx" ON "store_price_approvals"("customer_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "store_price_approvals_purchase_id_status_idx" ON "store_price_approvals"("purchase_id", "status");

-- CreateIndex
CREATE INDEX "store_price_approvals_booking_id_status_idx" ON "store_price_approvals"("booking_id", "status");

-- CreateIndex
CREATE INDEX "store_source_changes_purchase_id_created_at_idx" ON "store_source_changes"("purchase_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "store_source_changes_booking_id_created_at_idx" ON "store_source_changes"("booking_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "internal_audit_logs_target_type_target_id_created_at_idx" ON "internal_audit_logs"("target_type", "target_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "internal_audit_logs_created_at_idx" ON "internal_audit_logs"("created_at" DESC);

-- CreateIndex
CREATE INDEX "bookings_store_id_status_idx" ON "bookings"("store_id", "status");

-- CreateIndex
CREATE INDEX "purchases_store_id_status_idx" ON "purchases"("store_id", "status");

-- CreateIndex
CREATE INDEX "recurring_orders_preferred_store_id_status_idx" ON "recurring_orders"("preferred_store_id", "status");

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_store_service_offering_id_fkey" FOREIGN KEY ("store_service_offering_id") REFERENCES "store_service_offerings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_orders" ADD CONSTRAINT "recurring_orders_preferred_store_id_fkey" FOREIGN KEY ("preferred_store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_orders" ADD CONSTRAINT "recurring_orders_preferred_store_product_offering_id_fkey" FOREIGN KEY ("preferred_store_product_offering_id") REFERENCES "store_product_offerings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_store_product_offering_id_fkey" FOREIGN KEY ("store_product_offering_id") REFERENCES "store_product_offerings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_store_memberships" ADD CONSTRAINT "customer_store_memberships_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_store_memberships" ADD CONSTRAINT "customer_store_memberships_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_membership_removal_requests" ADD CONSTRAINT "store_membership_removal_requests_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "customer_store_memberships"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_membership_leave_schedule_choices" ADD CONSTRAINT "store_membership_leave_schedule_choices_removal_request_id_fkey" FOREIGN KEY ("removal_request_id") REFERENCES "store_membership_removal_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_membership_leave_schedule_choices" ADD CONSTRAINT "store_membership_leave_schedule_choices_recurring_order_id_fkey" FOREIGN KEY ("recurring_order_id") REFERENCES "recurring_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_membership_leave_schedule_choices" ADD CONSTRAINT "store_membership_leave_schedule_choices_cancellation_reque_fkey" FOREIGN KEY ("cancellation_request_id") REFERENCES "recurring_order_cancellation_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_order_store_pricing_exclusions" ADD CONSTRAINT "recurring_order_store_pricing_exclusions_recurring_order_i_fkey" FOREIGN KEY ("recurring_order_id") REFERENCES "recurring_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_order_store_pricing_exclusions" ADD CONSTRAINT "recurring_order_store_pricing_exclusions_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_product_offerings" ADD CONSTRAINT "store_product_offerings_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_product_offerings" ADD CONSTRAINT "store_product_offerings_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_service_offerings" ADD CONSTRAINT "store_service_offerings_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_service_offerings" ADD CONSTRAINT "store_service_offerings_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_price_approvals" ADD CONSTRAINT "store_price_approvals_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_price_approvals" ADD CONSTRAINT "store_price_approvals_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_price_approvals" ADD CONSTRAINT "store_price_approvals_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_price_approvals" ADD CONSTRAINT "store_price_approvals_original_store_id_fkey" FOREIGN KEY ("original_store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_price_approvals" ADD CONSTRAINT "store_price_approvals_proposed_store_id_fkey" FOREIGN KEY ("proposed_store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_price_approvals" ADD CONSTRAINT "store_price_approvals_proposed_store_product_offering_id_fkey" FOREIGN KEY ("proposed_store_product_offering_id") REFERENCES "store_product_offerings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_price_approvals" ADD CONSTRAINT "store_price_approvals_proposed_store_service_offering_id_fkey" FOREIGN KEY ("proposed_store_service_offering_id") REFERENCES "store_service_offerings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_source_changes" ADD CONSTRAINT "store_source_changes_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_source_changes" ADD CONSTRAINT "store_source_changes_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_source_changes" ADD CONSTRAINT "store_source_changes_previous_store_id_fkey" FOREIGN KEY ("previous_store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_source_changes" ADD CONSTRAINT "store_source_changes_new_store_id_fkey" FOREIGN KEY ("new_store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_source_changes" ADD CONSTRAINT "store_source_changes_previous_store_product_offering_id_fkey" FOREIGN KEY ("previous_store_product_offering_id") REFERENCES "store_product_offerings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_source_changes" ADD CONSTRAINT "store_source_changes_new_store_product_offering_id_fkey" FOREIGN KEY ("new_store_product_offering_id") REFERENCES "store_product_offerings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_source_changes" ADD CONSTRAINT "store_source_changes_previous_store_service_offering_id_fkey" FOREIGN KEY ("previous_store_service_offering_id") REFERENCES "store_service_offerings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_source_changes" ADD CONSTRAINT "store_source_changes_new_store_service_offering_id_fkey" FOREIGN KEY ("new_store_service_offering_id") REFERENCES "store_service_offerings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ============================================================================
-- Custom Partial Unique Indexes & CHECK Constraints (Store Ecosystem)
-- ============================================================================

-- At most one PENDING removal request per membership
CREATE UNIQUE INDEX "store_membership_removal_requests_one_pending_per_membership"
ON "store_membership_removal_requests" ("membership_id")
WHERE "status" = 'PENDING';

-- At most one PENDING price approval per purchase or booking
CREATE UNIQUE INDEX "store_price_approvals_one_pending_per_purchase"
ON "store_price_approvals" ("purchase_id")
WHERE "status" = 'PENDING' AND "purchase_id" IS NOT NULL;

CREATE UNIQUE INDEX "store_price_approvals_one_pending_per_booking"
ON "store_price_approvals" ("booking_id")
WHERE "status" = 'PENDING' AND "booking_id" IS NOT NULL;

-- Scope <-> Target <-> Offering exclusivity on store_price_approvals
ALTER TABLE "store_price_approvals"
ADD CONSTRAINT "store_price_approvals_scope_target_check"
CHECK (
  (
    "scope" IN ('PURCHASE', 'RECURRING_DELIVERY')
    AND "purchase_id" IS NOT NULL
    AND "booking_id" IS NULL
    AND "proposed_store_product_offering_id" IS NOT NULL
    AND "proposed_store_service_offering_id" IS NULL
  )
  OR
  (
    "scope" = 'BOOKING'
    AND "booking_id" IS NOT NULL
    AND "purchase_id" IS NULL
    AND "proposed_store_service_offering_id" IS NOT NULL
    AND "proposed_store_product_offering_id" IS NULL
  )
);

-- Target & offering exclusivity on store_source_changes
ALTER TABLE "store_source_changes"
ADD CONSTRAINT "store_source_changes_target_offering_check"
CHECK (
  (
    "purchase_id" IS NOT NULL
    AND "booking_id" IS NULL
    AND "previous_store_service_offering_id" IS NULL
    AND "new_store_service_offering_id" IS NULL
  )
  OR
  (
    "booking_id" IS NOT NULL
    AND "purchase_id" IS NULL
    AND "previous_store_product_offering_id" IS NULL
    AND "new_store_product_offering_id" IS NULL
  )
);