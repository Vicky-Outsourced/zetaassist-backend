# API Reference – Product Purchases & Perishable Delivery Rules (`/api/v1`)

All purchase endpoints require `Authorization: Bearer <accessToken>` (`withAuth`) and derive `customerId` exclusively from the verified session. `GET /api/v1/products/{productId}/delivery-options` is public.

---

## 1. Quantity Models & Exact INR Pricing

- **`FIXED`:** Integer pack count (`>= minimumQuantity`, `<= maximumQuantity` if set, `(quantity - minimumQuantity) % quantityIncrement === 0`).
- **`UNIT`:** Countable integer quantity following the same min/max/increment rules.
- **`WEIGHT_VOLUME`:** Decimal quantity with up to 3 decimal places (`Decimal(10, 3)`), validated with exact integer milli-unit arithmetic.
- **Total Calculation:** `totalPriceSnapshot = ROUND_HALF_UP(quantity × unitPriceSnapshot, 2)` in `INR`, computed via `BigInt` paise arithmetic (`calculateExactInrTotal`) and enforced by PostgreSQL `chk_purchases_total_price_exact`.

---

## 2. Perishable vs. Non-Perishable Delivery Scheduling

- **Perishable (`isPerishable = true`):**
  - Requires a `deliverySlot` (`"06:00"` through `"20:00"` hourly, mapped to `DeliverySlot` enum).
  - **8:30 PM `Asia/Kolkata` Cutoff:** Orders submitted at or after `20:30:00` IST must select a future delivery date (`> todayIst`).
  - **Same-Day Slots:** Before `20:30` IST, same-day slots whose hour has already passed in `Asia/Kolkata` are rejected (`422 BUSINESS_RULE_VIOLATION`).
- **Non-Perishable (`isPerishable = false`):**
  - Requires `deliveryDate` (`>= todayIst`). No hourly slot is required (`deliverySlot` must be omitted).

---

## 3. Purchase Lifecycle & Cancellation

- Initial status is `SUBMITTED`.
- Allowed statuses: `SUBMITTED`, `PENDING_CONFIRMATION`, `CONFIRMED`, `OUT_FOR_DELIVERY`, `DELIVERED`, `DECLINED`, `CANCELLED`.
- Customers may submit cancellation requests for active statuses (`SUBMITTED`, `PENDING_CONFIRMATION`, `CONFIRMED`, `OUT_FOR_DELIVERY`); terminal statuses (`DELIVERED`, `DECLINED`, `CANCELLED`) return `409 CONFLICT`.
- Duplicate `PENDING` cancellation requests are blocked by service checks and `uq_purchase_pending_cancellation` (`409 CONFLICT`). `Purchase.status` remains unchanged while `PENDING`.

---

## 4. Endpoints

### 4.1 `GET /api/v1/products/{productId}/delivery-options` (Public)
- **Query Params:** `date?` (`YYYY-MM-DD`), `quantity?` (positive number).
- **Success (`200 OK`):** Returns `isPerishable`, `requiresSlot`, `earliestDeliveryDate`, `requestedDate`, `eligibleSlots` (`06:00`–`20:00` for perishable; `[]` for non-perishable), `cutoffTimeIst`, `cutoffPassedForToday`, and `timezone`.

### 4.2 `POST /api/v1/purchases` (Authenticated)
- **Request Body (`createPurchaseSchema.strict()`):**
```json
{
  "productId": "30000000-0000-4000-8000-000000000002",
  "quantity": 2,
  "addressId": "550e8400-e29b-41d4-a716-446655440000",
  "deliveryDate": "2026-12-26",
  "deliverySlot": "08:00"
}
```
- **Success (`201 Created`):** Created `PurchaseDto` with `reference` (`ZA-PU-YYYYMMDD-XXXX`), `status: "SUBMITTED"`, `unitPrice`, `totalAmount` (INR), `productName`, `unit`, and `addressSnapshot`.
- **DB Side Effects:** Atomically increments `reference_sequences` (`ZA-PU-YYYYMMDD`) and inserts into `purchases` inside `prisma.$transaction`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND` (inactive/missing product or unowned address), `422 BUSINESS_RULE_VIOLATION` (missing mobile, out-of-stock, invalid quantity, or cutoff/slot violation).

### 4.3 `GET /api/v1/purchases` (Authenticated)
- **Query Params:** `status?` (`PurchaseStatus`), `page` (default `1`), `limit` (default `20`, max `100`).
- **Success (`200 OK`):** Paginated list of `PurchaseDto` sorted by `createdAt DESC, id DESC`.

### 4.4 `GET /api/v1/purchases/{purchaseId}` (Authenticated)
- **Success (`200 OK`):** `PurchaseDto` (`404 NOT_FOUND` if missing or owned by another customer).

### 4.5 `POST /api/v1/purchases/{purchaseId}/cancellation-requests` & `GET .../cancellation-requests` (Authenticated)
- **POST Body:** Optional `{ "reason": "..." }` (1–500 chars). Returns `201 Created` (`status: "PENDING"`).
- **GET:** Returns array of `PurchaseCancellationRequestDto` ordered newest-first.
