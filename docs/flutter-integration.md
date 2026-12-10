# Flutter Integration Guide – Auth & Customer Profile

This guide describes how Flutter (Web, Android, and iOS) integrates with the ZetaAssist `/api/v1/auth/*` and `/api/v1/customers/me` endpoints.

---

## 1. Obtaining a Google ID Token in Flutter

- Use the official `google_sign_in` package configured with the platform-appropriate OAuth Client IDs:
  - **Android:** `GOOGLE_CLIENT_ID_ANDROID` (note: if `google_sign_in` uses `serverClientId`, the resulting `idToken` carries that client ID as its `aud` claim, so `GOOGLE_CLIENT_ID_ANDROID` must match the `aud` claim emitted by the configured Google client).
  - **iOS:** `GOOGLE_CLIENT_ID_IOS`.
  - **Web:** `GOOGLE_CLIENT_ID_WEB`.
- Extract `googleAuth.idToken` from `GoogleSignInAccount.authentication` and send it to `POST /api/v1/auth/google` with `"platform": "android" | "ios" | "web"`.

---

## 2. Token Storage & Refresh Strategy by Platform

### Android & iOS
- Store `accessToken` in memory (and/or `FlutterSecureStorage`).
- Store `refreshToken` (returned in `data.refreshToken` when `refreshTokenDelivery == "body"`) exclusively in `FlutterSecureStorage` (Keychain on iOS, EncryptedSharedPreferences/Keystore on Android).
- On `401 Unauthorized` from a protected API:
  1. Call `POST /api/v1/auth/refresh` with `{ "refreshToken": "<stored_token>" }`.
  2. Save **both** the new `accessToken` and the newly rotated `refreshToken` (the old refresh token is immediately invalidated).
  3. If refresh fails with `401`, clear local storage and redirect the user to Google Sign-In.

### Flutter Web
- Keep `accessToken` **in memory only** (never `localStorage` or `sessionStorage`).
- The backend sets the refresh token inside an `HttpOnly`, `SameSite=Lax` cookie (`za_refresh_token` scoped to `/api/v1/auth`) and omits `refreshToken` from the JSON response (`refreshTokenDelivery == "cookie"`).
- Configure the HTTP client (e.g., `dio` / `BrowserClient`) with `withCredentials = true` for `/api/v1/auth/refresh`, `/api/v1/auth/logout`, `/api/v1/auth/logout-all`, and `/api/v1/customers/me` (on `DELETE`).
- Ensure the Web origin is listed in `CORS_ALLOWED_ORIGINS` (or served same-origin behind Nginx reverse proxy). The backend emits `Access-Control-Allow-Origin` and `Access-Control-Allow-Credentials: true` for allowed origins and handles `OPTIONS` preflight requests.
- On `POST /api/v1/auth/refresh`, send an **empty body**; the browser automatically attaches `za_refresh_token` and `Origin`/`Referer`, which the backend validates against `CORS_ALLOWED_ORIGINS`.

---

## 3. Authenticated Requests & Logout

- Send `Authorization: Bearer <accessToken>` on all protected endpoints (`/api/v1/auth/session`, `/api/v1/auth/logout`, `/api/v1/auth/logout-all`, `/api/v1/customers/me`).
- **Logout:** Call `POST /api/v1/auth/logout` (or `/logout-all`), then clear in-memory `accessToken` and `FlutterSecureStorage` on mobile.
- **Account Deletion:** Prompt for explicit user confirmation, call `DELETE /api/v1/customers/me` with `{ "confirmation": true }`, clear local tokens, and return to the signed-out state.

---

## 4. Address Management & Optional Maps Integration

- **Address CRUD:** Use `/api/v1/customers/me/addresses` (with `Authorization: Bearer <accessToken>`). Always send a map pin (`latitude`, `longitude`) alongside `fullAddress`.
- **Reverse Geocoding & Autocomplete:** Call `GET /api/v1/maps/reverse-geocode` and `GET /api/v1/maps/autocomplete` instead of embedding `GEOAPIFY_API_KEY` in the Flutter app. Display the returned `attribution` string on map/search UIs.
- **Manual Fallback:** If the maps endpoints return `503 EXTERNAL_SERVICE_UNAVAILABLE`, allow the customer to type `fullAddress` manually while keeping their selected map pin coordinates.

---

## 5. Public Discovery, Catalogues, Offers & Support

- **Public Access:** `GET /api/v1/home`, `/search`, `/service-categories`, `/services/*`, `/product-categories/*`, `/products/*`, `/banners`, `/offers/*`, and `/support/*` do not require an `Authorization` header.
- **Out-of-Stock Products:** Render products with `outOfStock: true` (`isAvailable: false`) using an *Out of Stock* label and disable the *Buy Now* CTA.
- **Support Deep Links:** Use `phoneNumber` (`tel:`) and `whatsappNumber` (`https://wa.me/...`) from `GET /api/v1/support/config`, appending booking/purchase references when launched from transaction details.

---

## 6. Service Bookings

- **Pre-Booking Mobile Check:** Ensure `customer.mobile` is non-null (prompt via `PATCH /api/v1/customers/me` if missing) before calling `POST /api/v1/bookings`.
- **Booking History:** Use `GET /api/v1/bookings?group=upcoming` and `?group=past`. Display `cancellationRequest.status == "PENDING"` as *Cancellation Requested* while keeping the booking in Upcoming until internally approved.

---

## 7. Product Purchases (Buy Now) & Perishable Delivery

- **Pre-Purchase Checks:** Ensure `customer.mobile` is non-null and `product.isAvailable == true`.
- **Delivery Options:** Call `GET /api/v1/products/{productId}/delivery-options?date=YYYY-MM-DD` to render `eligibleSlots` (`06:00`–`20:00`) for perishable products and respect `earliestDeliveryDate` after the 8:30 PM IST cutoff.
- **No Cart / Offline Payment:** Each Buy Now action calls `POST /api/v1/purchases` directly and displays the returned `ZA-PU` reference and `totalAmount` (INR).

---

## 8. Recurring Product Orders

- **Eligibility:** Check `product.recurringEnabled` and `GET /api/v1/products/{productId}/recurring-options` before displaying recurring controls.
- **Schedule Configuration:** Require both `startDate` and `endDate`. For `monthly`, allow selecting multiple dates (`1`–`31`). For perishable products, require `deliverySlot` (`06:00`–`20:00`).
- **Management:** Use `/api/v1/recurring-orders/{id}/pause`, `/resume`, `/cancellation-requests`, and `/deliveries`. Each delivery is an independent `Purchase` paid offline.

---

## 9. Notifications, Notification Settings & Get Anything Done

- **Notification Bell & Unread Badge:** Poll `GET /api/v1/notifications/unread-count` and render `GET /api/v1/notifications`. Support `PATCH /api/v1/notifications/{id}/read`, `PATCH /api/v1/notifications/read-all`, `DELETE /api/v1/notifications/{id}`, and `DELETE /api/v1/notifications`.
- **Notification Preferences:** Fetch `GET /api/v1/notification-settings` and toggle individual flags via `PATCH /api/v1/notification-settings`.
- **Get Anything Done:** Submit custom tasks to `POST /api/v1/custom-requests` with either `addressId` or an inline `address` object (no mobile number gate is enforced on custom requests). Track status via `GET /api/v1/custom-requests` and submit cancellation requests via `POST /api/v1/custom-requests/{id}/cancellation-requests`.
