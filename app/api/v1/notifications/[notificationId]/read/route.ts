export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { notificationService } from "@/services/notification.service";
import { ok } from "@/utils/response";
import { notificationIdParamSchema } from "@/validations/notification.schema";

export const PATCH = withAuth<{ notificationId: string }>(async (_request, { auth, params }) => {
  const { notificationId } = notificationIdParamSchema.parse(params);
  const notification = await notificationService.markAsRead(auth.customerId, notificationId);
  return ok(notification, "Notification marked as read");
});
