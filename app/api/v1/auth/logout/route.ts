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

  await authService.logoutSession(auth.sessionId);

  const response = ok(null, "Logged out successfully");
  clearRefreshTokenCookie(response);
  return response;
});
