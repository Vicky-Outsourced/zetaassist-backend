export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { notificationService } from "@/services/notification.service";
import { parseJsonBody } from "@/utils/request";
import { ok } from "@/utils/response";
import { updateNotificationSettingsSchema } from "@/validations/notification.schema";

export const GET = withAuth(async (_request, { auth }) => {
  const settings = await notificationService.getSettings(auth.customerId);
  return ok(settings, "Notification settings retrieved successfully");
});

export const PATCH = withAuth(async (request, { auth }) => {
  const body = await parseJsonBody(request);
  const input = updateNotificationSettingsSchema.parse(body);

  const settings = await notificationService.updateSettings(auth.customerId, input);
  return ok(settings, "Notification settings updated successfully");
});
