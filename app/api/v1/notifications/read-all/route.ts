export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { notificationService } from "@/services/notification.service";
import { ok } from "@/utils/response";

export const PATCH = withAuth(async (_request, { auth }) => {
  const result = await notificationService.markAllAsRead(auth.customerId);
  return ok(result, "All notifications marked as read");
});
