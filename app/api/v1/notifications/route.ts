export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { notificationService } from "@/services/notification.service";
import { ok, paginated } from "@/utils/response";
import { listNotificationsQuerySchema } from "@/validations/notification.schema";

export const GET = withAuth(async (request, { auth }) => {
  const query = listNotificationsQuerySchema.parse({
    read: request.nextUrl.searchParams.get("read") ?? undefined,
    page: request.nextUrl.searchParams.get("page") ?? undefined,
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });

  const result = await notificationService.listNotifications(auth.customerId, query);
  return paginated(result.items, result.pagination, "Notifications retrieved successfully");
});

export const DELETE = withAuth(async (_request, { auth }) => {
  const result = await notificationService.clearAllNotifications(auth.customerId);
  return ok(result, "All notifications cleared successfully");
});
