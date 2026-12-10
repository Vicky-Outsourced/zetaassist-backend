-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "AddressLabel" AS ENUM ('HOME', 'WORK', 'OTHER');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('PENDING_CONFIRMATION', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'DECLINED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PurchaseStatus" AS ENUM ('SUBMITTED', 'PENDING_CONFIRMATION', 'CONFIRMED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'DECLINED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RecurringOrderStatus" AS ENUM ('ACTIVE', 'PAUSED', 'CANCELLED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "CancellationRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED');

-- CreateEnum
CREATE TYPE "CustomRequestStatus" AS ENUM ('PENDING_CONFIRMATION', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'DECLINED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "QuantityModel" AS ENUM ('FIXED', 'UNIT', 'WEIGHT_VOLUME');

-- CreateEnum
CREATE TYPE "RecurrenceFrequency" AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "DayOfWeek" AS ENUM ('MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY');

-- CreateEnum
CREATE TYPE "DeliverySlot" AS ENUM ('06:00', '07:00', '08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00');

-- CreateEnum
CREATE TYPE "FileVisibility" AS ENUM ('PUBLIC', 'PRIVATE');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('BOOKING_SUBMITTED', 'BOOKING_CONFIRMED', 'BOOKING_DECLINED', 'BOOKING_IN_PROGRESS', 'BOOKING_COMPLETED', 'BOOKING_CANCELLATION_APPROVED', 'BOOKING_CANCELLATION_DECLINED', 'PURCHASE_SUBMITTED', 'PURCHASE_CONFIRMED', 'PURCHASE_DECLINED', 'PURCHASE_OUT_FOR_DELIVERY', 'PURCHASE_DELIVERED', 'PURCHASE_CANCELLED', 'RECURRING_SCHEDULE_CREATED', 'RECURRING_UPCOMING_DELIVERY', 'RECURRING_DELIVERY_STATUS_CHANGED', 'RECURRING_SCHEDULE_PAUSED', 'RECURRING_SCHEDULE_RESUMED', 'RECURRING_SCHEDULE_CANCELLED', 'CUSTOM_REQUEST_SUBMITTED', 'CUSTOM_REQUEST_CONFIRMED', 'CUSTOM_REQUEST_IN_PROGRESS', 'CUSTOM_REQUEST_COMPLETED', 'CUSTOM_REQUEST_DECLINED', 'CUSTOM_REQUEST_CANCELLED', 'CUSTOM_REQUEST_CANCELLATION_APPROVED', 'CUSTOM_REQUEST_CANCELLATION_DECLINED', 'PROMOTIONAL_OFFER', 'GENERAL_ANNOUNCEMENT');

-- CreateEnum
CREATE TYPE "NotificationRelatedType" AS ENUM ('BOOKING', 'PURCHASE', 'RECURRING_ORDER', 'CUSTOM_REQUEST', 'OFFER', 'GENERAL');

-- CreateEnum
CREATE TYPE "FaqCategory" AS ENUM ('SERVICE_BOOKINGS', 'PRODUCT_PURCHASES', 'DELIVERY', 'RECURRING_ORDERS', 'ACCOUNT_PROFILE', 'GENERAL_QUESTIONS');

-- CreateTable
CREATE TABLE "file_assets" (
    "id" UUID NOT NULL,
    "storage_key" TEXT NOT NULL,
    "original_filename" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "visibility" "FileVisibility" NOT NULL DEFAULT 'PUBLIC',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "file_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "mobile" TEXT,
    "google_subject_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_sessions" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "refresh_token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "customer_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_addresses" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "label" "AddressLabel" NOT NULL,
    "recipient_name" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "full_address" TEXT NOT NULL,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customer_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_categories" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "icon" TEXT,
    "image_asset_id" UUID,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "service_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "services" (
    "id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "service_charge" DECIMAL(10,2) NOT NULL,
    "estimated_duration" TEXT,
    "inclusions" TEXT[],
    "requirements" TEXT,
    "is_featured" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_images" (
    "service_id" UUID NOT NULL,
    "file_asset_id" UUID NOT NULL,
    "display_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "service_images_pkey" PRIMARY KEY ("service_id","file_asset_id")
);

-- CreateTable
CREATE TABLE "bookings" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "customer_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "address_id" UUID,
    "service_name_snapshot" TEXT NOT NULL,
    "service_charge_snapshot" DECIMAL(10,2) NOT NULL,
    "preferred_date" DATE NOT NULL,
    "preferred_time" TEXT,
    "address_snapshot" JSONB NOT NULL,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'PENDING_CONFIRMATION',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_cancellation_requests" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "reason" TEXT,
    "status" "CancellationRequestStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMPTZ(3),

    CONSTRAINT "booking_cancellation_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_categories" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "image_asset_id" UUID,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "product_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "unit" TEXT NOT NULL,
    "quantity_model" "QuantityModel" NOT NULL,
    "quantity_increment" DECIMAL(10,3) NOT NULL,
    "minimum_quantity" DECIMAL(10,3) NOT NULL,
    "maximum_quantity" DECIMAL(10,3),
    "is_perishable" BOOLEAN NOT NULL DEFAULT false,
    "recurring_enabled" BOOLEAN NOT NULL DEFAULT false,
    "recurrence_options" "RecurrenceFrequency"[],
    "is_available" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_images" (
    "product_id" UUID NOT NULL,
    "file_asset_id" UUID NOT NULL,
    "display_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "product_images_pkey" PRIMARY KEY ("product_id","file_asset_id")
);

-- CreateTable
CREATE TABLE "recurring_orders" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "customer_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "address_id" UUID,
    "unit_snapshot" TEXT NOT NULL,
    "quantity" DECIMAL(10,3) NOT NULL,
    "frequency" "RecurrenceFrequency" NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "delivery_days" "DayOfWeek"[],
    "delivery_dates" INTEGER[],
    "delivery_slot" "DeliverySlot",
    "address_snapshot" JSONB NOT NULL,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "status" "RecurringOrderStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "recurring_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recurring_order_cancellation_requests" (
    "id" UUID NOT NULL,
    "recurring_order_id" UUID NOT NULL,
    "reason" TEXT,
    "status" "CancellationRequestStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMPTZ(3),

    CONSTRAINT "recurring_order_cancellation_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchases" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "customer_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "address_id" UUID,
    "recurring_order_id" UUID,
    "product_name_snapshot" TEXT NOT NULL,
    "unit_snapshot" TEXT NOT NULL,
    "quantity" DECIMAL(10,3) NOT NULL,
    "unit_price_snapshot" DECIMAL(10,2) NOT NULL,
    "total_price_snapshot" DECIMAL(10,2) NOT NULL,
    "address_snapshot" JSONB NOT NULL,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "delivery_date" DATE NOT NULL,
    "delivery_slot" "DeliverySlot",
    "status" "PurchaseStatus" NOT NULL DEFAULT 'PENDING_CONFIRMATION',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_cancellation_requests" (
    "id" UUID NOT NULL,
    "purchase_id" UUID NOT NULL,
    "reason" TEXT,
    "status" "CancellationRequestStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMPTZ(3),

    CONSTRAINT "purchase_cancellation_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offers" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "image_asset_id" UUID,
    "start_date" TIMESTAMPTZ(3) NOT NULL,
    "end_date" TIMESTAMPTZ(3) NOT NULL,
    "terms" TEXT,
    "eligibility" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_published" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offer_services" (
    "offer_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,

    CONSTRAINT "offer_services_pkey" PRIMARY KEY ("offer_id","service_id")
);

-- CreateTable
CREATE TABLE "offer_products" (
    "offer_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,

    CONSTRAINT "offer_products_pkey" PRIMARY KEY ("offer_id","product_id")
);

-- CreateTable
CREATE TABLE "offer_service_categories" (
    "offer_id" UUID NOT NULL,
    "service_category_id" UUID NOT NULL,

    CONSTRAINT "offer_service_categories_pkey" PRIMARY KEY ("offer_id","service_category_id")
);

-- CreateTable
CREATE TABLE "offer_product_categories" (
    "offer_id" UUID NOT NULL,
    "product_category_id" UUID NOT NULL,

    CONSTRAINT "offer_product_categories_pkey" PRIMARY KEY ("offer_id","product_category_id")
);

-- CreateTable
CREATE TABLE "promotional_banners" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "image_asset_id" UUID NOT NULL,
    "cta_label" TEXT,
    "service_id" UUID,
    "product_id" UUID,
    "service_category_id" UUID,
    "product_category_id" UUID,
    "offer_id" UUID,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "promotional_banners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "related_record_type" "NotificationRelatedType",
    "related_record_id" UUID,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_settings" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "booking_updates" BOOLEAN NOT NULL DEFAULT true,
    "purchase_updates" BOOLEAN NOT NULL DEFAULT true,
    "recurring_order_updates" BOOLEAN NOT NULL DEFAULT true,
    "custom_request_updates" BOOLEAN NOT NULL DEFAULT true,
    "promotional_notifications" BOOLEAN NOT NULL DEFAULT true,
    "general_announcements" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "notification_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "faqs" (
    "id" UUID NOT NULL,
    "category" "FaqCategory" NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "faqs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_configurations" (
    "id" UUID NOT NULL,
    "singleton_key" TEXT NOT NULL DEFAULT 'GLOBAL',
    "phone_number" TEXT NOT NULL,
    "whatsapp_number" TEXT NOT NULL,
    "support_hours" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "support_configurations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "custom_requests" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "customer_id" UUID NOT NULL,
    "address_id" UUID,
    "description" TEXT NOT NULL,
    "preferred_date" DATE NOT NULL,
    "preferred_time" TEXT,
    "address_snapshot" JSONB NOT NULL,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "status" "CustomRequestStatus" NOT NULL DEFAULT 'PENDING_CONFIRMATION',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "custom_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "custom_request_cancellation_requests" (
    "id" UUID NOT NULL,
    "custom_request_id" UUID NOT NULL,
    "reason" TEXT,
    "status" "CancellationRequestStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMPTZ(3),

    CONSTRAINT "custom_request_cancellation_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reference_sequences" (
    "prefix" TEXT NOT NULL,
    "last_value" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reference_sequences_pkey" PRIMARY KEY ("prefix")
);

-- CreateIndex
CREATE UNIQUE INDEX "file_assets_storage_key_key" ON "file_assets"("storage_key");

-- CreateIndex
CREATE INDEX "file_assets_visibility_created_at_idx" ON "file_assets"("visibility", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "customers_email_key" ON "customers"("email");

-- CreateIndex
CREATE UNIQUE INDEX "customers_google_subject_id_key" ON "customers"("google_subject_id");

-- CreateIndex
CREATE INDEX "customers_deleted_at_idx" ON "customers"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "customer_sessions_refresh_token_hash_key" ON "customer_sessions"("refresh_token_hash");

-- CreateIndex
CREATE INDEX "customer_sessions_customer_id_revoked_at_idx" ON "customer_sessions"("customer_id", "revoked_at");

-- CreateIndex
CREATE INDEX "customer_sessions_expires_at_idx" ON "customer_sessions"("expires_at");

-- CreateIndex
CREATE INDEX "customer_addresses_customer_id_is_default_idx" ON "customer_addresses"("customer_id", "is_default");

-- CreateIndex
CREATE INDEX "service_categories_is_active_display_order_idx" ON "service_categories"("is_active", "display_order");

-- CreateIndex
CREATE INDEX "services_category_id_is_active_idx" ON "services"("category_id", "is_active");

-- CreateIndex
CREATE INDEX "services_is_active_is_featured_idx" ON "services"("is_active", "is_featured");

-- CreateIndex
CREATE INDEX "service_images_service_id_display_order_idx" ON "service_images"("service_id", "display_order");

-- CreateIndex
CREATE UNIQUE INDEX "bookings_reference_key" ON "bookings"("reference");

-- CreateIndex
CREATE INDEX "bookings_customer_id_status_created_at_idx" ON "bookings"("customer_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "bookings_address_id_status_idx" ON "bookings"("address_id", "status");

-- CreateIndex
CREATE INDEX "booking_cancellation_requests_booking_id_status_idx" ON "booking_cancellation_requests"("booking_id", "status");

-- CreateIndex
CREATE INDEX "product_categories_is_active_display_order_idx" ON "product_categories"("is_active", "display_order");

-- CreateIndex
CREATE INDEX "products_category_id_is_active_is_available_idx" ON "products"("category_id", "is_active", "is_available");

-- CreateIndex
CREATE INDEX "products_is_active_price_idx" ON "products"("is_active", "price");

-- CreateIndex
CREATE INDEX "product_images_product_id_display_order_idx" ON "product_images"("product_id", "display_order");

-- CreateIndex
CREATE UNIQUE INDEX "recurring_orders_reference_key" ON "recurring_orders"("reference");

-- CreateIndex
CREATE INDEX "recurring_orders_customer_id_status_created_at_idx" ON "recurring_orders"("customer_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "recurring_orders_address_id_status_idx" ON "recurring_orders"("address_id", "status");

-- CreateIndex
CREATE INDEX "recurring_order_cancellation_requests_recurring_order_id_st_idx" ON "recurring_order_cancellation_requests"("recurring_order_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "purchases_reference_key" ON "purchases"("reference");

-- CreateIndex
CREATE INDEX "purchases_customer_id_status_created_at_idx" ON "purchases"("customer_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "purchases_recurring_order_id_delivery_date_idx" ON "purchases"("recurring_order_id", "delivery_date");

-- CreateIndex
CREATE INDEX "purchases_delivery_date_status_idx" ON "purchases"("delivery_date", "status");

-- CreateIndex
CREATE INDEX "purchases_address_id_status_idx" ON "purchases"("address_id", "status");

-- CreateIndex
CREATE INDEX "purchase_cancellation_requests_purchase_id_status_idx" ON "purchase_cancellation_requests"("purchase_id", "status");

-- CreateIndex
CREATE INDEX "offers_is_active_is_published_start_date_end_date_idx" ON "offers"("is_active", "is_published", "start_date", "end_date");

-- CreateIndex
CREATE INDEX "promotional_banners_is_active_display_order_idx" ON "promotional_banners"("is_active", "display_order");

-- CreateIndex
CREATE INDEX "notifications_customer_id_is_read_created_at_idx" ON "notifications"("customer_id", "is_read", "created_at" DESC);

-- CreateIndex
CREATE INDEX "notifications_customer_id_created_at_idx" ON "notifications"("customer_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "notification_settings_customer_id_key" ON "notification_settings"("customer_id");

-- CreateIndex
CREATE INDEX "faqs_is_active_category_display_order_idx" ON "faqs"("is_active", "category", "display_order");

-- CreateIndex
CREATE UNIQUE INDEX "support_configurations_singleton_key_key" ON "support_configurations"("singleton_key");

-- CreateIndex
CREATE UNIQUE INDEX "custom_requests_reference_key" ON "custom_requests"("reference");

-- CreateIndex
CREATE INDEX "custom_requests_customer_id_status_created_at_idx" ON "custom_requests"("customer_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "custom_requests_address_id_status_idx" ON "custom_requests"("address_id", "status");

-- CreateIndex
CREATE INDEX "custom_request_cancellation_requests_custom_request_id_stat_idx" ON "custom_request_cancellation_requests"("custom_request_id", "status");

-- AddForeignKey
ALTER TABLE "customer_sessions" ADD CONSTRAINT "customer_sessions_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_addresses" ADD CONSTRAINT "customer_addresses_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_categories" ADD CONSTRAINT "service_categories_image_asset_id_fkey" FOREIGN KEY ("image_asset_id") REFERENCES "file_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "service_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_images" ADD CONSTRAINT "service_images_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_images" ADD CONSTRAINT "service_images_file_asset_id_fkey" FOREIGN KEY ("file_asset_id") REFERENCES "file_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_address_id_fkey" FOREIGN KEY ("address_id") REFERENCES "customer_addresses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_cancellation_requests" ADD CONSTRAINT "booking_cancellation_requests_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_image_asset_id_fkey" FOREIGN KEY ("image_asset_id") REFERENCES "file_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "product_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_file_asset_id_fkey" FOREIGN KEY ("file_asset_id") REFERENCES "file_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_orders" ADD CONSTRAINT "recurring_orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_orders" ADD CONSTRAINT "recurring_orders_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_orders" ADD CONSTRAINT "recurring_orders_address_id_fkey" FOREIGN KEY ("address_id") REFERENCES "customer_addresses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurring_order_cancellation_requests" ADD CONSTRAINT "recurring_order_cancellation_requests_recurring_order_id_fkey" FOREIGN KEY ("recurring_order_id") REFERENCES "recurring_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_address_id_fkey" FOREIGN KEY ("address_id") REFERENCES "customer_addresses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_recurring_order_id_fkey" FOREIGN KEY ("recurring_order_id") REFERENCES "recurring_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_cancellation_requests" ADD CONSTRAINT "purchase_cancellation_requests_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offers" ADD CONSTRAINT "offers_image_asset_id_fkey" FOREIGN KEY ("image_asset_id") REFERENCES "file_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offer_services" ADD CONSTRAINT "offer_services_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offer_services" ADD CONSTRAINT "offer_services_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offer_products" ADD CONSTRAINT "offer_products_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offer_products" ADD CONSTRAINT "offer_products_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offer_service_categories" ADD CONSTRAINT "offer_service_categories_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offer_service_categories" ADD CONSTRAINT "offer_service_categories_service_category_id_fkey" FOREIGN KEY ("service_category_id") REFERENCES "service_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offer_product_categories" ADD CONSTRAINT "offer_product_categories_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offer_product_categories" ADD CONSTRAINT "offer_product_categories_product_category_id_fkey" FOREIGN KEY ("product_category_id") REFERENCES "product_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotional_banners" ADD CONSTRAINT "promotional_banners_image_asset_id_fkey" FOREIGN KEY ("image_asset_id") REFERENCES "file_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotional_banners" ADD CONSTRAINT "promotional_banners_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotional_banners" ADD CONSTRAINT "promotional_banners_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotional_banners" ADD CONSTRAINT "promotional_banners_service_category_id_fkey" FOREIGN KEY ("service_category_id") REFERENCES "service_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotional_banners" ADD CONSTRAINT "promotional_banners_product_category_id_fkey" FOREIGN KEY ("product_category_id") REFERENCES "product_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotional_banners" ADD CONSTRAINT "promotional_banners_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custom_requests" ADD CONSTRAINT "custom_requests_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custom_requests" ADD CONSTRAINT "custom_requests_address_id_fkey" FOREIGN KEY ("address_id") REFERENCES "customer_addresses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "custom_request_cancellation_requests" ADD CONSTRAINT "custom_request_cancellation_requests_custom_request_id_fkey" FOREIGN KEY ("custom_request_id") REFERENCES "custom_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ============================================================================
-- Custom PostgreSQL Partial Unique Indexes & CHECK Constraints (Frozen Stage 1)
-- ============================================================================

-- 1. Partial unique index: at most one default address per customer
CREATE UNIQUE INDEX uq_customer_default_address
  ON customer_addresses (customer_id)
  WHERE is_default = true;

-- 2. Partial unique indexes: at most one PENDING cancellation request per parent transaction
CREATE UNIQUE INDEX uq_booking_pending_cancellation
  ON booking_cancellation_requests (booking_id)
  WHERE status = 'PENDING';

CREATE UNIQUE INDEX uq_purchase_pending_cancellation
  ON purchase_cancellation_requests (purchase_id)
  WHERE status = 'PENDING';

CREATE UNIQUE INDEX uq_recurring_order_pending_cancellation
  ON recurring_order_cancellation_requests (recurring_order_id)
  WHERE status = 'PENDING';

CREATE UNIQUE INDEX uq_custom_request_pending_cancellation
  ON custom_request_cancellation_requests (custom_request_id)
  WHERE status = 'PENDING';

-- 3. Coordinate range invariants across all 5 location-bearing tables
ALTER TABLE customer_addresses
  ADD CONSTRAINT chk_customer_addresses_coords CHECK (
    latitude BETWEEN -90 AND 90
    AND longitude BETWEEN -180 AND 180
  );

ALTER TABLE bookings
  ADD CONSTRAINT chk_bookings_coords CHECK (
    latitude BETWEEN -90 AND 90
    AND longitude BETWEEN -180 AND 180
  );

ALTER TABLE purchases
  ADD CONSTRAINT chk_purchases_coords CHECK (
    latitude BETWEEN -90 AND 90
    AND longitude BETWEEN -180 AND 180
  );

ALTER TABLE recurring_orders
  ADD CONSTRAINT chk_recurring_orders_coords CHECK (
    latitude BETWEEN -90 AND 90
    AND longitude BETWEEN -180 AND 180
  );

ALTER TABLE custom_requests
  ADD CONSTRAINT chk_custom_requests_coords CHECK (
    latitude BETWEEN -90 AND 90
    AND longitude BETWEEN -180 AND 180
  );

-- 4. Product quantity, integer FIXED/UNIT (min, increment, max), price & recurrence configuration invariants
ALTER TABLE products
  ADD CONSTRAINT chk_products_price_non_negative CHECK (price >= 0),
  ADD CONSTRAINT chk_products_increment_positive CHECK (quantity_increment > 0),
  ADD CONSTRAINT chk_products_min_qty_positive CHECK (minimum_quantity > 0),
  ADD CONSTRAINT chk_products_max_qty_gte_min CHECK (maximum_quantity IS NULL OR maximum_quantity >= minimum_quantity),
  ADD CONSTRAINT chk_products_fixed_unit_integer CHECK (
    quantity_model NOT IN ('FIXED', 'UNIT')
    OR (
      MOD(minimum_quantity, 1) = 0
      AND MOD(quantity_increment, 1) = 0
      AND (maximum_quantity IS NULL OR MOD(maximum_quantity, 1) = 0)
    )
  ),
  ADD CONSTRAINT chk_products_recurrence_config CHECK (
    (recurring_enabled = false AND cardinality(recurrence_options) = 0)
    OR (recurring_enabled = true AND cardinality(recurrence_options) >= 1)
  );

-- 5. Service & Booking monetary invariants
ALTER TABLE services
  ADD CONSTRAINT chk_services_charge_non_negative CHECK (service_charge >= 0);

ALTER TABLE bookings
  ADD CONSTRAINT chk_bookings_charge_non_negative CHECK (service_charge_snapshot >= 0);

-- 6. Purchase quantity, unit price & exact rounded total price invariant
ALTER TABLE purchases
  ADD CONSTRAINT chk_purchases_quantity_positive CHECK (quantity > 0),
  ADD CONSTRAINT chk_purchases_unit_price_non_negative CHECK (unit_price_snapshot >= 0),
  ADD CONSTRAINT chk_purchases_total_price_non_negative CHECK (total_price_snapshot >= 0),
  ADD CONSTRAINT chk_purchases_total_price_exact CHECK (
    total_price_snapshot = ROUND(quantity * unit_price_snapshot, 2)
  );

-- 7. RecurringOrder quantity, date range & recurrence array invariants
ALTER TABLE recurring_orders
  ADD CONSTRAINT chk_recurring_orders_quantity_positive CHECK (quantity > 0),
  ADD CONSTRAINT chk_recurring_orders_date_range CHECK (end_date >= start_date),
  ADD CONSTRAINT chk_recurring_orders_frequency_arrays CHECK (
    (frequency = 'DAILY' AND cardinality(delivery_days) = 0 AND cardinality(delivery_dates) = 0)
    OR (frequency = 'WEEKLY' AND cardinality(delivery_days) >= 1 AND cardinality(delivery_dates) = 0)
    OR (
      frequency = 'MONTHLY'
      AND cardinality(delivery_days) = 0
      AND cardinality(delivery_dates) >= 1
      AND delivery_dates <@ ARRAY[
        1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31
      ]::integer[]
    )
  );

-- 8. PromotionalBanner target & CTA invariant
ALTER TABLE promotional_banners
  ADD CONSTRAINT chk_promotional_banners_target_and_cta CHECK (
    num_nonnulls(service_id, product_id, service_category_id, product_category_id, offer_id) <= 1
    AND (
      cta_label IS NULL
      OR btrim(cta_label) = ''
      OR num_nonnulls(service_id, product_id, service_category_id, product_category_id, offer_id) = 1
    )
  );

-- 9. Offer date-range invariant
ALTER TABLE offers
  ADD CONSTRAINT chk_offers_date_range CHECK (end_date >= start_date);

-- 10. FileAsset size & positive dimensions invariant
ALTER TABLE file_assets
  ADD CONSTRAINT chk_file_assets_size_positive CHECK (size_bytes > 0),
  ADD CONSTRAINT chk_file_assets_dimensions_positive CHECK (
    (width IS NULL OR width > 0)
    AND (height IS NULL OR height > 0)
  );

-- 11. SupportConfiguration singleton invariant
ALTER TABLE support_configurations
  ADD CONSTRAINT chk_support_configurations_singleton CHECK (singleton_key = 'GLOBAL');
