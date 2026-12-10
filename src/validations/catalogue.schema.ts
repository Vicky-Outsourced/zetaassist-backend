import { z } from "zod";
import { APP_CONSTANTS } from "@/config/constants";
import { FaqCategory } from "@/generated/prisma/client";
import { uuidSchema } from "@/validations/common.schema";

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(APP_CONSTANTS.DEFAULT_PAGE),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(APP_CONSTANTS.MAX_LIMIT)
    .default(APP_CONSTANTS.DEFAULT_LIMIT),
});

export const homeQuerySchema = z
  .object({
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
  })
  .strict()
  .refine(
    (data) =>
      (data.latitude === undefined && data.longitude === undefined) ||
      (data.latitude !== undefined && data.longitude !== undefined),
    {
      message: "Both latitude and longitude must be provided together",
    },
  );

export const searchQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().min(1, "Search keyword q is required").max(100),
  type: z.enum(["all", "service", "product"]).default("all"),
});

export const servicesQuerySchema = paginationQuerySchema.extend({
  categoryId: uuidSchema.optional(),
  q: z.string().trim().min(1).max(100).optional(),
  featured: z
    .enum(["true", "false"])
    .transform((val) => val === "true")
    .optional(),
});

export const serviceIdParamSchema = z.object({
  serviceId: uuidSchema,
});

export const productCategoryIdParamSchema = z.object({
  categoryId: uuidSchema,
});

export const productsQuerySchema = paginationQuerySchema.extend({
  categoryId: uuidSchema.optional(),
  q: z.string().trim().min(1).max(100).optional(),
  sort: z.enum(["price_asc", "price_desc"]).optional(),
});

export const productIdParamSchema = z.object({
  productId: uuidSchema,
});

export const offerIdParamSchema = z.object({
  offerId: uuidSchema,
});

const FAQ_CATEGORY_MAP: Record<string, FaqCategory> = {
  service_bookings: FaqCategory.SERVICE_BOOKINGS,
  "service bookings": FaqCategory.SERVICE_BOOKINGS,
  product_purchases: FaqCategory.PRODUCT_PURCHASES,
  "product purchases": FaqCategory.PRODUCT_PURCHASES,
  delivery: FaqCategory.DELIVERY,
  recurring_orders: FaqCategory.RECURRING_ORDERS,
  "recurring orders": FaqCategory.RECURRING_ORDERS,
  account_profile: FaqCategory.ACCOUNT_PROFILE,
  "account & profile": FaqCategory.ACCOUNT_PROFILE,
  general_questions: FaqCategory.GENERAL_QUESTIONS,
  "general questions": FaqCategory.GENERAL_QUESTIONS,
};

export const faqsQuerySchema = paginationQuerySchema.extend({
  category: z
    .string()
    .trim()
    .refine((val) => val.toLowerCase() in FAQ_CATEGORY_MAP, {
      message: "Invalid FAQ category",
    })
    .transform((val) => FAQ_CATEGORY_MAP[val.toLowerCase()]!)
    .optional(),
  q: z.string().trim().min(1).max(100).optional(),
});

export const faqIdParamSchema = z.object({
  faqId: uuidSchema,
});
