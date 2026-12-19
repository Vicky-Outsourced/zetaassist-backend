export { OPTIONS } from "@/middleware/cors";
import { withInternalAuth } from "@/middleware/with-internal-auth";
import { internalStoreOpsService } from "@/services/internal-store-ops.service";
import { parseJsonBody } from "@/utils/request";
import { ok } from "@/utils/response";
import { uuidSchema } from "@/validations/common.schema";
import { updateInternalStoreSchema } from "@/validations/internal-store.schema";

export const GET = withInternalAuth<{ storeId: string }>(async (_request, { params }) => {
  const { storeId } = await params;
  uuidSchema.parse(storeId);
  const store = await internalStoreOpsService.getStore(storeId);
  return ok(store, "Store retrieved successfully");
});

export const PATCH = withInternalAuth<{ storeId: string }>(
  async (request, { params, internalActor }) => {
    const { storeId } = await params;
    uuidSchema.parse(storeId);
    const body = await parseJsonBody(request);
    const input = updateInternalStoreSchema.parse(body);
    const store = await internalStoreOpsService.updateStore(internalActor, storeId, input);
    return ok(store, "Store updated successfully");
  },
);
