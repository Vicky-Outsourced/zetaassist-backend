export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { authService } from "@/services/auth.service";
import { ok } from "@/utils/response";

export const GET = withAuth(async (_request, { auth }) => {
  const session = await authService.getCurrentSession(auth.sessionId, auth.customerId);
  return ok(session, "Active session retrieved successfully");
});
