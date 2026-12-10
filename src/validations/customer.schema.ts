import { z } from "zod";
import { mobileSchema } from "@/validations/common.schema";

export const updateCustomerProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Name cannot be empty")
      .max(100, "Name must not exceed 100 characters")
      .optional(),
    mobile: mobileSchema.optional(),
  })
  .strict()
  .refine((data) => data.name !== undefined || data.mobile !== undefined, {
    message: "At least one editable profile field (name or mobile) must be provided",
  });

export const deleteCustomerAccountSchema = z
  .object({
    confirmation: z.literal(true, {
      errorMap: () => ({ message: "Explicit confirmation (true) is required to delete account" }),
    }),
  })
  .strict();

export type UpdateCustomerProfileInput = z.infer<typeof updateCustomerProfileSchema>;
export type DeleteCustomerAccountInput = z.infer<typeof deleteCustomerAccountSchema>;
