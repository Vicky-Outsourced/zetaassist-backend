import { z } from "zod";
import {
  StoreLeaveScheduleAction,
  StorePriceApprovalStatus,
} from "@/generated/prisma/client";
import { uuidSchema } from "@/validations/common.schema";

export const joinStoreSchema = z
  .object({
    qrIdentifier: z.string().trim().min(4).max(128),
  })
  .strict();

export const leaveStoreDecisionSchema = z
  .object({
    recurringOrderId: uuidSchema,
    action: z.nativeEnum(StoreLeaveScheduleAction),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

export const leaveStoreSchema = z
  .object({
    decisions: z.array(leaveStoreDecisionSchema).default([]),
  })
  .strict();

export const listPriceApprovalsQuerySchema = z
  .object({
    status: z.nativeEnum(StorePriceApprovalStatus).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export const priceApprovalDecisionSchema = z
  .object({
    decision: z.enum(["APPROVED", "REJECTED"]),
    note: z.string().trim().max(500).optional(),
  })
  .strict();

export type JoinStoreInput = z.infer<typeof joinStoreSchema>;
export type LeaveStoreInput = z.infer<typeof leaveStoreSchema>;
export type ListPriceApprovalsQuery = z.infer<typeof listPriceApprovalsQuerySchema>;
export type PriceApprovalDecisionInput = z.infer<typeof priceApprovalDecisionSchema>;
