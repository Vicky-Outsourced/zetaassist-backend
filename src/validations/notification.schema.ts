import { z } from "zod";
import { paginationQuerySchema } from "@/validations/catalogue.schema";
import { uuidSchema } from "@/validations/common.schema";

export const listNotificationsQuerySchema = paginationQuerySchema.extend({
  read: z
    .enum(["true", "false"])
    .transform((val) => val === "true")
    .optional(),
});

export const notificationIdParamSchema = z
  .object({
    notificationId: uuidSchema,
  })
  .strict();

export const updateNotificationSettingsSchema = z
  .object({
    bookingUpdates: z.boolean().optional(),
    purchaseUpdates: z.boolean().optional(),
    recurringOrderUpdates: z.boolean().optional(),
    customRequestUpdates: z.boolean().optional(),
    promotionalNotifications: z.boolean().optional(),
    generalAnnouncements: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.bookingUpdates !== undefined ||
      data.purchaseUpdates !== undefined ||
      data.recurringOrderUpdates !== undefined ||
      data.customRequestUpdates !== undefined ||
      data.promotionalNotifications !== undefined ||
      data.generalAnnouncements !== undefined,
    {
      message: "At least one notification preference must be provided",
    },
  );

export type ListNotificationsQuery = z.infer<typeof listNotificationsQuerySchema>;
export type UpdateNotificationSettingsInput = z.infer<typeof updateNotificationSettingsSchema>;
