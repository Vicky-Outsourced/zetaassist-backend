import {
  REFRESH_COOKIE_NAME,
  assertValidCookieOrigin,
  setRefreshTokenCookie,
} from "@/auth/cookies";
export { OPTIONS } from "@/middleware/cors";
import { UnauthorizedError } from "@/errors/app-error";
import { enforceAuthRateLimit } from "@/middleware/rate-limit";
import { withApiHandler } from "@/middleware/with-api-handler";
import { authService } from "@/services/auth.service";
import { parseOptionalJsonBody } from "@/utils/request";
import { ok } from "@/utils/response";
import { refreshTokenSchema } from "@/validations/auth.schema";

export const POST = withApiHandler(async (request) => {
  enforceAuthRateLimit(request, "auth:refresh");

  const cookieToken = request.cookies.get(REFRESH_COOKIE_NAME)?.value;
  const body = await parseOptionalJsonBody(request);

  let rawRefreshToken: string;
  let viaCookie = false;

  if (body !== undefined) {
    const parsed = refreshTokenSchema.parse(body);
    rawRefreshToken = parsed.refreshToken;
  } else if (cookieToken) {
    assertValidCookieOrigin(request);
    rawRefreshToken = cookieToken;
    viaCookie = true;
  } else {
    throw new UnauthorizedError("Refresh token is required");
  }

  const result = await authService.refreshSession(rawRefreshToken);

  const responsePayload = viaCookie
    ? {
        accessToken: result.accessToken,
        expiresIn: result.expiresIn,
        refreshTokenDelivery: "cookie" as const,
      }
    : {
        accessToken: result.accessToken,
        expiresIn: result.expiresIn,
        refreshToken: result.refreshToken,
        refreshTokenDelivery: "body" as const,
      };

  const response = ok(responsePayload, "Session refreshed successfully");

  if (viaCookie) {
    setRefreshTokenCookie(response, result.refreshToken, result.refreshTokenExpiresInSeconds);
  }

  return response;
});
