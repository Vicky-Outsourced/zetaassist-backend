export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { notificationService } from "@/services/notification.service";
import { ok } from "@/utils/response";

export const GET = withAuth(async (_request, { auth }) => {
  const result = await notificationService.getUnreadCount(auth.customerId);
  return ok(result, "Unread notification count retrieved successfully");
});
