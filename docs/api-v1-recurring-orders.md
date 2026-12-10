# API Reference – Recurring Product Orders (`/api/v1`)

All recurring-order endpoints require `Authorization: Bearer <accessToken>` (`withAuth`) and derive `customerId` exclusively from the verified session. `GET /api/v1/products/{productId}/recurring-options` is public.

---

## 1. Architecture & Recurrence Rules

- **Parent-Child Model:** `RecurringOrder` (`ZA-RO-YYYYMMDD-XXXX`) stores the schedule configuration, `unitSnapshot`, optional `deliverySlot`, and `addressSnapshot`. Each eligible occurrence generates an independent `Purchase` (`ZA-PU-YYYYMMDD-XXXX`, `status: SUBMITTED`) linked via `recurringOrderId`.
- **Frequencies (Product-Restricted):**
  - `DAILY`: One occurrence per day in `[startDate, endDate]`; `deliveryDays` and `deliveryDates` must be empty.
  - `WEEKLY`: Selected unique weekdays in `deliveryDays`; `deliveryDates` must be empty.
  - `MONTHLY`: Selected unique calendar dates (`1..31`) in `deliveryDates`; `deliveryDays` must be empty. Non-existent dates (e.g., `31` in February) are **skipped** without shifting to the last day of the month.
- **Date Range & `Asia/Kolkata`:** Both `startDate` and `endDate` are required (`endDate >= startDate`). Occurrences are strictly bounded to `[startDate, endDate]`.
- **Perishable Delivery Rules:** Reuses Phase 6 `validatePurchaseDeliverySchedule` (8:30 PM IST cutoff and `06:00`–`20:00` `DeliverySlot`). Occurrences violating same-day cutoff/slot rules are safely skipped without generating invalid purchases.

---

## 2. Occurrence Generation, Pricing & Concurrency Safety

- `RecurringOrderService.generateDeliveriesForSchedule(recurringOrderId, now)` acquires a PostgreSQL `SELECT ... FOR UPDATE` row lock on `recurring_orders` inside `prisma.$transaction`, guaranteeing zero duplicate `Purchase` rows under concurrent retries or cron runs.
- Each generated `Purchase` re-checks `product.isActive && product.isAvailable`, revalidates `quantity` against current product rules, and uses the **current** `product.price` (`ROUND_HALF_UP` 2 decimals).
- If the product is temporarily unavailable or quantity rules changed incompatibly, the occurrence is logged and skipped without shifting dates or altering quantity.
- When `todayIst > endDate`, `generateDeliveriesForSchedule` transitions the schedule to `COMPLETED`.

---

## 3. Lifecycle: Pause, Resume & Cancellation

- **Pause (`PATCH .../pause`):** `ACTIVE -> PAUSED`. Already-generated `Purchase` records remain independent.
- **Resume (`PATCH .../resume`):** `PAUSED -> ACTIVE`. Generates only missing eligible occurrences in `[max(startDate, todayIst), endDate]`, never duplicating existing deliveries or generating missed historical dates.
- **Cancellation Request (`POST .../cancellation-requests`):** Allowed for `ACTIVE` or `PAUSED` schedules (`409 CONFLICT` otherwise or on duplicate `PENDING` request). Leaves schedule status and existing deliveries unchanged until internal approval.

---

## 4. Endpoints

- `GET /api/v1/products/{productId}/recurring-options` (Public) — Returns `recurringEnabled`, `recurrenceOptions`, `isPerishable`, quantity model/min/max/increment, `unit`, and `price`.
- `POST /api/v1/recurring-orders` (Authenticated) — Creates `RecurringOrder` + initial eligible `Purchase` deliveries (`201 Created`).
- `GET /api/v1/recurring-orders` (Authenticated) — Paginated list (`status?`, `page`, `limit`), sorted newest-first.
- `GET /api/v1/recurring-orders/{recurringOrderId}` (Authenticated) — Schedule details, `deliveries` summaries, and latest `cancellationRequest`.
- `PATCH /api/v1/recurring-orders/{recurringOrderId}/pause` (Authenticated)
- `PATCH /api/v1/recurring-orders/{recurringOrderId}/resume` (Authenticated)
- `POST /api/v1/recurring-orders/{recurringOrderId}/cancellation-requests` (Authenticated)
- `GET /api/v1/recurring-orders/{recurringOrderId}/deliveries` (Authenticated) — Paginated deliveries (`status?`, `fromDate?`, `toDate?`, `page`, `limit`).
