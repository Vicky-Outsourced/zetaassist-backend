export { OPTIONS } from "@/middleware/cors";
import { withApiHandler } from "@/middleware/with-api-handler";
import { supportService } from "@/services/support.service";
import { ok } from "@/utils/response";

export const GET = withApiHandler(async () => {
  const config = await supportService.getSupportConfig();
  return ok(config, "Support configuration retrieved successfully");
});
