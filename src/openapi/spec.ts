import { OpenAPIRegistry, OpenApiGeneratorV31 } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import { APP_CONSTANTS } from "@/config/constants";
import { getEnv } from "@/config/env";
import {
  BookingStatus,
  CancellationRequestStatus,
  CustomRequestStatus,
  DeliverySlot,
  FaqCategory,
  NotificationRelatedType,
  NotificationType,
  PurchaseStatus,
  QuantityModel,
  RecurrenceFrequency,
  RecurringOrderStatus,
} from "@/generated/prisma/client";
import {
  paginatedEnvelopeSchema,
  registerCommonComponents,
  standardErrorResponses,
  successEnvelopeSchema,
} from "@/openapi/common";
import {
  addressIdParamSchema,
  createAddressSchema,
  updateAddressSchema,
} from "@/validations/address.schema";
import { googleLoginSchema, refreshTokenSchema } from "@/validations/auth.schema";
import {
  bookingIdParamSchema,
  createBookingSchema,
  createCancellationRequestSchema,
  listBookingsQuerySchema,
} from "@/validations/booking.schema";
import {
  faqIdParamSchema,
  faqsQuerySchema,
  homeQuerySchema,
  offerIdParamSchema,
  paginationQuerySchema,
  productCategoryIdParamSchema,
  productIdParamSchema,
  productsQuerySchema,
  searchQuerySchema,
  serviceIdParamSchema,
  servicesQuerySchema,
} from "@/validations/catalogue.schema";
import {
  createCustomRequestSchema,
  customRequestIdParamSchema,
  listCustomRequestsQuerySchema,
} from "@/validations/custom-request.schema";
import {
  deleteCustomerAccountSchema,
  updateCustomerProfileSchema,
} from "@/validations/customer.schema";
import { autocompleteQuerySchema, reverseGeocodeQuerySchema } from "@/validations/maps.schema";
import {
  listNotificationsQuerySchema,
  notificationIdParamSchema,
  updateNotificationSettingsSchema,
} from "@/validations/notification.schema";
import {
  createPurchaseSchema,
  deliveryOptionsQuerySchema,
  listPurchasesQuerySchema,
  purchaseIdParamSchema,
} from "@/validations/purchase.schema";
import {
  createRecurringOrderSchema,
  listRecurringDeliveriesQuerySchema,
  listRecurringOrdersQuerySchema,
  recurringOrderIdParamSchema,
} from "@/validations/recurring-order.schema";

const bearerSecurity = [{ BearerAuth: [] }];

const genericObjectSchema = z.record(z.unknown());
const genericListItemSchema = z.record(z.unknown());

const customerDtoSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  name: z.string(),
  mobile: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const addressDtoSchema = z.object({
  id: z.string().uuid(),
  label: z.enum(["Home", "Work", "Other"]),
  recipientName: z.string(),
  mobile: z.string(),
  fullAddress: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  isDefault: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const notificationDtoSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  message: z.string(),
  type: z.nativeEnum(NotificationType),
  relatedRecordType: z.nativeEnum(NotificationRelatedType).nullable(),
  relatedRecordId: z.string().uuid().nullable(),
  isRead: z.boolean(),
  createdAt: z.string(),
});

const notificationSettingsDtoSchema = z.object({
  bookingUpdates: z.boolean(),
  purchaseUpdates: z.boolean(),
  recurringOrderUpdates: z.boolean(),
  customRequestUpdates: z.boolean(),
  promotionalNotifications: z.boolean(),
  generalAnnouncements: z.boolean(),
  updatedAt: z.string(),
});

export function generateOpenApiDocument() {
  const env = getEnv();
  const registry = new OpenAPIRegistry();
  registerCommonComponents(registry);

  // Register shared enums for clean OpenAPI components
  registry.register("BookingStatus", z.nativeEnum(BookingStatus));
  registry.register("PurchaseStatus", z.nativeEnum(PurchaseStatus));
  registry.register("RecurringOrderStatus", z.nativeEnum(RecurringOrderStatus));
  registry.register("CustomRequestStatus", z.nativeEnum(CustomRequestStatus));
  registry.register("CancellationRequestStatus", z.nativeEnum(CancellationRequestStatus));
  registry.register("DeliverySlot", z.nativeEnum(DeliverySlot));
  registry.register("QuantityModel", z.nativeEnum(QuantityModel));
  registry.register("RecurrenceFrequency", z.nativeEnum(RecurrenceFrequency));
  registry.register("FaqCategory", z.nativeEnum(FaqCategory));
  registry.register("NotificationType", z.nativeEnum(NotificationType));
  registry.register("NotificationRelatedType", z.nativeEnum(NotificationRelatedType));

  // ---------------------------------------------------------------------------
  // 1. System (Health & Readiness)
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: "get",
    path: "/api/v1/health",
    tags: ["System"],
    summary: "Service liveness check",
    description: "Returns basic service liveness metadata without hitting the database.",
    responses: {
      200: {
        description: "Service is healthy",
        content: {
          "application/json": {
            schema: successEnvelopeSchema(
              z.object({
                status: z.literal("ok"),
                service: z.string(),
                apiVersion: z.string(),
                environment: z.string(),
                timezone: z.string(),
                timestamp: z.string(),
              }),
            ),
          },
        },
      },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/health/ready",
    tags: ["System"],
    summary: "Service readiness check",
    description: "Verifies PostgreSQL connectivity using a lightweight SELECT 1 query.",
    responses: {
      200: {
        description: "Service and database are ready",
        content: {
          "application/json": {
            schema: successEnvelopeSchema(
              z.object({
                status: z.literal("ready"),
                service: z.string(),
                apiVersion: z.string(),
                environment: z.string(),
                database: z.literal("connected"),
                timestamp: z.string(),
              }),
            ),
          },
        },
      },
      ...standardErrorResponses([503]),
    },
  });

  // ---------------------------------------------------------------------------
  // 2. Authentication
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: "post",
    path: "/api/v1/auth/google",
    tags: ["Authentication"],
    summary: "Authenticate with Google ID token",
    description:
      "Verifies a Google ID token on the backend, creates or logs into the customer account, issues a ZetaAssist JWT access token, and rotates/sets the refresh token (JSON body for mobile, HttpOnly cookie for web).",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: googleLoginSchema } },
      },
    },
    responses: {
      200: {
        description: "Authenticated successfully",
        content: {
          "application/json": {
            schema: successEnvelopeSchema(
              z.object({
                customer: customerDtoSchema,
                accessToken: z.string(),
                expiresIn: z.number().int(),
                refreshToken: z.string().optional(),
              }),
            ),
          },
        },
      },
      ...standardErrorResponses([400, 401, 409, 429]),
    },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/auth/refresh",
    tags: ["Authentication"],
    summary: "Rotate refresh token",
    description:
      "Rotates a refresh token (supplied in JSON body for mobile or HttpOnly cookie for web with Origin/Referer CSRF check) and issues a new access token. Reuse of an already-rotated token revokes all active customer sessions.",
    security: [{ RefreshCookieAuth: [] }, {}],
    request: {
      body: {
        required: false,
        content: { "application/json": { schema: refreshTokenSchema } },
      },
    },
    responses: {
      200: {
        description: "Token refreshed",
        content: {
          "application/json": {
            schema: successEnvelopeSchema(
              z.object({
                accessToken: z.string(),
                expiresIn: z.number().int(),
                refreshToken: z.string().optional(),
              }),
            ),
          },
        },
      },
      ...standardErrorResponses([400, 401, 403, 429]),
    },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/auth/logout",
    tags: ["Authentication"],
    summary: "Logout current session",
    security: bearerSecurity,
    responses: {
      200: {
        description: "Session revoked",
        content: { "application/json": { schema: successEnvelopeSchema(z.null()) } },
      },
      ...standardErrorResponses([401, 403]),
    },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/auth/logout-all",
    tags: ["Authentication"],
    summary: "Logout all active sessions",
    security: bearerSecurity,
    responses: {
      200: {
        description: "All sessions revoked",
        content: { "application/json": { schema: successEnvelopeSchema(z.null()) } },
      },
      ...standardErrorResponses([401, 403]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/auth/session",
    tags: ["Authentication"],
    summary: "Get current authenticated session and customer",
    security: bearerSecurity,
    responses: {
      200: {
        description: "Current session info",
        content: {
          "application/json": {
            schema: successEnvelopeSchema(
              z.object({
                customer: customerDtoSchema,
                session: z.object({
                  id: z.string().uuid(),
                  expiresAt: z.string(),
                  createdAt: z.string(),
                }),
              }),
            ),
          },
        },
      },
      ...standardErrorResponses([401]),
    },
  });

  // ---------------------------------------------------------------------------
  // 3. Customer Profile
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: "get",
    path: "/api/v1/customers/me",
    tags: ["Customer Profile"],
    summary: "Get authenticated customer profile",
    security: bearerSecurity,
    responses: {
      200: {
        description: "Profile retrieved",
        content: { "application/json": { schema: successEnvelopeSchema(customerDtoSchema) } },
      },
      ...standardErrorResponses([401, 404]),
    },
  });

  registry.registerPath({
    method: "patch",
    path: "/api/v1/customers/me",
    tags: ["Customer Profile"],
    summary: "Update customer name or mobile number",
    security: bearerSecurity,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: updateCustomerProfileSchema } },
      },
    },
    responses: {
      200: {
        description: "Profile updated",
        content: { "application/json": { schema: successEnvelopeSchema(customerDtoSchema) } },
      },
      ...standardErrorResponses([400, 401, 404]),
    },
  });

  registry.registerPath({
    method: "delete",
    path: "/api/v1/customers/me",
    tags: ["Customer Profile"],
    summary: "Delete/anonymize customer account",
    description:
      "Requires explicit { confirmation: true }. Soft-deletes and anonymizes PII while preserving historical transactions and revoking all active sessions.",
    security: bearerSecurity,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: deleteCustomerAccountSchema } },
      },
    },
    responses: {
      200: {
        description: "Account deleted",
        content: { "application/json": { schema: successEnvelopeSchema(z.null()) } },
      },
      ...standardErrorResponses([400, 401, 404]),
    },
  });

  // ---------------------------------------------------------------------------
  // 4. Addresses & Maps
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: "get",
    path: "/api/v1/customers/me/addresses",
    tags: ["Addresses & Maps"],
    summary: "List customer addresses",
    security: bearerSecurity,
    responses: {
      200: {
        description: "Addresses retrieved",
        content: {
          "application/json": { schema: successEnvelopeSchema(z.array(addressDtoSchema)) },
        },
      },
      ...standardErrorResponses([401]),
    },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/customers/me/addresses",
    tags: ["Addresses & Maps"],
    summary: "Create a saved address",
    security: bearerSecurity,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: createAddressSchema } },
      },
    },
    responses: {
      201: {
        description: "Address created",
        content: { "application/json": { schema: successEnvelopeSchema(addressDtoSchema) } },
      },
      ...standardErrorResponses([400, 401]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/customers/me/addresses/{id}",
    tags: ["Addresses & Maps"],
    summary: "Get address details",
    security: bearerSecurity,
    request: { params: addressIdParamSchema },
    responses: {
      200: {
        description: "Address retrieved",
        content: { "application/json": { schema: successEnvelopeSchema(addressDtoSchema) } },
      },
      ...standardErrorResponses([400, 401, 404]),
    },
  });

  registry.registerPath({
    method: "patch",
    path: "/api/v1/customers/me/addresses/{id}",
    tags: ["Addresses & Maps"],
    summary: "Update a saved address",
    security: bearerSecurity,
    request: {
      params: addressIdParamSchema,
      body: {
        required: true,
        content: { "application/json": { schema: updateAddressSchema } },
      },
    },
    responses: {
      200: {
        description: "Address updated",
        content: { "application/json": { schema: successEnvelopeSchema(addressDtoSchema) } },
      },
      ...standardErrorResponses([400, 401, 404]),
    },
  });

  registry.registerPath({
    method: "delete",
    path: "/api/v1/customers/me/addresses/{id}",
    tags: ["Addresses & Maps"],
    summary: "Delete a saved address",
    description:
      "Prevents deletion (409) if referenced by active bookings, purchases, custom requests, or ACTIVE/PAUSED recurring orders.",
    security: bearerSecurity,
    request: { params: addressIdParamSchema },
    responses: {
      200: {
        description: "Address deleted",
        content: { "application/json": { schema: successEnvelopeSchema(z.null()) } },
      },
      ...standardErrorResponses([400, 401, 404, 409]),
    },
  });

  registry.registerPath({
    method: "patch",
    path: "/api/v1/customers/me/addresses/{id}/default",
    tags: ["Addresses & Maps"],
    summary: "Set address as default",
    security: bearerSecurity,
    request: { params: addressIdParamSchema },
    responses: {
      200: {
        description: "Default address updated",
        content: { "application/json": { schema: successEnvelopeSchema(addressDtoSchema) } },
      },
      ...standardErrorResponses([400, 401, 404]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/maps/reverse-geocode",
    tags: ["Addresses & Maps"],
    summary: "Reverse geocode coordinates (Geoapify)",
    security: bearerSecurity,
    request: { query: reverseGeocodeQuerySchema },
    responses: {
      200: {
        description: "Reverse geocode result",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 401, 502, 503]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/maps/autocomplete",
    tags: ["Addresses & Maps"],
    summary: "Address search/autocomplete (Geoapify)",
    security: bearerSecurity,
    request: { query: autocompleteQuerySchema },
    responses: {
      200: {
        description: "Autocomplete suggestions",
        content: {
          "application/json": { schema: successEnvelopeSchema(z.array(genericObjectSchema)) },
        },
      },
      ...standardErrorResponses([400, 401, 502, 503]),
    },
  });

  // ---------------------------------------------------------------------------
  // 5. Discovery & Public Catalogues
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: "get",
    path: "/api/v1/home",
    tags: ["Discovery & Catalogues"],
    summary: "Get customer homepage discovery payload",
    request: { query: homeQuerySchema },
    responses: {
      200: {
        description: "Homepage data",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/search",
    tags: ["Discovery & Catalogues"],
    summary: "Search services and products",
    request: { query: searchQuerySchema },
    responses: {
      200: {
        description: "Search results",
        content: { "application/json": { schema: paginatedEnvelopeSchema(genericListItemSchema) } },
      },
      ...standardErrorResponses([400]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/service-categories",
    tags: ["Discovery & Catalogues"],
    summary: "List active service categories",
    responses: {
      200: {
        description: "Service categories",
        content: {
          "application/json": { schema: successEnvelopeSchema(z.array(genericListItemSchema)) },
        },
      },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/services",
    tags: ["Discovery & Catalogues"],
    summary: "List active services",
    request: { query: servicesQuerySchema },
    responses: {
      200: {
        description: "Paginated services",
        content: { "application/json": { schema: paginatedEnvelopeSchema(genericListItemSchema) } },
      },
      ...standardErrorResponses([400]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/services/{serviceId}",
    tags: ["Discovery & Catalogues"],
    summary: "Get service details",
    request: { params: serviceIdParamSchema },
    responses: {
      200: {
        description: "Service details",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 404]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/product-categories",
    tags: ["Discovery & Catalogues"],
    summary: "List active product categories",
    responses: {
      200: {
        description: "Product categories",
        content: {
          "application/json": { schema: successEnvelopeSchema(z.array(genericListItemSchema)) },
        },
      },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/product-categories/{categoryId}",
    tags: ["Discovery & Catalogues"],
    summary: "Get product category details",
    request: { params: productCategoryIdParamSchema },
    responses: {
      200: {
        description: "Product category",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 404]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/products",
    tags: ["Discovery & Catalogues"],
    summary: "List active products",
    request: { query: productsQuerySchema },
    responses: {
      200: {
        description: "Paginated products",
        content: { "application/json": { schema: paginatedEnvelopeSchema(genericListItemSchema) } },
      },
      ...standardErrorResponses([400]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/products/{productId}",
    tags: ["Discovery & Catalogues"],
    summary: "Get product details",
    request: { params: productIdParamSchema },
    responses: {
      200: {
        description: "Product details",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 404]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/products/{productId}/delivery-options",
    tags: ["Discovery & Catalogues"],
    summary: "Get product delivery options and perishable slots",
    request: { params: productIdParamSchema, query: deliveryOptionsQuerySchema },
    responses: {
      200: {
        description: "Delivery options",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 404]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/products/{productId}/recurring-options",
    tags: ["Discovery & Catalogues"],
    summary: "Get product recurring-order options",
    request: { params: productIdParamSchema },
    responses: {
      200: {
        description: "Recurring options",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 404]),
    },
  });

  // ---------------------------------------------------------------------------
  // 6. Offers, Banners & Support
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: "get",
    path: "/api/v1/offers",
    tags: ["Offers & Support"],
    summary: "List active offers",
    request: { query: paginationQuerySchema },
    responses: {
      200: {
        description: "Paginated offers",
        content: { "application/json": { schema: paginatedEnvelopeSchema(genericListItemSchema) } },
      },
      ...standardErrorResponses([400]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/offers/{offerId}",
    tags: ["Offers & Support"],
    summary: "Get offer details",
    request: { params: offerIdParamSchema },
    responses: {
      200: {
        description: "Offer details",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 404]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/banners",
    tags: ["Offers & Support"],
    summary: "List active promotional banners",
    responses: {
      200: {
        description: "Active banners",
        content: {
          "application/json": { schema: successEnvelopeSchema(z.array(genericListItemSchema)) },
        },
      },
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/support/config",
    tags: ["Offers & Support"],
    summary: "Get support contact configuration",
    responses: {
      200: {
        description: "Support configuration",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([404]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/support/faqs",
    tags: ["Offers & Support"],
    summary: "List FAQs",
    request: { query: faqsQuerySchema },
    responses: {
      200: {
        description: "Paginated FAQs",
        content: { "application/json": { schema: paginatedEnvelopeSchema(genericListItemSchema) } },
      },
      ...standardErrorResponses([400]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/support/faqs/{faqId}",
    tags: ["Offers & Support"],
    summary: "Get FAQ details",
    request: { params: faqIdParamSchema },
    responses: {
      200: {
        description: "FAQ details",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 404]),
    },
  });

  // ---------------------------------------------------------------------------
  // 7. Service Bookings
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: "post",
    path: "/api/v1/bookings",
    tags: ["Bookings"],
    summary: "Create a service booking",
    security: bearerSecurity,
    request: {
      body: { required: true, content: { "application/json": { schema: createBookingSchema } } },
    },
    responses: {
      201: {
        description: "Booking created",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 401, 404, 422]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/bookings",
    tags: ["Bookings"],
    summary: "List customer bookings",
    security: bearerSecurity,
    request: { query: listBookingsQuerySchema },
    responses: {
      200: {
        description: "Paginated bookings",
        content: { "application/json": { schema: paginatedEnvelopeSchema(genericListItemSchema) } },
      },
      ...standardErrorResponses([400, 401]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/bookings/{bookingId}",
    tags: ["Bookings"],
    summary: "Get booking details",
    security: bearerSecurity,
    request: { params: bookingIdParamSchema },
    responses: {
      200: {
        description: "Booking details",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 401, 404]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/bookings/{bookingId}/cancellation-requests",
    tags: ["Bookings"],
    summary: "Get booking cancellation requests",
    security: bearerSecurity,
    request: { params: bookingIdParamSchema },
    responses: {
      200: {
        description: "Cancellation requests",
        content: {
          "application/json": { schema: successEnvelopeSchema(z.array(genericListItemSchema)) },
        },
      },
      ...standardErrorResponses([400, 401, 404]),
    },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/bookings/{bookingId}/cancellation-requests",
    tags: ["Bookings"],
    summary: "Request booking cancellation",
    security: bearerSecurity,
    request: {
      params: bookingIdParamSchema,
      body: {
        required: false,
        content: { "application/json": { schema: createCancellationRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "Cancellation request submitted",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 401, 404, 409]),
    },
  });

  // ---------------------------------------------------------------------------
  // 8. Product Purchases
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: "post",
    path: "/api/v1/purchases",
    tags: ["Purchases"],
    summary: "Submit a product purchase (Buy Now)",
    security: bearerSecurity,
    request: {
      body: { required: true, content: { "application/json": { schema: createPurchaseSchema } } },
    },
    responses: {
      201: {
        description: "Purchase created",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 401, 404, 422]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/purchases",
    tags: ["Purchases"],
    summary: "List customer purchases",
    security: bearerSecurity,
    request: { query: listPurchasesQuerySchema },
    responses: {
      200: {
        description: "Paginated purchases",
        content: { "application/json": { schema: paginatedEnvelopeSchema(genericListItemSchema) } },
      },
      ...standardErrorResponses([400, 401]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/purchases/{purchaseId}",
    tags: ["Purchases"],
    summary: "Get purchase details",
    security: bearerSecurity,
    request: { params: purchaseIdParamSchema },
    responses: {
      200: {
        description: "Purchase details",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 401, 404]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/purchases/{purchaseId}/cancellation-requests",
    tags: ["Purchases"],
    summary: "Get purchase cancellation requests",
    security: bearerSecurity,
    request: { params: purchaseIdParamSchema },
    responses: {
      200: {
        description: "Cancellation requests",
        content: {
          "application/json": { schema: successEnvelopeSchema(z.array(genericListItemSchema)) },
        },
      },
      ...standardErrorResponses([400, 401, 404]),
    },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/purchases/{purchaseId}/cancellation-requests",
    tags: ["Purchases"],
    summary: "Request purchase cancellation",
    security: bearerSecurity,
    request: {
      params: purchaseIdParamSchema,
      body: {
        required: false,
        content: { "application/json": { schema: createCancellationRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "Cancellation request submitted",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 401, 404, 409]),
    },
  });

  // ---------------------------------------------------------------------------
  // 9. Recurring Orders
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: "post",
    path: "/api/v1/recurring-orders",
    tags: ["Recurring Orders"],
    summary: "Create a recurring product order schedule",
    security: bearerSecurity,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: createRecurringOrderSchema } },
      },
    },
    responses: {
      201: {
        description: "Recurring order created",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 401, 404, 422]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/recurring-orders",
    tags: ["Recurring Orders"],
    summary: "List customer recurring orders",
    security: bearerSecurity,
    request: { query: listRecurringOrdersQuerySchema },
    responses: {
      200: {
        description: "Paginated recurring orders",
        content: { "application/json": { schema: paginatedEnvelopeSchema(genericListItemSchema) } },
      },
      ...standardErrorResponses([400, 401]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/recurring-orders/{recurringOrderId}",
    tags: ["Recurring Orders"],
    summary: "Get recurring order details",
    security: bearerSecurity,
    request: { params: recurringOrderIdParamSchema },
    responses: {
      200: {
        description: "Recurring order details",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 401, 404]),
    },
  });

  registry.registerPath({
    method: "patch",
    path: "/api/v1/recurring-orders/{recurringOrderId}/pause",
    tags: ["Recurring Orders"],
    summary: "Pause an active recurring order",
    security: bearerSecurity,
    request: { params: recurringOrderIdParamSchema },
    responses: {
      200: {
        description: "Recurring order paused",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 401, 404, 409]),
    },
  });

  registry.registerPath({
    method: "patch",
    path: "/api/v1/recurring-orders/{recurringOrderId}/resume",
    tags: ["Recurring Orders"],
    summary: "Resume a paused recurring order",
    security: bearerSecurity,
    request: { params: recurringOrderIdParamSchema },
    responses: {
      200: {
        description: "Recurring order resumed",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 401, 404, 409]),
    },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/recurring-orders/{recurringOrderId}/cancellation-requests",
    tags: ["Recurring Orders"],
    summary: "Request recurring order cancellation",
    security: bearerSecurity,
    request: {
      params: recurringOrderIdParamSchema,
      body: {
        required: false,
        content: { "application/json": { schema: createCancellationRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "Cancellation request submitted",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 401, 404, 409]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/recurring-orders/{recurringOrderId}/deliveries",
    tags: ["Recurring Orders"],
    summary: "List individual deliveries for a recurring order",
    security: bearerSecurity,
    request: {
      params: recurringOrderIdParamSchema,
      query: listRecurringDeliveriesQuerySchema,
    },
    responses: {
      200: {
        description: "Paginated deliveries",
        content: { "application/json": { schema: paginatedEnvelopeSchema(genericListItemSchema) } },
      },
      ...standardErrorResponses([400, 401, 404]),
    },
  });

  // ---------------------------------------------------------------------------
  // 10. Notifications & Settings
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: "get",
    path: "/api/v1/notifications",
    tags: ["Notifications"],
    summary: "List customer notifications",
    security: bearerSecurity,
    request: { query: listNotificationsQuerySchema },
    responses: {
      200: {
        description: "Paginated notifications",
        content: { "application/json": { schema: paginatedEnvelopeSchema(notificationDtoSchema) } },
      },
      ...standardErrorResponses([400, 401]),
    },
  });

  registry.registerPath({
    method: "delete",
    path: "/api/v1/notifications",
    tags: ["Notifications"],
    summary: "Clear all customer notifications",
    security: bearerSecurity,
    responses: {
      200: {
        description: "All notifications cleared",
        content: {
          "application/json": {
            schema: successEnvelopeSchema(z.object({ deletedCount: z.number().int() })),
          },
        },
      },
      ...standardErrorResponses([401]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/notifications/unread-count",
    tags: ["Notifications"],
    summary: "Get unread notification count",
    security: bearerSecurity,
    responses: {
      200: {
        description: "Unread count",
        content: {
          "application/json": {
            schema: successEnvelopeSchema(z.object({ unreadCount: z.number().int() })),
          },
        },
      },
      ...standardErrorResponses([401]),
    },
  });

  registry.registerPath({
    method: "patch",
    path: "/api/v1/notifications/read-all",
    tags: ["Notifications"],
    summary: "Mark all notifications as read",
    security: bearerSecurity,
    responses: {
      200: {
        description: "All notifications marked as read",
        content: {
          "application/json": {
            schema: successEnvelopeSchema(z.object({ updatedCount: z.number().int() })),
          },
        },
      },
      ...standardErrorResponses([401]),
    },
  });

  registry.registerPath({
    method: "patch",
    path: "/api/v1/notifications/{notificationId}/read",
    tags: ["Notifications"],
    summary: "Mark a single notification as read",
    security: bearerSecurity,
    request: { params: notificationIdParamSchema },
    responses: {
      200: {
        description: "Notification marked as read",
        content: {
          "application/json": { schema: successEnvelopeSchema(notificationDtoSchema) },
        },
      },
      ...standardErrorResponses([400, 401, 404]),
    },
  });

  registry.registerPath({
    method: "delete",
    path: "/api/v1/notifications/{notificationId}",
    tags: ["Notifications"],
    summary: "Delete a single notification",
    security: bearerSecurity,
    request: { params: notificationIdParamSchema },
    responses: {
      200: {
        description: "Notification deleted",
        content: { "application/json": { schema: successEnvelopeSchema(z.null()) } },
      },
      ...standardErrorResponses([400, 401, 404]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/notification-settings",
    tags: ["Notifications"],
    summary: "Get notification preference toggles",
    security: bearerSecurity,
    responses: {
      200: {
        description: "Notification settings retrieved",
        content: {
          "application/json": { schema: successEnvelopeSchema(notificationSettingsDtoSchema) },
        },
      },
      ...standardErrorResponses([401]),
    },
  });

  registry.registerPath({
    method: "patch",
    path: "/api/v1/notification-settings",
    tags: ["Notifications"],
    summary: "Update notification preference toggles",
    security: bearerSecurity,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: updateNotificationSettingsSchema } },
      },
    },
    responses: {
      200: {
        description: "Notification settings updated",
        content: {
          "application/json": { schema: successEnvelopeSchema(notificationSettingsDtoSchema) },
        },
      },
      ...standardErrorResponses([400, 401]),
    },
  });

  // ---------------------------------------------------------------------------
  // 11. Custom Requests (Get Anything Done)
  // ---------------------------------------------------------------------------
  registry.registerPath({
    method: "post",
    path: "/api/v1/custom-requests",
    tags: ["Custom Requests"],
    summary: "Submit a Get Anything Done custom request",
    description:
      "Requires either addressId or inline address (never both). Does not require a customer mobile number.",
    security: bearerSecurity,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: createCustomRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "Custom request created",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 401, 404, 422]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/custom-requests",
    tags: ["Custom Requests"],
    summary: "List customer custom requests",
    security: bearerSecurity,
    request: { query: listCustomRequestsQuerySchema },
    responses: {
      200: {
        description: "Paginated custom requests",
        content: { "application/json": { schema: paginatedEnvelopeSchema(genericListItemSchema) } },
      },
      ...standardErrorResponses([400, 401]),
    },
  });

  registry.registerPath({
    method: "get",
    path: "/api/v1/custom-requests/{requestId}",
    tags: ["Custom Requests"],
    summary: "Get custom request details",
    security: bearerSecurity,
    request: { params: customRequestIdParamSchema },
    responses: {
      200: {
        description: "Custom request details",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 401, 404]),
    },
  });

  registry.registerPath({
    method: "post",
    path: "/api/v1/custom-requests/{requestId}/cancellation-requests",
    tags: ["Custom Requests"],
    summary: "Request custom request cancellation",
    security: bearerSecurity,
    request: {
      params: customRequestIdParamSchema,
      body: {
        required: false,
        content: { "application/json": { schema: createCancellationRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "Cancellation request submitted",
        content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
      },
      ...standardErrorResponses([400, 401, 404, 409]),
    },
  });

  // --------------------------------------------------------------------------
  // Store Ecosystem (Customer + Internal Ops)
  // --------------------------------------------------------------------------
  const storePathRoutes: Array<{
    method: "get" | "post" | "put" | "patch";
    path: string;
    tag: string;
    summary: string;
    secured?: boolean;
  }> = [
    { method: "get", path: "/api/v1/stores/qr/{identifier}", tag: "Stores", summary: "Resolve Store QR preview" },
    { method: "get", path: "/api/v1/customers/me/stores", tag: "Stores", summary: "List customer Store memberships", secured: true },
    { method: "post", path: "/api/v1/customers/me/stores", tag: "Stores", summary: "Join Store via QR identifier", secured: true },
    { method: "get", path: "/api/v1/customers/me/stores/{storeId}/removal-impact", tag: "Stores", summary: "Get Store removal impact on recurring orders", secured: true },
    { method: "post", path: "/api/v1/customers/me/stores/{storeId}/leave", tag: "Stores", summary: "Leave Store with per-schedule decisions", secured: true },
    { method: "get", path: "/api/v1/customers/me/price-approvals", tag: "Price Approvals", summary: "List customer price approvals", secured: true },
    { method: "get", path: "/api/v1/customers/me/price-approvals/{approvalId}", tag: "Price Approvals", summary: "Get price approval detail", secured: true },
    { method: "post", path: "/api/v1/customers/me/price-approvals/{approvalId}/decision", tag: "Price Approvals", summary: "Approve or reject price proposal", secured: true },
    { method: "get", path: "/api/v1/internal/stores", tag: "Internal Store Ops", summary: "List all Stores (internal)" },
    { method: "post", path: "/api/v1/internal/stores", tag: "Internal Store Ops", summary: "Create Store (internal)" },
    { method: "get", path: "/api/v1/internal/stores/{storeId}", tag: "Internal Store Ops", summary: "Get Store (internal)" },
    { method: "patch", path: "/api/v1/internal/stores/{storeId}", tag: "Internal Store Ops", summary: "Update Store (internal)" },
    { method: "put", path: "/api/v1/internal/stores/{storeId}/product-offerings/{productId}", tag: "Internal Store Ops", summary: "Upsert Store product offering (internal)" },
    { method: "put", path: "/api/v1/internal/stores/{storeId}/service-offerings/{serviceId}", tag: "Internal Store Ops", summary: "Upsert Store service offering (internal)" },
    { method: "post", path: "/api/v1/internal/orders/source-change", tag: "Internal Store Ops", summary: "Initiate alternative sourcing (internal)" },
    { method: "post", path: "/api/v1/internal/orders/{orderType}/{id}/status", tag: "Internal Store Ops", summary: "Update order status with fulfilment safety checks (internal)" },
    { method: "post", path: "/api/v1/internal/recurring-orders/cancellation-requests/{id}/review", tag: "Internal Store Ops", summary: "Review recurring cancellation & resolve pending removal (internal)" },
    { method: "post", path: "/api/v1/internal/recurring-orders/deliveries/{purchaseId}/revalidate", tag: "Internal Store Ops", summary: "Revalidate recurring delivery sourcing (internal)" },
  ];

  for (const r of storePathRoutes) {
    registry.registerPath({
      method: r.method,
      path: r.path,
      tags: [r.tag],
      summary: r.summary,
      ...(r.secured ? { security: bearerSecurity } : {}),
      responses: {
        200: {
          description: r.summary,
          content: { "application/json": { schema: successEnvelopeSchema(genericObjectSchema) } },
        },
        ...standardErrorResponses([400, 401, 404, 409, 422]),
      },
    });
  }

  const generator = new OpenApiGeneratorV31(registry.definitions);
  return generator.generateDocument({
    openapi: "3.1.0",
    info: {
      title: "ZetaAssist API",
      version: APP_CONSTANTS.API_VERSION,
      description:
        "ZetaAssist Customer Portal REST API (/api/v1). Supports Google SSO with ZetaAssist-issued JWT access tokens, rotating refresh tokens, customer profiles, saved addresses & Geoapify maps, public service/product catalogues, bookings, product purchases, recurring orders, in-app notifications, and Get Anything Done custom requests.",
    },
    servers: [
      {
        url: env.APP_URL,
        description: `Configured ${env.NODE_ENV} server`,
      },
    ],
  });
}
