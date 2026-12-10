import { z } from "zod";

export const reverseGeocodeQuerySchema = z
  .object({
    latitude: z.coerce.number().min(-90, "Latitude must be >= -90").max(90, "Latitude must be <= 90"),
    longitude: z.coerce
      .number()
      .min(-180, "Longitude must be >= -180")
      .max(180, "Longitude must be <= 180"),
  })
  .strict();

export const autocompleteQuerySchema = z
  .object({
    q: z.string().trim().min(2, "Search query must be at least 2 characters").max(200),
    limit: z.coerce.number().int().min(1).max(10).default(5),
  })
  .strict();
