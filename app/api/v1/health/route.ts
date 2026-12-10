export { OPTIONS } from "@/middleware/cors";
import { APP_CONSTANTS } from "@/config/constants";
import { getEnv } from "@/config/env";
import { withApiHandler } from "@/middleware/with-api-handler";
import { ok } from "@/utils/response";

export const GET = withApiHandler(async () => {
  const env = getEnv();

  return ok(
    {
      status: "ok",
      service: APP_CONSTANTS.SERVICE_NAME,
      apiVersion: APP_CONSTANTS.API_VERSION,
      environment: env.NODE_ENV,
      timezone: APP_CONSTANTS.TIMEZONE,
      timestamp: new Date().toISOString(),
    },
    "Service is healthy",
  );
});
