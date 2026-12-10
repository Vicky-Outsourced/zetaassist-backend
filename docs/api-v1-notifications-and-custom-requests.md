# Notifications, Notification Settings & Get Anything Done (`/api/v1`)

All endpoints in this document require customer authentication (`Authorization: Bearer <accessToken>`). Customer identity is derived exclusively from the authenticated session.

---

## 1. Notification Settings

### `GET /api/v1/notification-settings`
Retrieves the authenticated customer's notification preferences. Auto-creates the default settings row (all `true`) if none exists yet.

**Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "bookingUpdates": true,
    "purchaseUpdates": true,
    "recurringOrderUpdates": true,
    "customRequestUpdates": true,
    "promotionalNotifications": true,
    "generalAnnouncements": true,
    "updatedAt": "2026-12-10T10:00:00.000Z"
  }
}
```

### `PATCH /api/v1/notification-settings`
Updates one or more notification preference toggles. Rejects empty payloads and unknown fields (`400`).

---

## 2. In-App Notifications

### `GET /api/v1/notifications`
Lists notifications for the authenticated customer, newest first.

**Query parameters:**
- `page` (optional, default `1`)
- `limit` (optional, default `20`)
- `read` (`"true"` | `"false"`, optional)

### `GET /api/v1/notifications/unread-count`
Returns `{ "unreadCount": <number> }`.

### `PATCH /api/v1/notifications/{notificationId}/read`
Marks a single customer-owned notification as read (`404` if not found or owned by another customer).

### `PATCH /api/v1/notifications/read-all`
Marks all unread notifications for the authenticated customer as read. Returns `{ "updatedCount": <number> }`.

### `DELETE /api/v1/notifications/{notificationId}`
Deletes a single customer-owned notification (`200 OK`).

### `DELETE /api/v1/notifications`
Clears all notifications for the authenticated customer (`200 OK`, `{ "deletedCount": <number> }`).

### Notification Preference Gating & Deduplication
Every notification is checked against `NotificationSettings` before persistence:
- `BOOKING_*` -> `bookingUpdates`
- `PURCHASE_*` -> `purchaseUpdates`
- `RECURRING_*` -> `recurringOrderUpdates`
- `CUSTOM_REQUEST_*` -> `customRequestUpdates`
- `PROMOTIONAL_OFFER` -> `promotionalNotifications`
- `GENERAL_ANNOUNCEMENT` -> `generalAnnouncements`

Workflow triggers integrated in Phase 8:
- `BOOKING_SUBMITTED` (on `POST /api/v1/bookings`)
- `PURCHASE_SUBMITTED` (on `POST /api/v1/purchases`)
- `RECURRING_SCHEDULE_CREATED`, `RECURRING_SCHEDULE_PAUSED`, `RECURRING_SCHEDULE_RESUMED`, `RECURRING_DELIVERY_STATUS_CHANGED` (on recurring schedule lifecycle)
- `CUSTOM_REQUEST_SUBMITTED` (on `POST /api/v1/custom-requests`)

---

## 3. Get Anything Done (Custom Requests)

### `POST /api/v1/custom-requests`
Submits a custom task request. **Does not require a mobile number on the customer profile.**

**Request body:**
- `description` (5–1000 chars)
- `preferredDate` (`YYYY-MM-DD`, Asia/Kolkata today or future)
- `preferredTime` (optional `HH:mm`, validated against current IST time if today)
- Either `addressId` (saved customer address UUID) **or** `address` (inline address with `label`, `recipientName`, `mobile`, `fullAddress`, `latitude`, `longitude`) — never both.

**Behavior:**
- Generates a unique `ZA-CR-YYYYMMDD-XXXX` reference.
- Sets initial status to `PENDING_CONFIRMATION`.
- Stores immutable `addressSnapshot`, `latitude`, and `longitude`.
- Dispatches `CUSTOM_REQUEST_SUBMITTED` notification inside the transaction (if `customRequestUpdates` is enabled).

### `GET /api/v1/custom-requests`
Lists the authenticated customer's custom requests, newest first. Supports `page`, `limit`, `status`, and `group` (`"active"` | `"past"`).

### `GET /api/v1/custom-requests/{requestId}`
Retrieves a single customer-owned custom request with its address snapshot and latest cancellation request (`404` for non-owners).

### `POST /api/v1/custom-requests/{requestId}/cancellation-requests`
Submits a `PENDING` cancellation request (`reason` optional) for an eligible request (`PENDING_CONFIRMATION`, `CONFIRMED`, `IN_PROGRESS`).
- Parent status remains unchanged until internal approval.
- Duplicate pending requests return `409 CONFLICT`.
