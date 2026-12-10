# API Reference – Authentication & Customer Profile (`/api/v1`)

All endpoints return the standard ZetaAssist JSON envelope (`{ success, data, message }` or `{ success: false, error: { code, message, details } }`) and include `X-Request-Id` and security headers.

---

## 1. `POST /api/v1/auth/google`
- **Auth:** Public (rate-limited: `RATE_LIMIT_AUTH_MAX` per 60s per IP)
- **Request Body:**
```json
{
  "idToken": "<GOOGLE_ID_TOKEN>",
  "platform": "android"
}
```
- `platform`: `"web" | "android" | "ios"`
- **Success (`200 OK`):**
  - For `android` / `ios`: returns `refreshToken` in JSON (`refreshTokenDelivery: "body"`).
  - For `web`: sets `HttpOnly` cookie `za_refresh_token` (`Path=/api/v1/auth`, `SameSite=Lax`, `Secure` in staging/prod) and returns `refreshTokenDelivery: "cookie"` without `refreshToken` in JSON.
```json
{
  "success": true,
  "data": {
    "customer": {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "name": "Priya Nair",
      "email": "priya@example.com",
      "mobile": null,
      "createdAt": "2026-12-09T12:00:00.000Z"
    },
    "accessToken": "<JWT_ACCESS_TOKEN>",
    "expiresIn": 3600,
    "refreshToken": "<OPAQUE_REFRESH_TOKEN>",
    "refreshTokenDelivery": "body"
  },
  "message": "Authenticated successfully"
}
```
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `409 ACCOUNT_IDENTITY_CONFLICT` (different Google subject matching an existing customer email), `429 RATE_LIMIT_EXCEEDED`, `503 EXTERNAL_SERVICE_UNAVAILABLE`.
- **DB Side Effects:** Upserts `Customer` (creating `NotificationSettings` on first login) and inserts `CustomerSession`.

---

## 2. `POST /api/v1/auth/refresh`
- **Auth:** Refresh token via JSON body `{ "refreshToken": "..." }` (mobile) or `za_refresh_token` `HttpOnly` cookie (web, requiring valid `Origin` or `Referer` matching `CORS_ALLOWED_ORIGINS`). Rate-limited.
- **Success (`200 OK`):** Atomically rotates `CustomerSession` (revokes previous row, creates new row) and returns a new `accessToken` (+ rotated `refreshToken` in body or `Set-Cookie`).
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED` (invalid, expired, sequentially reused, or concurrently raced token — reuse/race commits revocation of all active sessions for the customer), `403 FORBIDDEN` (missing/malformed/untrusted `Origin` or `Referer` on cookie request), `429 RATE_LIMIT_EXCEEDED`.

---

## 3. `POST /api/v1/auth/logout`
- **Auth:** `Authorization: Bearer <accessToken>` (and `Origin`/`Referer` CSRF validation if `za_refresh_token` cookie is present).
- **Success (`200 OK`):** Revokes current `CustomerSession`, clears `za_refresh_token` cookie with matching attributes, returns `data: null`.
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN` (untrusted cookie `Origin`/`Referer`).

---

## 4. `POST /api/v1/auth/logout-all`
- **Auth:** `Authorization: Bearer <accessToken>` (and `Origin`/`Referer` CSRF validation if `za_refresh_token` cookie is present).
- **Success (`200 OK`):** Revokes all active `CustomerSession` rows for the customer, clears `za_refresh_token` cookie with matching attributes, returns `{ "revokedCount": 2 }`.
- **Errors:** `401 UNAUTHORIZED`, `403 FORBIDDEN` (untrusted cookie `Origin`/`Referer`).

---

## 5. `GET /api/v1/auth/session`
- **Auth:** `Authorization: Bearer <accessToken>`
- **Success (`200 OK`):** Returns `{ "sessionId", "customerId", "createdAt", "expiresAt" }`.
- **Errors:** `401 UNAUTHORIZED`.

---

## 6. `GET /api/v1/customers/me`
- **Auth:** `Authorization: Bearer <accessToken>`
- **Success (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "name": "Priya Nair",
    "email": "priya@example.com",
    "mobile": "9876543210",
    "status": "ACTIVE",
    "createdAt": "2026-12-09T12:00:00.000Z",
    "updatedAt": "2026-12-09T12:05:00.000Z"
  },
  "message": "Customer profile retrieved successfully"
}
```
- **Errors:** `401 UNAUTHORIZED`, `404 NOT_FOUND`.

---

## 7. `PATCH /api/v1/customers/me`
- **Auth:** `Authorization: Bearer <accessToken>`
- **Request Body:** `{ "name"?: string, "mobile"?: string }` (at least one required; unknown/protected keys rejected).
- **Success (`200 OK`):** Returns updated `CustomerProfileDto`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`.

---

## 8. `DELETE /api/v1/customers/me`
- **Auth:** `Authorization: Bearer <accessToken>`
- **Request Body:** `{ "confirmation": true }`
- **Success (`200 OK`):** Soft-deletes and anonymizes `Customer`, revokes all `CustomerSession` rows, clears `za_refresh_token` cookie, preserves historical transaction records.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`.
