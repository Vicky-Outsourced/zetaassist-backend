import { setRefreshTokenCookie } from "@/auth/cookies";
export { OPTIONS } from "@/middleware/cors";
import { enforceAuthRateLimit } from "@/middleware/rate-limit";
import { withApiHandler } from "@/middleware/with-api-handler";
import { authService } from "@/services/auth.service";
import { parseJsonBody } from "@/utils/request";
import { ok } from "@/utils/response";
import { googleLoginSchema } from "@/validations/auth.schema";

export const POST = withApiHandler(async (request) => {
  enforceAuthRateLimit(request, "auth:google");

  const body = await parseJsonBody(request);
  const input = googleLoginSchema.parse(body);

  const result = await authService.loginWithGoogle(input);

  const responsePayload =
    input.platform === "web"
      ? {
          customer: result.customer,
          accessToken: result.accessToken,
          expiresIn: result.expiresIn,
          refreshTokenDelivery: "cookie" as const,
        }
      : {
          customer: result.customer,
          accessToken: result.accessToken,
          expiresIn: result.expiresIn,
          refreshToken: result.refreshToken,
          refreshTokenDelivery: "body" as const,
        };

  const response = ok(responsePayload, "Authenticated successfully");

  if (input.platform === "web") {
    setRefreshTokenCookie(response, result.refreshToken, result.refreshTokenExpiresInSeconds);
  }

  return response;
});
