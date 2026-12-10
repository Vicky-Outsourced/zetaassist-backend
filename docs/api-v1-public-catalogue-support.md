# API Reference – Public Catalogues, Home, Search, Offers & Support (`/api/v1`)

All endpoints documented here are **public** (`GET` + `OPTIONS` preflight, no Bearer token required). Every response uses the standard ZetaAssist success/paginated/error envelope.

---

## 1. Image Delivery (`ImgproxyAdapter`)

- Catalogue, offer, and banner images reference `PUBLIC` `FileAsset` records (`PRIVATE` assets are never exposed).
- When `IMGPROXY_BASE_URL` is configured, `ImgproxyAdapter` builds HMAC-SHA256 signed URLs (when `IMGPROXY_KEY` and `IMGPROXY_SALT` are set) or `/insecure` URLs in local dev.
- When `IMGPROXY_BASE_URL` is unset, `ImgproxyAdapter` degrades gracefully to `/storage/public/<storageKey>` without failing startup.

---

## 2. Homepage & Search

### `GET /api/v1/home`
- **Query Params:** Optional `latitude` (`-90..90`) & `longitude` (`-180..180`) (must be provided together).
- **Success (`200 OK`):** Returns `locationContext`, `banners` (ordered by `displayOrder`), `serviceCategories`, `popularServices` (featured first, up to 10), `productCategories` (up to 10 categories containing available products), and `getAnythingDone` CTA config.

### `GET /api/v1/search`
- **Query Params:** `q` (required, 1–100 chars), `type` (`"all" | "service" | "product"`, default `"all"`), `page` (default `1`), `limit` (default `20`, max `100`).
- **Behavior:** Case-insensitive keyword search (`name` / `description`) across active services and active products. Returns paginated items tagged with `kind: "service" | "product"`.

---

## 3. Public Service Catalogue

- `GET /api/v1/service-categories` — Active service categories ordered by `displayOrder ASC, name ASC`.
- `GET /api/v1/services` — Paginated active services (`categoryId?`, `q?`, `featured?`, `page`, `limit`), ordered featured-first (`isFeatured DESC, name ASC`).
- `GET /api/v1/services/{serviceId}` — Active service details including `images`, `serviceCharge` (INR), `estimatedDuration`, `inclusions`, `requirements`, and `additionalChargesNotice`. Returns `404` if inactive/missing.

---

## 4. Public Product Catalogue

- `GET /api/v1/product-categories` — Active product categories containing at least one active, available product.
- `GET /api/v1/product-categories/{categoryId}` — Active product category details (`404` if inactive/missing).
- `GET /api/v1/products` — Paginated active products (`categoryId?`, `q?`, `sort`: `price_asc | price_desc`, `page`, `limit`). Out-of-stock products are included with `isAvailable: false` and `outOfStock: true`.
- `GET /api/v1/products/{productId}` — Active product details including `price` (INR), `unit`, `isAvailable`, `outOfStock`, `isPerishable`, `quantityModel` (`FIXED | UNIT | WEIGHT_VOLUME`), `quantityIncrement`, `minimumQuantity`, `maximumQuantity`, `recurringEnabled`, and `recurrenceOptions`.

---

## 5. Promotional Banners & Offers

- `GET /api/v1/banners` — Active banners ordered by `displayOrder ASC`, excluding banners linked to expired/unpublished/inactive offers. Each banner exposes `target: { type, id } | null`.
- `GET /api/v1/offers` — Paginated active, published, and currently valid (`startDate <= now <= endDate`) offers.
- `GET /api/v1/offers/{offerId}` — Valid offer details including `terms`, `eligibility`, linked entities, and `applicationNote` (offers are applied manually by staff; no coupon engine). Returns `404` for expired, unpublished, or inactive offers.

---

## 6. Help, FAQ & Support

- `GET /api/v1/support/config` — Returns global `SupportConfiguration` (`phoneNumber`, `whatsappNumber`, `supportHours`, `channels: ["phone", "whatsapp"]`).
- `GET /api/v1/support/faqs` — Paginated active FAQs (`category?`, `q?`, `page`, `limit`) ordered by `category ASC, displayOrder ASC`.
- `GET /api/v1/support/faqs/{faqId}` — Active FAQ item by UUID (`404` if inactive/missing).
