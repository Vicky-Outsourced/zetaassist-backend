import { z } from "zod";
import { AddressLabel } from "@/generated/prisma/client";
import {
  latitudeSchema,
  longitudeSchema,
  mobileSchema,
  uuidSchema,
} from "@/validations/common.schema";

const ADDRESS_LABEL_MAP: Record<string, AddressLabel> = {
  home: AddressLabel.HOME,
  work: AddressLabel.WORK,
  other: AddressLabel.OTHER,
};

export const addressLabelSchema = z
  .string()
  .trim()
  .refine((val) => val.toLowerCase() in ADDRESS_LABEL_MAP, {
    message: "Label must be Home, Work, or Other",
  })
  .transform((val) => ADDRESS_LABEL_MAP[val.toLowerCase()]!);

export const addressIdParamSchema = z
  .object({
    id: uuidSchema,
  })
  .strict();

export const createAddressSchema = z
  .object({
    label: addressLabelSchema,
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
    isDefault: z.boolean().optional(),
  })
  .strict();

export const updateAddressSchema = z
  .object({
    label: addressLabelSchema.optional(),
    recipientName: z
      .string()
      .trim()
      .min(1, "Recipient name cannot be empty")
      .max(100, "Recipient name must not exceed 100 characters")
      .optional(),
    mobile: mobileSchema.optional(),
    fullAddress: z
      .string()
      .trim()
      .min(5, "Full address must be at least 5 characters")
      .max(500, "Full address must not exceed 500 characters")
      .optional(),
    latitude: latitudeSchema.optional(),
    longitude: longitudeSchema.optional(),
    isDefault: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.label !== undefined ||
      data.recipientName !== undefined ||
      data.mobile !== undefined ||
      data.fullAddress !== undefined ||
      data.latitude !== undefined ||
      data.longitude !== undefined ||
      data.isDefault !== undefined,
    {
      message: "At least one address field must be provided for update",
    },
  );

export type CreateAddressInput = z.infer<typeof createAddressSchema>;
export type UpdateAddressInput = z.infer<typeof updateAddressSchema>;
