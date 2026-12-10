# API Reference – Service Bookings (`/api/v1`)

All endpoints require `Authorization: Bearer <accessToken>` (`withAuth`), derive `customerId` exclusively from the verified session, and support `OPTIONS` CORS preflight.

---

## 1. Booking Lifecycle & Business Rules

- **Mobile Number Gate:** Customer must have a non-null `mobile` on their profile before creating a booking (`422 BUSINESS_RULE_VIOLATION` if missing; no OTP required).
- **Date & Time (`Asia/Kolkata`):**
  - `preferredDate` (`YYYY-MM-DD`) must be today or a future calendar date in `Asia/Kolkata` (same-day bookings allowed; no advance limit).
  - `preferredTime` (`HH:mm`, optional) must be in the future if `preferredDate` is today in `Asia/Kolkata`.
- **Immutable Snapshots:** On creation, the backend stores `serviceNameSnapshot`, `serviceChargeSnapshot` (INR), and `addressSnapshot` (`label`, `recipientName`, `mobile`, `fullAddress`, `latitude`, `longitude`). Subsequent edits to the service or saved address do not mutate existing bookings. Additional delivery/external expenses remain separate.
- **Reference Generation:** Atomic PostgreSQL `ReferenceSequence` (`ZA-BK-YYYYMMDD-XXXX`) guarantees collision-free references under concurrent requests.
- **Status & Upcoming/Past Grouping:**
  - Initial status is always `PENDING_CONFIRMATION`.
  - **Upcoming:** `PENDING_CONFIRMATION`, `CONFIRMED`, `IN_PROGRESS`.
  - **Past:** `COMPLETED`, `DECLINED`, `CANCELLED`.
- **Cancellation Requests:**
  - Only `PENDING_CONFIRMATION`, `CONFIRMED`, and `IN_PROGRESS` bookings can be cancelled (`409 CONFLICT` otherwise).
  - Submitting a cancellation request creates a `PENDING` `BookingCancellationRequest` **without** changing `Booking.status` (internal approval is handled separately).
  - Duplicate pending requests are blocked by service checks and PostgreSQL `uq_booking_pending_cancellation` (`409 CONFLICT`).

---

## 2. Endpoints

### 2.1 Create Service Booking — `POST /api/v1/bookings`
- **Auth:** Required (`Authorization: Bearer <accessToken>`).
- **Request Body (`createBookingSchema.strict()`):**
  - `serviceId`: UUID (required, must be active service in an active category)
  - `preferredDate`: `YYYY-MM-DD` (required, today or future in `Asia/Kolkata`)
  - `preferredTime`: `HH:mm` 24-hour string (optional; must be future in `Asia/Kolkata` if same-day)
  - `addressId`: UUID (required, must belong to authenticated customer)
- **Success (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "reference": "ZA-BK-20261210-0001",
    "serviceId": "20000000-0000-4000-8000-000000000002",
    "serviceName": "Home Deep Cleaning",
    "serviceCharge": 1499,
    "currency": "INR",
    "serviceImage": {
      "id": "10000000-0000-4000-8000-000000000002",
      "url": "/storage/public/services/home-deep-cleaning.jpg",
      "width": 1200,
      "height": 800
    },
    "preferredDate": "2026-12-26",
    "preferredTime": "10:00",
    "addressSnapshot": {
      "label": "Home",
      "recipientName": "Asha Kumar",
      "mobile": "9876543210",
      "fullAddress": "100 Avinashi Road, Coimbatore",
      "latitude": 11.0168,
      "longitude": 76.9558
    },
    "latitude": 11.0168,
    "longitude": 76.9558,
    "status": "PENDING_CONFIRMATION",
    "cancellationRequest": null,
    "createdAt": "2026-12-10T06:00:00.000Z",
    "updatedAt": "2026-12-10T06:00:00.000Z"
  },
  "message": "Booking created successfully"
}
```
- **DB Side Effects:** Atomically increments `reference_sequences` (`ZA-BK-YYYYMMDD`) and inserts into `bookings` inside `prisma.$transaction`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND` (inactive/missing service or unowned address), `422 BUSINESS_RULE_VIOLATION` (missing mobile or past date/time).

### 2.2 List Customer Bookings — `GET /api/v1/bookings`
- **Auth:** Required (`Authorization: Bearer <accessToken>`).
- **Query Params:** `status?` (`BookingStatus`), `group?` (`"upcoming" | "past"`), `page` (default `1`), `limit` (default `20`, max `100`).
- **Sorting & Filtering:** Filtered by `customerId` + optional `status` (or `group` status set); sorted deterministically by `createdAt DESC, id DESC`.
- **Success (`200 OK`):** Paginated envelope `{ success: true, data: BookingDto[], pagination, message }`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`.

### 2.3 Get Booking Details — `GET /api/v1/bookings/{bookingId}`
- **Auth:** Required (`Authorization: Bearer <accessToken>`).
- **Path Params:** `bookingId` (UUID).
- **Success (`200 OK`):** `{ success: true, data: BookingDto, message }` including latest `cancellationRequest` if present.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND` (missing or owned by another customer).

### 2.4 Submit Booking Cancellation Request — `POST /api/v1/bookings/{bookingId}/cancellation-requests`
- **Auth:** Required (`Authorization: Bearer <accessToken>`).
- **Path Params:** `bookingId` (UUID).
- **Request Body:** Optional `{ "reason": "Need to reschedule" }` (1–500 chars when provided).
- **Success (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "id": "660e8400-e29b-41d4-a716-446655440000",
    "bookingId": "550e8400-e29b-41d4-a716-446655440000",
    "reason": "Need to reschedule",
    "status": "PENDING",
    "createdAt": "2026-12-10T06:05:00.000Z",
    "reviewedAt": null
  },
  "message": "Cancellation request submitted successfully"
}
```
- **DB Side Effects:** Inserts `BookingCancellationRequest` (`status: PENDING`). Does **not** mutate `Booking.status`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`, `409 CONFLICT` (ineligible booking status or duplicate pending request).

### 2.5 List Booking Cancellation Requests — `GET /api/v1/bookings/{bookingId}/cancellation-requests`
- **Auth:** Required (`Authorization: Bearer <accessToken>`).
- **Path Params:** `bookingId` (UUID).
- **Success (`200 OK`):** `{ success: true, data: BookingCancellationRequestDto[], message }` ordered by `createdAt DESC, id DESC`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`.
