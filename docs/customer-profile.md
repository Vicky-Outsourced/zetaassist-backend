# Customer Profile & Account Deletion

## 1. Customer Data Model & Field Rules

`Customer` (`customers` table):

| Field | Editable by Customer | Notes |
|---|---|---|
| `id` | No | Internal UUID primary key, independent of Google subject ID |
| `name` | **Yes** | Trimmed string, 1–100 characters |
| `email` | No | Read-only, sourced from verified Google identity |
| `mobile` | **Yes** | Validated against Indian 10-digit (`[6-9]\d{9}`), `+91`, or E.164 format. Optional at login; required before first booking/purchase (enforced in future workflow phases, not on custom requests) |
| `googleSubjectId` | No | External identity key; never exposed or editable via profile APIs |
| `createdAt` / `updatedAt` | No | UTC timestamps (`Timestamptz(3)`) |
| `deletedAt` | No | Set only by account deletion |

- Strict Zod schemas (`updateCustomerProfileSchema` with `.strict()`) reject any attempt to send `email`, `id`, `googleSubjectId`, or `createdAt` with `400 VALIDATION_ERROR`.
- Customer identity is always derived from the verified `withAuth` context (`auth.customerId`), preventing cross-customer profile access or modification.

---

## 2. Account Deletion & Anonymization (Option A)

`DELETE /api/v1/customers/me` requires `{ "confirmation": true }` and executes inside `prisma.$transaction`:

1. Confirms the customer record is currently active (`deletedAt IS NULL`); otherwise returns `404 Not Found`.
2. Revokes all active `CustomerSession` rows (`revokedAt = now()`).
3. Sets `deletedAt = now()` and anonymizes PII while preserving `@unique` constraints:
   - `name = "Deleted Customer"`
   - `mobile = null`
   - `email = "deleted+<customerId>@anonymized.local"`
   - `googleSubjectId = "deleted:<customerId>"`
4. Clears the `za_refresh_token` cookie if present.

### Transaction Preservation & Re-Registration
- All `Booking`, `Purchase`, `RecurringOrder`, `CustomRequest`, and address/price snapshots remain intact in PostgreSQL (`onDelete: Restrict`).
- Subsequent requests using any prior access or refresh token fail immediately with `401 Unauthorized`.
- If the same Google user signs in again later, `googleSubjectId` no longer matches the anonymized record, so a brand-new `Customer` UUID is created with no access to the deleted account's historical records.
