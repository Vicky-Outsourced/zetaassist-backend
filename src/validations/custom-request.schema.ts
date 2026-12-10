import { z } from "zod";
import { CustomRequestStatus } from "@/generated/prisma/client";
import { addressLabelSchema } from "@/validations/address.schema";
import { paginationQuerySchema } from "@/validations/catalogue.schema";
import {
  latitudeSchema,
  longitudeSchema,
  mobileSchema,
  uuidSchema,
} from "@/validations/common.schema";

const inlineAddressSchema = z
  .object({
    label: addressLabelSchema.default("Other"),
    recipientName: z
      .string()
      .trim()
      .min(1, "Recipient name is required")
      .max(100, "Recipient name must not exceed 100 characters"),
    mobile: mobileSchema,
    fullAddress: z
      .string()
      .trim()
      .min(5, "Full address must be at least 5 characters")
      .max(500, "Full address must not exceed 500 characters"),
    latitude: latitudeSchema,
    longitude: longitudeSchema,
  })
  .strict();

export const createCustomRequestSchema = z
  .object({
    description: z
      .string()
      .trim()
      .min(5, "Task description must be at least 5 characters")
      .max(1000, "Task description must not exceed 1000 characters"),
    preferredDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "preferredDate must be in YYYY-MM-DD format"),
    preferredTime: z
      .string()
      .trim()
      .regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "preferredTime must be in 24-hour HH:mm format")
      .optional(),
    addressId: uuidSchema.optional(),
    address: inlineAddressSchema.optional(),
  })
  .strict()
  .refine((data) => Boolean(data.addressId) !== Boolean(data.address), {
    message: "Provide either addressId or inline address, but not both",
  });

export const customRequestIdParamSchema = z
  .object({
    requestId: uuidSchema,
  })
  .strict();

export const listCustomRequestsQuerySchema = paginationQuerySchema.extend({
  status: z.nativeEnum(CustomRequestStatus).optional(),
  group: z.enum(["active", "past"]).optional(),
});

export type CreateCustomRequestInput = z.infer<typeof createCustomRequestSchema>;
export type ListCustomRequestsQuery = z.infer<typeof listCustomRequestsQuerySchema>;
