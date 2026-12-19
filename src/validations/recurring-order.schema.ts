import { z } from "zod";
import {
  DayOfWeek,
  PurchaseStatus,
  RecurrenceFrequency,
  RecurringOrderStatus,
} from "@/generated/prisma/client";
import { paginationQuerySchema } from "@/validations/catalogue.schema";
import { uuidSchema } from "@/validations/common.schema";

const FREQUENCY_MAP: Record<string, RecurrenceFrequency> = {
  daily: RecurrenceFrequency.DAILY,
  weekly: RecurrenceFrequency.WEEKLY,
  monthly: RecurrenceFrequency.MONTHLY,
};

export const recurrenceFrequencySchema = z
  .string()
  .trim()
  .refine((val) => val.toLowerCase() in FREQUENCY_MAP, {
    message: "frequency must be daily, weekly, or monthly",
  })
  .transform((val) => FREQUENCY_MAP[val.toLowerCase()]!);

export const createRecurringOrderSchema = z
  .object({
    productId: uuidSchema,
    preferredStoreProductOfferingId: uuidSchema.optional(),
    quantity: z.number({ invalid_type_error: "quantity must be a number" }).positive(),
    frequency: recurrenceFrequencySchema,
    startDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "startDate must be in YYYY-MM-DD format"),
    endDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "endDate must be in YYYY-MM-DD format"),
    deliveryDays: z.array(z.nativeEnum(DayOfWeek)).default([]),
    deliveryDates: z.array(z.number().int().min(1).max(31)).default([]),
    deliverySlot: z
      .string()
      .trim()
      .regex(/^\d{2}:\d{2}$/, "deliverySlot must be in HH:mm format")
      .optional(),
    addressId: uuidSchema,
  })
  .strict();

export const recurringOrderIdParamSchema = z
  .object({
    recurringOrderId: uuidSchema,
  })
  .strict();

export const listRecurringOrdersQuerySchema = paginationQuerySchema.extend({
  status: z.nativeEnum(RecurringOrderStatus).optional(),
});

export const listRecurringDeliveriesQuerySchema = paginationQuerySchema.extend({
  status: z.nativeEnum(PurchaseStatus).optional(),
  fromDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "fromDate must be in YYYY-MM-DD format")
    .optional(),
  toDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "toDate must be in YYYY-MM-DD format")
    .optional(),
});

export type CreateRecurringOrderInput = z.infer<typeof createRecurringOrderSchema>;
export type ListRecurringOrdersQuery = z.infer<typeof listRecurringOrdersQuerySchema>;
export type ListRecurringDeliveriesQuery = z.infer<typeof listRecurringDeliveriesQuerySchema>;
