import {
  REFRESH_COOKIE_NAME,
  assertValidCookieOrigin,
  clearRefreshTokenCookie,
} from "@/auth/cookies";
export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { authService } from "@/services/auth.service";
import { ok } from "@/utils/response";

export const POST = withAuth(async (request, { auth }) => {
  if (request.cookies.get(REFRESH_COOKIE_NAME)?.value) {
    assertValidCookieOrigin(request);
  }

  const result = await authService.logoutAllSessions(auth.customerId);

  const response = ok(result, "All sessions revoked successfully");
  clearRefreshTokenCookie(response);
  return response;
});
