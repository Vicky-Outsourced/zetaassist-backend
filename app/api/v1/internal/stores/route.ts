export { OPTIONS } from "@/middleware/cors";
import { withInternalAuth } from "@/middleware/with-internal-auth";
import { internalStoreOpsService } from "@/services/internal-store-ops.service";
import { parseJsonBody } from "@/utils/request";
import { created, ok } from "@/utils/response";
import { createInternalStoreSchema } from "@/validations/internal-store.schema";

export const GET = withInternalAuth(async () => {
  const stores = await internalStoreOpsService.listStores();
  return ok(stores, "Stores retrieved successfully");
});

export const POST = withInternalAuth(async (request, { internalActor }) => {
  const body = await parseJsonBody(request);
  const input = createInternalStoreSchema.parse(body);
  const store = await internalStoreOpsService.createStore(internalActor, input);
  return created(store, "Store created successfully");
});
