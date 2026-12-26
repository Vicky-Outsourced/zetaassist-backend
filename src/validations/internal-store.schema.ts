import { z } from "zod";
import {
  BookingStatus,
  CancellationRequestStatus,
  PurchaseStatus,
  StoreStatus,
} from "@/generated/prisma/client";
import { uuidSchema } from "@/validations/common.schema";

export const createInternalStoreSchema = z
  .object({
    code: z.string().trim().min(2).max(32),
    name: z.string().trim().min(2).max(160),
    branchArea: z.string().trim().min(2).max(160),
    qrIdentifier: z.string().trim().min(4).max(128).nullable().optional(),
    status: z.nativeEnum(StoreStatus).default(StoreStatus.ACTIVE),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.status !== StoreStatus.DRAFT && !v.qrIdentifier) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["qrIdentifier"],
        message: "A valid qrIdentifier is required for non-DRAFT stores",
      });
    }
  });

export const updateInternalStoreSchema = z
  .object({
    name: z.string().trim().min(2).max(160).optional(),
    branchArea: z.string().trim().min(2).max(160).optional(),
    qrIdentifier: z.string().trim().min(4).max(128).nullable().optional(),
    status: z.nativeEnum(StoreStatus).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, {
    message: "At least one field must be provided",
  });

export const upsertStoreProductOfferingSchema = z
  .object({
    basePrice: z.coerce.number().positive().max(1000000),
    isAvailable: z.boolean().default(true),
    isActive: z.boolean().default(true),
  })
  .strict();

export const upsertStoreServiceOfferingSchema = z
  .object({
    storePrice: z.coerce.number().positive().max(1000000),
    isAvailable: z.boolean().default(true),
    isActive: z.boolean().default(true),
  })
  .strict();

export const internalSourceChangeSchema = z
  .object({
    purchaseId: uuidSchema.optional(),
    bookingId: uuidSchema.optional(),
    newOfferingId: uuidSchema,
    reason: z.string().trim().min(3).max(500),
  })
  .strict()
  .refine(
    (v) =>
      (v.purchaseId !== undefined && v.bookingId === undefined) ||
      (v.purchaseId === undefined && v.bookingId !== undefined),
    { message: "Exactly one of purchaseId or bookingId is required" },
  );

export const internalOrderStatusUpdateSchema = z
  .object({
    status: z.union([z.nativeEnum(PurchaseStatus), z.nativeEnum(BookingStatus)]),
  })
  .strict();

export const internalReviewCancellationSchema = z
  .object({
    decision: z.enum([CancellationRequestStatus.APPROVED, CancellationRequestStatus.DECLINED]),
  })
  .strict();

export type CreateInternalStoreInput = z.infer<typeof createInternalStoreSchema>;
export type UpdateInternalStoreInput = z.infer<typeof updateInternalStoreSchema>;
export type UpsertStoreProductOfferingInput = z.infer<typeof upsertStoreProductOfferingSchema>;
export type UpsertStoreServiceOfferingInput = z.infer<typeof upsertStoreServiceOfferingSchema>;
export type InternalSourceChangeInput = z.infer<typeof internalSourceChangeSchema>;
export type InternalReviewCancellationInput = z.infer<typeof internalReviewCancellationSchema>;
