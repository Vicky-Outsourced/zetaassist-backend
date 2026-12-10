# ZetaAssist Backend

Proprietary backend API and service layer for the **ZetaAssist Customer Portal**, owned by **Zetapod Labs**.

---

## 1. Application Overview

- **Application Name:** `zetaassist-backend`
- **Purpose:** Provides the versioned REST API (`/api/v1/*`), authentication/session lifecycle, business rules, and PostgreSQL persistence for ZetaAssist.
- **Responsibilities:**
  - Customer authentication via Google SSO (`google-auth-library`) and ZetaAssist HS256 JWTs + rotating refresh tokens.
  - Customer profile, soft-deletion/anonymization, and address management (with optional Geoapify geocoding/autocomplete).
  - Public service & product catalogues, homepage discovery, search, banners, offers, FAQs, and support configuration.
  - Service bookings (`ZA-BK`), individual product purchases (`ZA-PU`) with perishable 8:30 PM IST cutoff rules, and recurring product orders.
  - In-app notifications, notification preferences, and "Get Anything Done" custom requests (`ZA-CR`).
  - Signed/insecure `imgproxy` URL generation and local public/private asset storage.
  - OpenAPI 3.1 spec generation (`/api/openapi.json`) and Swagger UI (`/api/docs`).
- **Relationship with ZetaAssist:** Core API server consumed by the `customer` Flutter application and future `admin` application.
- **Main Technologies:** Node.js 24 LTS, Next.js 16.5.1 (App Router, `output: "standalone"`), TypeScript 5.8, Prisma 7.10 (`@prisma/adapter-pg`), PostgreSQL 18, `imgproxy` v3, Zod, Pino, Jose, Vitest, ESLint, Prettier.

---

## 2. Architecture

Request flow follows a layered architecture:

`app/api/v1/**/route.ts` -> `src/middleware/` (`withApiHandler` / `withAuth`) -> `src/validations/*.schema.ts` -> `src/services/*.service.ts` -> `src/repositories/*.repository.ts` -> PostgreSQL 18 (via Prisma 7).

### Directory Structure

| Path | Purpose |
|---|---|
| `app/api/v1/**` | Thin Next.js App Router route handlers (including `health/` and `health/ready/`) |
| `app/api/docs/` & `app/api/openapi.json/` | Swagger UI and OpenAPI 3.1 JSON endpoints |
| `src/auth/` | JWT signing/verification (`jose`), CSPRNG refresh tokens, `HttpOnly` cookie & CSRF helpers |
| `src/config/` | Zod-validated runtime environment (`env.ts`) and domain constants (`constants.ts`) |
| `src/domain/` | Pure domain helpers (e.g., INR arithmetic, cutoff/schedule logic) |
| `src/errors/` | Typed `AppError` hierarchy and `normalizeError` mapper |
| `src/integrations/` | Pluggable adapters behind interfaces: `auth/` (Google), `maps/` (Geoapify), `images/` (`imgproxy`), `storage/` (local FS) |
| `src/logging/` | Pino structured JSON logger with automatic PII/secret redaction |
| `src/middleware/` | `withApiHandler`, `withAuth`, credentialed CORS (`cors.ts`), and in-memory auth rate limiter |
| `src/openapi/` | OpenAPI 3.1 spec builder generated from Zod schemas |
| `src/repositories/` | Centralized Prisma 7 data access enforcing `customerId` ownership |
| `src/services/` | Transactional business logic (`prisma.$transaction`) |
| `src/validations/` | Strict Zod `.strict()` request schemas |
| `prisma/` | `schema.prisma`, SQL migrations (`migrations/`), and `seed.ts` |
| `docker/` | Local (`docker-compose.yml`), production (`docker-compose.prod.yml`), and Nginx (`nginx/zetaassist.conf`) configs |
| `tests/` | `unit/` and `integration/` Vitest test suites |
| `docs/` | Detailed API contracts and architecture docs (see [docs/README.md](./docs/README.md)) |

### Authentication & Authorization Model

- **Login:** Clients send a Google ID token and `platform` (`web` | `android` | `ios`) to `POST /api/v1/auth/google`.
- **Access Tokens:** Short-lived HS256 JWTs (`JWT_ACCESS_TTL_SECONDS`, default `3600`s) sent as `Authorization: Bearer <token>`.
- **Refresh Tokens:** 48-byte CSPRNG tokens stored as SHA-256 hashes in `CustomerSession` with rotation and reuse detection. Delivered via `HttpOnly` `SameSite=Lax` cookie (`za_refresh_token`) on Web (with `Origin`/`Referer` CSRF validation against `CORS_ALLOWED_ORIGINS`) or JSON body on Android/iOS.

---

## 3. Prerequisites

- **Node.js:** `24` LTS (`.nvmrc` specifies `24`; `package.json` requires `>=24.0.0`)
- **Package Manager:** `pnpm` `>=10.0.0` (Dockerfile uses `pnpm@10.33.2`)
- **Database & Media:** Docker & Docker Compose (for PostgreSQL 18 `postgres:18-alpine` and `darthsim/imgproxy:v3`), or a local PostgreSQL 18 instance
- **External Credentials (Optional for local dev):**
  - Google OAuth Client IDs (`GOOGLE_CLIENT_ID_WEB`, `GOOGLE_CLIENT_ID_ANDROID`, `GOOGLE_CLIENT_ID_IOS`) for live Google SSO verification
  - Geoapify API key (`GEOAPIFY_API_KEY`) for live geocoding/autocomplete (manual address entry works without it)

---

## 4. Local Development Setup

All commands below assume your working directory is `backend/`:

```bash
cd backend
```

1. **Clone the repository** (when a remote is configured):
   ```bash
   git clone <backend-repo-url> backend
   cd backend
   ```

2. **Install dependencies:**
   ```bash
   pnpm install --frozen-lockfile
   ```

3. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Edit `.env` and set at minimum `JWT_ACCESS_SECRET` (32+ characters) and `DATABASE_URL` if not using the default Docker Compose database.

4. **Start local infrastructure (PostgreSQL 18 and optional `imgproxy`):**
   ```bash
   docker compose -f docker/docker-compose.yml up -d
   ```
   *(To start only PostgreSQL: `docker compose -f docker/docker-compose.yml up -d postgres`.)*

5. **Generate Prisma client and apply database migrations:**
   ```bash
   pnpm db:generate
   pnpm db:migrate:deploy
   ```

6. **Seed initial reference and catalogue data:**
   ```bash
   pnpm db:seed
   ```

7. **Start the development server:**
   ```bash
   pnpm dev
   ```

8. **Access the application:**
   - API base: `http://localhost:3000/api/v1`
   - Liveness check: `http://localhost:3000/api/v1/health`
   - Readiness check: `http://localhost:3000/api/v1/health/ready`
   - Swagger UI (enabled by default in `development`): `http://localhost:3000/api/docs`
   - OpenAPI 3.1 JSON: `http://localhost:3000/api/openapi.json`

9. **Run tests:**
   ```bash
   pnpm test
   ```
   *(Integration tests in `tests/integration/` require a running PostgreSQL 18 instance configured via `DATABASE_URL`.)*

10. **Run lint and type checks:**
    ```bash
    pnpm typecheck
    pnpm lint
    ```

11. **Build the application:**
    ```bash
    pnpm build
    ```

---

## 5. Environment Configuration

Configuration is validated at startup by `src/config/env.ts` using Zod. Copy `.env.example` to `.env` for local use—never commit `.env` or real secrets.

| Variable | Dev | Staging / Prod | Default / Notes |
|---|---|---|---|
| `NODE_ENV` | `development` | `staging` / `production` | `development` |
| `APP_URL` | `http://localhost:3000` | Public HTTPS API URL | `http://localhost:3000` |
| `LOG_LEVEL` | `info` | `info` | `fatal`..`silent` |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:8080` | Comma-separated client origins | Required for Web cookie refresh & CSRF checks |
| `DATABASE_URL` | Local Postgres URL | **Mandatory in `production`** | PostgreSQL 18 connection string |
| `JWT_ACCESS_SECRET` | 32+ char dev secret | **Mandatory in `production`** (>= 32 chars) | HS256 signing secret |
| `JWT_ACCESS_TTL_SECONDS` | `3600` | `3600` | Access token TTL in seconds |
| `REFRESH_TOKEN_TTL_DAYS` | `30` | `30` | Refresh session TTL in days |
| `GOOGLE_CLIENT_ID_WEB` | Optional | Required for Web SSO | Google OAuth Web Client ID |
| `GOOGLE_CLIENT_ID_ANDROID` | Optional | Required for Android SSO | Google OAuth Android Client ID |
| `GOOGLE_CLIENT_ID_IOS` | Optional | Required for iOS SSO | Google OAuth iOS Client ID |
| `GEOAPIFY_API_KEY` | Optional | Optional | Manual address entry works without it |
| `IMGPROXY_BASE_URL` | `http://localhost:8080` | `http://imgproxy:8080` | Optional; backend starts even if unavailable |
| `IMGPROXY_KEY` | Optional | Required in `prod` compose | Hex HMAC key for `imgproxy` |
| `IMGPROXY_SALT` | Optional | Required in `prod` compose | Hex HMAC salt for `imgproxy` |
| `STORAGE_ROOT_PATH` | `./storage` | `/app/storage` | Root for `public/` and `private/` local assets |
| `RATE_LIMIT_AUTH_MAX` | `20` | `20` | Max auth requests per 60s per IP (in-memory) |
| `API_DOCS_ENABLED` | `true` (default) | `false` (default) | Set `"true"` to expose `/api/docs` in staging/prod |

In `docker/docker-compose.prod.yml`, `POSTGRES_PASSWORD`, `IMGPROXY_KEY`, and `IMGPROXY_SALT` are required environment variables for Docker Compose interpolation.

---

## 6. Staging Deployment

There is no separate staging Compose file or automated CI/CD pipeline in this repository yet. Staging uses the same containerized build and operational steps as production (`Dockerfile` and `docker/docker-compose.prod.yml`) with staging-specific environment values:

1. **Provision host & Docker:** Linux host with Docker Engine and Docker Compose plugin.
2. **Configure environment (manual):** Create `.env` from `.env.example` with `NODE_ENV=staging`, staging `APP_URL`, `CORS_ALLOWED_ORIGINS`, `DATABASE_URL`, `JWT_ACCESS_SECRET`, `POSTGRES_PASSWORD`, `IMGPROXY_KEY`, `IMGPROXY_SALT`, and optionally `API_DOCS_ENABLED=true` if Swagger UI is needed for QA.
3. **Start PostgreSQL (working directory `backend/`):**
   ```bash
   docker compose -f docker/docker-compose.prod.yml up -d postgres
   ```
4. **Run Prisma migrations & initial seed (manual):**
   ```bash
   pnpm db:migrate:deploy
   # Only on initial empty database:
   pnpm db:seed
   ```
5. **Build and start `backend` and `imgproxy`:**
   ```bash
   docker compose -f docker/docker-compose.prod.yml up -d --build backend imgproxy
   ```
6. **Verify health & logs:**
   ```bash
   curl -fsS http://127.0.0.1:3000/api/v1/health
   curl -fsS http://127.0.0.1:3000/api/v1/health/ready
   docker compose -f docker/docker-compose.prod.yml logs -f --tail=200 backend
   ```
7. **Rollback:** Restore the pre-migration PostgreSQL dump (`pg_restore`) and redeploy the previous container image/commit.

---

## 7. Production Deployment

See [docs/deployment-and-handover.md](./docs/deployment-and-handover.md) for the full VPS specification.

- **Runtime & Build:** `Dockerfile` uses `node:24-alpine`, `pnpm@10.33.2`, runs `pnpm db:generate` and `pnpm build` (Next.js standalone output), and runs as non-root user `nextjs` on port `3000`.
- **Network Isolation:** `docker/docker-compose.prod.yml` isolates `postgres` (`postgres:18-alpine`) and `imgproxy` (`darthsim/imgproxy:v3`) on `zetaassist_internal`. Only `backend` binds `127.0.0.1:3000` for Nginx.
- **Persistent Volumes:** `zetaassist_pg_data`, `zetaassist_storage_public`, `zetaassist_storage_private`.
- **Reverse Proxy & HTTPS (manual):** Configure Nginx using [docker/nginx/zetaassist.conf](./docker/nginx/zetaassist.conf) with TLS 1.2/1.3 certificates (e.g., Let's Encrypt) and replace `<your-api-domain>` placeholders.
- **Deploy Steps (working directory `backend/`):**
  ```bash
  docker compose -f docker/docker-compose.prod.yml up -d postgres
  pnpm db:migrate:deploy
  docker compose -f docker/docker-compose.prod.yml up -d --build backend imgproxy
  curl -fsS http://127.0.0.1:3000/api/v1/health
  curl -fsS http://127.0.0.1:3000/api/v1/health/ready
  ```
- **Backups & Restoration:**
  ```bash
  # Backup
  docker exec zetaassist-postgres pg_dump -U zetaassist -Fc zetaassist > zetaassist_$(date +%F).dump

  # Restore
  docker exec -i zetaassist-postgres pg_restore -U zetaassist -d zetaassist --clean --if-exists < zetaassist_YYYY-MM-DD.dump
  ```
  Also back up the `zetaassist_storage_public` and `zetaassist_storage_private` Docker volumes.

---

## 8. Testing and Quality Checks

Run from `backend/`:

```bash
pnpm db:validate     # Validate prisma/schema.prisma
pnpm typecheck       # TypeScript strict check (tsc --noEmit)
pnpm lint            # ESLint (Next.js + TypeScript rules)
pnpm format:check    # Prettier formatting check
pnpm test            # Vitest unit + integration tests
pnpm build           # Production Next.js standalone build
```

---

## 9. Repository Conventions

- **Package Manager:** Always use `pnpm` (`pnpm-lock.yaml` is committed).
- **Database Migrations:** Never edit applied migrations in `prisma/migrations/`. Update `prisma/schema.prisma`, validate with `pnpm db:validate`, and generate a new migration.
- **OpenAPI Sync:** Every `/api/v1` route must be registered in `src/openapi/spec.ts` (enforced by `tests/unit/openapi-and-readiness.test.ts`).
- **Environment Files:** Never commit `.env` or `.env.*`; keep `.env.example` updated when adding variables.
- **Generated Files:** `.next/`, `src/generated/`, `coverage/`, and `storage/` are excluded by `.gitignore`.
- **Branching & Commits (Recommended):** Use short-lived feature/fix branches and clear imperative commit messages.

---

## 10. Troubleshooting

- **`pnpm db:migrate:deploy` or integration tests fail to connect:** Ensure Docker PostgreSQL is running (`docker compose -f docker/docker-compose.yml up -d postgres`) and `DATABASE_URL` in `.env` matches (`postgresql://zetaassist:zetaassist_dev_password@localhost:5432/zetaassist?schema=public`).
- **`PrismaClient` import or type errors after schema changes:** Run `pnpm db:generate` to regenerate `src/generated/`.
- **`NODE_ENV=production` startup error:** Ensure `DATABASE_URL` and `JWT_ACCESS_SECRET` (minimum 32 characters) are set.
- **`imgproxy` unavailable locally:** The backend is designed to start cleanly without `imgproxy` and fall back gracefully.

---

## 11. Related Repositories

- **Customer Application:** `../customer/` — Customer-facing Flutter application (Web, Android, iOS); currently a placeholder repository awaiting initial scaffolding. Consumes `/api/v1/*` per [docs/flutter-integration.md](./docs/flutter-integration.md).
- **Admin Application:** `../admin/` — Future internal operational portal; currently a placeholder repository (out of scope for the initial release).

---

## Licensing & Third-Party Notices

This repository is proprietary software owned by **Zetapod Labs**. See [LICENSE](./LICENSE) for full terms.

Third-party open-source dependencies (including Next.js, React, Prisma, PostgreSQL, `imgproxy`, Zod, Jose, Pino, `google-auth-library`, Luxon, Vitest, ESLint, and Prettier) are governed by their respective licenses.
