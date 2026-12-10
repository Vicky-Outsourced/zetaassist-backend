# Authentication Architecture

ZetaAssist uses **Google Single Sign-On (SSO)** strictly as an identity-establishment mechanism, paired with **ZetaAssist-managed JWT access tokens** and **database-backed rotating refresh tokens** (`CustomerSession`).

---

## 1. Google Identity Verification (`GoogleAuthAdapter`)

`src/integrations/auth/google-auth.adapter.ts` implements the provider-agnostic `AuthProvider` interface using `google-auth-library` (`OAuth2Client.verifyIdToken`).

For every `POST /api/v1/auth/google` request:
1. Selects the expected Google OAuth Client ID based on `platform` (`web` -> `GOOGLE_CLIENT_ID_WEB`, `android` -> `GOOGLE_CLIENT_ID_ANDROID`, `ios` -> `GOOGLE_CLIENT_ID_IOS`).
2. Verifies the RS256 signature against Google's public signing keys and validates `aud`.
3. Validates `iss` is `https://accounts.google.com` or `accounts.google.com`.
4. Validates `exp` is in the future and `iat` is not further than 300 seconds in the future.
5. Requires non-empty `sub` (Google subject ID), non-empty `email`, and `email_verified === true`.
6. Maps network/JWKS fetch failures to `503 ExternalServiceError` and invalid/expired tokens to `401 UnauthorizedError`.

---

## 2. Customer Lookup & First-Time Creation

Inside a single `prisma.$transaction` (`AuthService.loginWithGoogle`):
1. Queries `Customer` by `googleSubjectId` (`sub`) — **never** by `email`, preventing silent account takeover if another Google identity shares an email. If a different `googleSubjectId` attempts to register with an already-owned `email`, PostgreSQL rejects the insert (`P2002`) and `AuthService` returns `409 Conflict` (`ACCOUNT_IDENTITY_CONFLICT`) without leaking existing account details.
2. If found and `deletedAt !== null`, rejects login (`403 Forbidden`).
3. If not found, creates a new `Customer` with an independent internal UUID (`id`), read-only `email`, `name`, `googleSubjectId`, and `NotificationSettings` (all 6 preferences defaulting to `true`).
4. Creates a new `CustomerSession` row storing only the SHA-256 hash (`refreshTokenHash`) of a 48-byte CSPRNG refresh token.

---

## 3. ZetaAssist Access Tokens & Protected Middleware (`withAuth`)

- **Signing (`src/auth/jwt.ts`):** HS256 JWT signed with `JWT_ACCESS_SECRET` containing only `sub` (`customerId`), `sid` (`sessionId`), `iss` (`zetaassist-api`), `aud` (`zetaassist-customer`), `iat`, and `exp` (`JWT_ACCESS_TTL_SECONDS`, default 3600s). No PII is placed in the JWT payload.
- **Verification (`src/middleware/with-auth.ts`):** Every protected endpoint extracts `Authorization: Bearer <token>`, verifies the JWT signature and claims, and queries `CustomerSession` (`id = sid`, `customerId = sub`, `revokedAt IS NULL`, `expiresAt > now`, `customer.deletedAt IS NULL`). Revoked or deleted sessions are rejected immediately with `401 Unauthorized`.

---

## 4. Refresh-Token Rotation & Reuse Detection

```text
Client                    POST /api/v1/auth/refresh                 PostgreSQL (CustomerSession)
  │                                  │                                          │
  │── refreshToken (cookie/body) ───>│                                          │
  │                                  │── findByRefreshTokenHash(sha256) ───────>│
  │                                  │<─ session (with customer) ───────────────│
  │                                  │                                          │
  │                    [If revokedAt != null: REUSE DETECTED]                   │
  │                                  │── revokeAllActiveSessionsForCustomer ───>│
  │<── 401 Unauthorized ─────────────│                                          │
  │                                  │                                          │
  │                    [If valid & unexpired]                                   │
  │                                  │── TX: revoke old row + insert new row ──>│
  │<── 200 OK (new access + refresh)─│                                          │
```

- Every `POST /api/v1/auth/refresh` revokes the presented `CustomerSession` row (`WHERE id = ? AND revoked_at IS NULL`) and inserts a new `CustomerSession` row inside `prisma.$transaction`.
- **Sequential reuse detection:** If a previously rotated or revoked refresh token is presented (`revokedAt !== null`), `AuthService` revokes **all active sessions** for that customer and returns `401 Unauthorized`.
- **Concurrent rotation race handling:** Under concurrent refresh requests for the same token, PostgreSQL row-level locking ensures only one request achieves `revokedCount === 1`. The losing request exits the transaction cleanly with `{ rotated: false }` (no rollback of security actions) and commits `revokeAllActiveSessionsForCustomer` outside the transaction before throwing `401 Unauthorized`, invalidating even the winning thread's newly created chain.

---

## 5. Browser Cookie, CSRF & CORS Security

- **Browser Refresh Cookies:** For `platform === "web"`, `za_refresh_token` is set with `HttpOnly`, `SameSite=Lax`, `Path=/api/v1/auth`, and `Secure` (in staging/production). Cookie clearing uses identical attributes (`maxAge: 0`).
- **Origin / Referer CSRF Guard:** Cookie-authenticated `POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`, and `POST /api/v1/auth/logout-all` validate `Origin` against `CORS_ALLOWED_ORIGINS` (rejecting malformed or untrusted origins). When `Origin` is absent, `Referer` is validated against `CORS_ALLOWED_ORIGINS`; requests lacking both are rejected with `403 Forbidden`.
- **CORS:** `withApiHandler` and `OPTIONS` preflight handlers emit `Access-Control-Allow-Origin: <exact origin>`, `Access-Control-Allow-Credentials: true`, and `Vary: Origin` strictly for origins listed in `CORS_ALLOWED_ORIGINS` (never wildcard `*`). Mobile clients (`android`, `ios`) use JSON body tokens and do not depend on cookies or browser CSRF headers.

---

## 5. Logout & Session Lifecycle

- `POST /api/v1/auth/logout`: Revokes the current session (`auth.sessionId`) and clears the `za_refresh_token` cookie.
- `POST /api/v1/auth/logout-all`: Revokes all active sessions for `auth.customerId` and clears the `za_refresh_token` cookie.
- `GET /api/v1/auth/session`: Returns `sessionId`, `customerId`, `createdAt`, and `expiresAt` for the active session.
