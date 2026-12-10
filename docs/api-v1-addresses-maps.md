# API Reference – Address Management & Optional Maps Adapter (`/api/v1`)

All endpoints below require `Authorization: Bearer <accessToken>` (`withAuth`), derive `customerId` strictly from the verified session, and support `OPTIONS` CORS preflight.

---

## 1. Address Management Business Rules

- **Ownership:** Customers can only list, view, update, set default, or delete their own `CustomerAddress` records (`404 NOT_FOUND` if missing or owned by another customer).
- **Default Address Invariant:**
  - The first saved address automatically becomes default (`isDefault: true`), even if `isDefault: false` is submitted.
  - Only one default address per customer is permitted (enforced transactionally and by PostgreSQL partial unique index `uq_customer_default_address`).
  - Deleting the default address automatically promotes the most recently updated remaining address to default.
- **Deletion Protection (`409 CONFLICT`):** Deleting an address referenced by an active `Booking` (`PENDING_CONFIRMATION`, `CONFIRMED`, `IN_PROGRESS`), active `Purchase` (`SUBMITTED`, `PENDING_CONFIRMATION`, `CONFIRMED`, `OUT_FOR_DELIVERY`), `ACTIVE` or `PAUSED` `RecurringOrder`, or active `CustomRequest` (`PENDING_CONFIRMATION`, `CONFIRMED`, `IN_PROGRESS`) is rejected. Terminal transactions allow deletion (`onDelete: SetNull`) while preserving their `addressSnapshot`.
- **Manual Entry & Independent Editing:** Map pin coordinates (`latitude` `-90..90`, `longitude` `-180..180`) and written address fields are independently editable without requiring Geoapify.

---

## 2. Address Endpoints

### `GET /api/v1/customers/me/addresses`
- Lists the authenticated customer's addresses ordered by `isDefault DESC, updatedAt DESC, createdAt DESC`.
- **Success (`200 OK`):** Array of `AddressDto`.

### `POST /api/v1/customers/me/addresses`
- **Request Body:**
```json
{
  "label": "Home",
  "recipientName": "Asha Kumar",
  "mobile": "9876543210",
  "fullAddress": "12 Race Course Road, Coimbatore",
  "latitude": 11.001234,
  "longitude": 76.961234,
  "isDefault": false
}
```
- `label`: `"Home" | "Work" | "Other"` (case-insensitive, stored as `HOME | WORK | OTHER`).
- **Success (`201 Created`):** Created `AddressDto`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`.

### `GET /api/v1/customers/me/addresses/{id}`
- **Success (`200 OK`):** `AddressDto`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`.

### `PATCH /api/v1/customers/me/addresses/{id}`
- Partial update of any subset of `label`, `recipientName`, `mobile`, `fullAddress`, `latitude`, `longitude`, `isDefault` (at least one required).
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`, `422 BUSINESS_RULE_VIOLATION` (cannot unset default when no other address exists).

### `PATCH /api/v1/customers/me/addresses/{id}/default`
- Transactionally unsets any previous default and sets `{id}` as default.
- **Success (`200 OK`):** Updated `AddressDto`.

### `DELETE /api/v1/customers/me/addresses/{id}`
- **Success (`200 OK`):** `data: null`, `"Address deleted successfully"`.
- **Errors:** `401 UNAUTHORIZED`, `404 NOT_FOUND`, `409 CONFLICT` (referenced by active transaction or `ACTIVE`/`PAUSED` recurring order).

---

## 3. Optional Geoapify Maps Adapter Endpoints

- **Provider Isolation:** `src/integrations/maps/maps-provider.interface.ts` & `geoapify-maps.adapter.ts` isolate Geoapify HTTP calls and normalize responses. `GEOAPIFY_API_KEY` stays strictly server-side.
- **Graceful Fallback:** If `GEOAPIFY_API_KEY` is missing or Geoapify times out/errors, these endpoints return `503 EXTERNAL_SERVICE_UNAVAILABLE`, while all address CRUD endpoints continue working normally.

### `GET /api/v1/maps/reverse-geocode?latitude=11.0168&longitude=76.9558`
- **Success (`200 OK`):** Normalized `ReverseGeocodeResult` including `formattedAddress`, `city`, `state`, `postalCode`, `country`, `latitude`, `longitude`, and `attribution` (`"Powered by Geoapify | © OpenStreetMap contributors"`).

### `GET /api/v1/maps/autocomplete?q=RS+Puram&limit=5`
- **Query Params:** `q` (2–200 chars), `limit` (1–10, default 5).
- **Success (`200 OK`):** `{ "suggestions": NormalizedLocationSuggestion[] }`.
