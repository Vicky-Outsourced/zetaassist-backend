# ZetaAssist Backend – Technical Documentation

This directory documents the implemented **ZetaAssist Customer Portal** backend (`d:\Projects\ZetaAssist\backend\`).

## Documentation Index

- [Authentication Architecture](./auth-architecture.md) — Google SSO verification, ZetaAssist JWT access tokens, refresh-token rotation, reuse detection, and session lifecycle.
- [Customer Profile & Account Deletion](./customer-profile.md) — Profile data model, editable/read-only rules, ownership enforcement, and Option A soft-deletion/anonymization.
- [Auth & Customer API Reference (`/api/v1`)](./api-v1-auth-customer.md) — Complete endpoint contracts, request/response schemas, status codes, error codes, and database side effects.
- [Address Management & Maps API Reference (`/api/v1`)](./api-v1-addresses-maps.md) — Address CRUD, default-address rules, deletion protection, and optional Geoapify adapter endpoints.
- [Public Catalogues, Home, Search, Offers & Support (`/api/v1`)](./api-v1-public-catalogue-support.md) — Public service/product catalogues, homepage, search, banners, offers, FAQs, support config, and `imgproxy` adapter.
- [Service Bookings (`/api/v1`)](./api-v1-bookings.md) — Booking creation, mobile gate, `ZA-BK` references, snapshots, upcoming/past history, and cancellation requests.
- [Product Purchases & Perishable Delivery (`/api/v1`)](./api-v1-purchases.md) — Buy Now workflow, quantity models, exact INR arithmetic, 8:30 PM IST perishable cutoff, `ZA-PU` references, and cancellation requests.
- [Recurring Product Orders (`/api/v1`)](./api-v1-recurring-orders.md) — Daily/weekly/monthly schedules, child `Purchase` generation, `FOR UPDATE` concurrency safety, pause/resume/cancel, and completion.
- [Notifications, Settings & Get Anything Done (`/api/v1`)](./api-v1-notifications-and-custom-requests.md) — In-app notification center, 6 preference toggles, workflow triggers, `ZA-CR` custom requests, and cancellation requests.
- [Deployment, Production Readiness & Developer Handover](./deployment-and-handover.md) — VPS architecture, environment variables, Docker production build, migrations, backups, Nginx/HTTPS, and developer handover.
- [Flutter Integration Guide](./flutter-integration.md) — Platform-specific token handling for Flutter Web, Android, and iOS.

## Interactive API Documentation (OpenAPI 3.1 & Swagger UI)

- **OpenAPI 3.1 JSON:** `GET /api/openapi.json` (generated directly from Zod validation schemas in `src/openapi/spec.ts`).
- **Swagger UI:** `GET /api/docs` (supports `BearerAuth` JWT authorization; enabled by default in `development`/`test` and disabled in `production`/`staging` unless `API_DOCS_ENABLED=true`).

## Local Development Setup & Common Commands

- **Prerequisites:** Node.js 24 LTS, `pnpm` 10+, Docker Desktop (PostgreSQL 18 + `imgproxy`).
- **Start Infrastructure:** `docker compose -f docker/docker-compose.yml up -d postgres`
- **Database Commands:** `pnpm db:validate`, `pnpm db:generate`, `pnpm db:migrate:deploy`, `pnpm db:seed`
- **Quality & Build:** `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`

---

## Architecture & Directory Responsibilities

| Path | Responsibility |
|---|---|
| `app/api/v1/**` | Thin Next.js App Router Route Handlers. Parse input, invoke Zod validation, call services, return standard envelopes. |
| `src/middleware/` | `withApiHandler` (request ID, Pino logging, security headers, CORS headers, error normalization), `withAuth` (Bearer JWT + active `CustomerSession` verification), `cors.ts` (credentialed CORS & `OPTIONS` preflight), `rate-limit.ts` (auth endpoint rate limiting). |
| `src/auth/` | `jwt.ts` (`jose` HS256 access token signing/verification), `refresh-token.ts` (48-byte CSPRNG token + SHA-256 hashing), `cookies.ts` (`HttpOnly` refresh cookie + strict `Origin`/`Referer` CSRF guard). |
| `src/integrations/auth/` | `AuthProvider` interface and `GoogleAuthAdapter` (`google-auth-library` ID token verification). |
| `src/integrations/maps/` | `MapsProvider` interface and `GeoapifyMapsAdapter` (optional reverse geocoding & autocomplete). |
| `src/integrations/images/` | `ImageProcessor` interface and `ImgproxyAdapter` (signed/insecure public image URLs with graceful fallback). |
| `src/integrations/storage/` | `StorageProvider` interface and `LocalStorageAdapter`. |
| `src/services/` | Business logic (`AuthService`, `CustomerService`, `AddressService`, `MapsService`, `ServiceCatalogueService`, `ProductCatalogueService`, `OfferService`, `DiscoveryService`, `SupportService`, `BookingService`, `PurchaseService`, `RecurringOrderService`, `NotificationService`, `CustomRequestService`). |
| `src/repositories/` | Centralized Prisma 7 data access (`prisma.ts`, `customer.repository.ts`, `session.repository.ts`, `address.repository.ts`, `catalogue.repository.ts`, `offer.repository.ts`, `support.repository.ts`, `booking.repository.ts`, `purchase.repository.ts`, `recurring-order.repository.ts`, `notification.repository.ts`, `custom-request.repository.ts`). |
| `src/validations/` | Strict Zod schemas (`common.schema.ts`, `auth.schema.ts`, `customer.schema.ts`, `address.schema.ts`, `maps.schema.ts`, `catalogue.schema.ts`, `booking.schema.ts`, `purchase.schema.ts`, `recurring-order.schema.ts`, `notification.schema.ts`, `custom-request.schema.ts`) preventing mass assignment. |
| `src/errors/` | Typed `AppError` hierarchy and `normalizeError` mapping to standard PRD error JSON. |
| `src/logging/` | Pino structured JSON logger with automatic redaction of tokens, secrets, and PII. |
| `src/config/` | `env.ts` (Zod-validated runtime config) and `constants.ts`. |

## Dependencies Added in Stage 3

- `google-auth-library` (`11.4.0`): Verifies Google ID token signatures against Google's JWKS, plus issuer, audience, and expiration claims.
- `jose` (`6.3.1`): Signs and verifies ZetaAssist HS256 JWT access tokens.

## Environment Variables (Auth & Customer)

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL 18 connection string |
| `JWT_ACCESS_SECRET` | Yes | Signing secret for ZetaAssist access JWTs (minimum 32 characters) |
| `JWT_ACCESS_TTL_SECONDS` | No (default `3600`) | Access token lifetime in seconds |
| `REFRESH_TOKEN_TTL_DAYS` | No (default `30`) | Refresh session lifetime in days |
| `GOOGLE_CLIENT_ID_WEB` | Web SSO | Google OAuth Client ID for Flutter Web |
| `GOOGLE_CLIENT_ID_ANDROID` | Android SSO | Google OAuth Client ID for Android |
| `GOOGLE_CLIENT_ID_IOS` | iOS SSO | Google OAuth Client ID for iOS |
| `CORS_ALLOWED_ORIGINS` | Web cookie refresh | Comma-separated allowed origins for CSRF validation |
| `API_DOCS_ENABLED` | No | Enables `/api/docs` and `/api/openapi.json` (default `true` in dev/test, `false` in prod/staging) |
| `RATE_LIMIT_AUTH_MAX` | No (default `20`) | Max auth requests per 60s window per IP (in-memory single-instance) |

## Error Handling & Testing Strategy

- All Route Handlers use `withApiHandler` / `withAuth`, normalizing `AppError`, `ZodError`, and unexpected errors into `{ success: false, error: { code, message, details } }` without leaking stack traces or database errors.
- Unit tests (`tests/unit/`) verify `GoogleAuthAdapter` error mapping and `jwt.ts` claim/signature validation.
- Integration tests (`tests/integration/auth-and-customer.test.ts`) run against PostgreSQL 18 with `AuthProvider` mocked at the integration boundary (`setAuthProviderForTests`).
