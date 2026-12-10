export { OPTIONS } from "@/middleware/cors";
import { APP_CONSTANTS } from "@/config/constants";
import { getEnv } from "@/config/env";
import { withApiHandler } from "@/middleware/with-api-handler";
import { prisma } from "@/repositories/prisma";
import { errorResponse, ok } from "@/utils/response";

export const GET = withApiHandler(async () => {
  const env = getEnv();

  try {
    await prisma.$queryRawUnsafe("SELECT 1");

    return ok(
      {
        status: "ready",
        service: APP_CONSTANTS.SERVICE_NAME,
        apiVersion: APP_CONSTANTS.API_VERSION,
        environment: env.NODE_ENV,
        database: "connected",
        timestamp: new Date().toISOString(),
      },
      "Service is ready",
    );
  } catch {
    return errorResponse(503, "SERVICE_UNAVAILABLE", "Database readiness check failed");
  }
});
