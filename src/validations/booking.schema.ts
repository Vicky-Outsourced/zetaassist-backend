import { z } from "zod";
import { BookingStatus } from "@/generated/prisma/client";
import { paginationQuerySchema } from "@/validations/catalogue.schema";
import { uuidSchema } from "@/validations/common.schema";

export const createBookingSchema = z
  .object({
    serviceId: uuidSchema,
    storeServiceOfferingId: uuidSchema.optional(),
    preferredDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "preferredDate must be in YYYY-MM-DD format"),
    preferredTime: z
      .string()
      .trim()
      .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "preferredTime must be in 24-hour HH:mm format")
      .optional(),
    addressId: uuidSchema,
  })
  .strict();

export const bookingIdParamSchema = z
  .object({
    bookingId: uuidSchema,
  })
  .strict();

export const listBookingsQuerySchema = paginationQuerySchema.extend({
  status: z.nativeEnum(BookingStatus).optional(),
  group: z.enum(["upcoming", "past"]).optional(),
});

export const createCancellationRequestSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(1, "Cancellation reason cannot be empty when provided")
      .max(500, "Cancellation reason must not exceed 500 characters")
      .optional(),
  })
  .strict();

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type ListBookingsQuery = z.infer<typeof listBookingsQuerySchema>;
export type CreateCancellationRequestInput = z.infer<typeof createCancellationRequestSchema>;
