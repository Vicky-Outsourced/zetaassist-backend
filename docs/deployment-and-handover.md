# Deployment, Production Readiness & Developer Handover

## 1. Target VPS Architecture

- **Compute & Storage:** 2 CPU cores, 8 GB RAM, 100 GB SSD.
- **Runtime:** Node.js 24 LTS, Next.js 16 App Router (`output: "standalone"`), PostgreSQL 18 (`postgres:18-alpine`), local `imgproxy` (`darthsim/imgproxy:v3`), Nginx reverse proxy with HTTPS.
- **Network Isolation:** `postgres` and `imgproxy` bind only to the private `zetaassist_internal` Docker network (`docker/docker-compose.prod.yml`). Only `backend` binds `127.0.0.1:3000` for Nginx.
- **Persistent Volumes:** `zetaassist_pg_data` (`/var/lib/postgresql`), `zetaassist_storage_public`, `zetaassist_storage_private`.

---

## 2. Environment Variable Specification

| Variable | Required | Example | Environments | Purpose |
|---|---|---|---|---|
| `NODE_ENV` | Yes | `production` | All | Runtime mode (`development`, `staging`, `production`, `test`) |
| `APP_URL` | Yes | `https://api.example.com` | All | Base server URL for OpenAPI and app metadata |
| `LOG_LEVEL` | No (`info`) | `info` | All | Pino log level (`fatal`..`silent`) |
| `CORS_ALLOWED_ORIGINS` | Web | `https://app.example.com` | All | Comma-separated credentialed CORS & CSRF origins |
| `DATABASE_URL` | Prod Yes | `postgresql://user:pass@postgres:5432/zetaassist?schema=public` | All | PostgreSQL 18 connection string (mandatory in `production`) |
| `JWT_ACCESS_SECRET` | Prod Yes | `<32+ char random hex>` | All | HS256 JWT signing secret (mandatory >= 32 chars in `production`) |
| `JWT_ACCESS_TTL_SECONDS` | No (`3600`) | `3600` | All | Access token TTL in seconds |
| `REFRESH_TOKEN_TTL_DAYS` | No (`30`) | `30` | All | Refresh session TTL in days |
| `GOOGLE_CLIENT_ID_WEB` | Web SSO | `<id>.apps.googleusercontent.com` | All | Google OAuth audience for Flutter Web |
| `GOOGLE_CLIENT_ID_ANDROID` | Android SSO | `<id>.apps.googleusercontent.com` | All | Google OAuth audience for Android |
| `GOOGLE_CLIENT_ID_IOS` | iOS SSO | `<id>.apps.googleusercontent.com` | All | Google OAuth audience for iOS |
| `GEOAPIFY_API_KEY` | No | `<geoapify-key>` | All | Optional geocoding/autocomplete (manual entry works without it) |
| `IMGPROXY_BASE_URL` | No | `http://imgproxy:8080` | All | Optional imgproxy base URL |
| `IMGPROXY_KEY` | No | `<hex-key>` | Prod | imgproxy HMAC signing key |
| `IMGPROXY_SALT` | No | `<hex-salt>` | Prod | imgproxy HMAC salt |
| `STORAGE_ROOT_PATH` | No (`./storage`) | `/app/storage` | All | Root directory for `public/` and `private/` local assets |
| `RATE_LIMIT_AUTH_MAX` | No (`20`) | `20` | All | Max auth requests per 60s per IP (in-memory, single-instance) |
| `API_DOCS_ENABLED` | No | `false` | All | Enables `/api/docs` & `/api/openapi.json` (defaults `true` in dev/test, `false` in prod/staging) |

---

## 3. Production Deployment, Migrations & Backups

### 3.1 Build & Deploy
1. Copy `.env.example` to `.env` and populate all production secrets. Keep `API_DOCS_ENABLED=false` unless intentionally exposing Swagger UI.
2. Start PostgreSQL and build the production stack:
   ```bash
   docker compose -f docker/docker-compose.prod.yml up -d postgres
   ```
3. Apply Prisma migrations safely (never run `prisma migrate reset` or `db push` in production):
   ```bash
   pnpm db:migrate:deploy
   ```
4. Seed initial reference/catalogue data only on a fresh initial setup:
   ```bash
   pnpm db:seed
   ```
5. Build and start the backend and `imgproxy`:
   ```bash
   docker compose -f docker/docker-compose.prod.yml up -d --build backend imgproxy
   ```
6. Verify liveness and database readiness:
   ```bash
   curl -fsS http://127.0.0.1:3000/api/v1/health
   curl -fsS http://127.0.0.1:3000/api/v1/health/ready
   ```

### 3.2 Nginx & HTTPS
Use [docker/nginx/zetaassist.conf](../docker/nginx/zetaassist.conf) as the reverse proxy template:
- Terminates TLS 1.2/1.3 (e.g., Let's Encrypt / Certbot renewal).
- Forwards `Host`, `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto`, and `X-Request-Id`.
- Sets `client_max_body_size 10m` and 60s proxy timeouts.
- Ensures `Secure` refresh cookies work over HTTPS.

### 3.3 Backups & Restore
- **Backup (off-host recommended):**
  ```bash
  docker exec zetaassist-postgres pg_dump -U zetaassist -Fc zetaassist > zetaassist_$(date +%F).dump
  ```
- **Restore:**
  ```bash
  docker exec -i zetaassist-postgres pg_restore -U zetaassist -d zetaassist --clean --if-exists < zetaassist_YYYY-MM-DD.dump
  ```
- Back up `/app/storage/public` and `/app/storage/private` volumes alongside PostgreSQL dumps.

---

## 4. Operational Readiness & Known Limitations

- **Health Checks:** `GET /api/v1/health` (process liveness) and `GET /api/v1/health/ready` (`SELECT 1` DB readiness, returning `503` without DB details on failure).
- **Logging:** Structured JSON via Pino (`src/logging/logger.ts`) with `X-Request-Id` correlation and automatic redaction of tokens, secrets, and PII. Inspect Docker logs with:
  ```bash
  docker compose -f docker/docker-compose.prod.yml logs -f --tail=200 backend
  ```
- **Rate Limiter Limitation:** `src/middleware/rate-limit.ts` uses an in-memory per-process store (`RATE_LIMIT_AUTH_MAX`). Horizontal scaling across multiple backend instances requires replacing it with shared storage (e.g., Redis) in a future phase.
- **Notification Deduplication Limitation:** `NotificationService.createNotification(..., { deduplicate: true })` uses a `findFirst` check before `create` inside the caller's transaction. Sequential retries and `FOR UPDATE`-locked flows (`generateDeliveriesForSchedule`) are deduplicated, whereas simultaneous concurrent retries outside a lock could insert duplicate rows without a DB unique constraint.

---

## 5. Developer Handover Guide

- **Request Flow:** `app/api/v1/**/route.ts` (thin handler wrapped in `withApiHandler` or `withAuth`) -> `src/validations/*.schema.ts` (strict Zod `.strict()`) -> `src/services/*.service.ts` (all business rules & `prisma.$transaction`) -> `src/repositories/*.repository.ts` (Prisma 7 data access enforcing `customerId` ownership).
- **Adding a New Endpoint:**
  1. Add Zod schemas in `src/validations/`.
  2. Add repository queries in `src/repositories/` accepting `tx` where transactional.
  3. Implement business logic in `src/services/`.
  4. Add thin `route.ts` under `app/api/v1/` exporting `OPTIONS` from `@/middleware/cors`.
  5. Register the route in `src/openapi/spec.ts` using the Zod schema (`tests/unit/openapi-and-readiness.test.ts` fails automatically if any `/api/v1` operation is missing from OpenAPI!).
  6. Add unit and PostgreSQL integration tests under `tests/unit/` and `tests/integration/`.
- **Third-Party Integrations:** Keep provider-specific code behind interfaces in `src/integrations/` (`auth/`, `maps/`, `images/`, `storage/`).
- **Database Changes:** Never edit applied migrations. Update `prisma/schema.prisma`, run `pnpm db:validate`, generate a new migration, and verify against PostgreSQL 18.
