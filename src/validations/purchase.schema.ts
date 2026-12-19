import { z } from "zod";
import { PurchaseStatus } from "@/generated/prisma/client";
import { paginationQuerySchema } from "@/validations/catalogue.schema";
import { uuidSchema } from "@/validations/common.schema";

export const deliveryOptionsQuerySchema = z
  .object({
    date: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "date must be in YYYY-MM-DD format")
      .optional(),
    quantity: z.coerce.number().positive("quantity must be positive").optional(),
  })
  .strict();

export const createPurchaseSchema = z
  .object({
    productId: uuidSchema,
    storeProductOfferingId: uuidSchema.optional(),
    quantity: z.number({ invalid_type_error: "quantity must be a number" }).positive(),
    addressId: uuidSchema,
    deliveryDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "deliveryDate must be in YYYY-MM-DD format"),
    deliverySlot: z
      .string()
      .trim()
      .regex(/^\d{2}:\d{2}$/, "deliverySlot must be in HH:mm format")
      .optional(),
  })
  .strict();

export const purchaseIdParamSchema = z
  .object({
    purchaseId: uuidSchema,
  })
  .strict();

export const listPurchasesQuerySchema = paginationQuerySchema.extend({
  status: z.nativeEnum(PurchaseStatus).optional(),
});

export type DeliveryOptionsQuery = z.infer<typeof deliveryOptionsQuerySchema>;
export type CreatePurchaseInput = z.infer<typeof createPurchaseSchema>;
export type ListPurchasesQuery = z.infer<typeof listPurchasesQuerySchema>;
