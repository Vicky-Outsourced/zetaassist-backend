export { OPTIONS } from "@/middleware/cors";
import { withInternalAuth } from "@/middleware/with-internal-auth";
import { internalStoreOpsService } from "@/services/internal-store-ops.service";
import { parseJsonBody } from "@/utils/request";
import { ok } from "@/utils/response";
import { internalSourceChangeSchema } from "@/validations/internal-store.schema";

export const POST = withInternalAuth(async (request, { internalActor }) => {
  const body = await parseJsonBody(request);
  const input = internalSourceChangeSchema.parse(body);
  const result = await internalStoreOpsService.initiateSourceChange(internalActor, input);
  return ok(result, "Source change processed");
});
