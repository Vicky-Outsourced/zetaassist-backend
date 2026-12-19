export { OPTIONS } from "@/middleware/cors";
import { withInternalAuth } from "@/middleware/with-internal-auth";
import { internalStoreOpsService } from "@/services/internal-store-ops.service";
import { parseJsonBody } from "@/utils/request";
import { ok } from "@/utils/response";
import { uuidSchema } from "@/validations/common.schema";
import { upsertStoreProductOfferingSchema } from "@/validations/internal-store.schema";

export const PUT = withInternalAuth<{ storeId: string; productId: string }>(
  async (request, { params, internalActor }) => {
    const { storeId, productId } = await params;
    uuidSchema.parse(storeId);
    uuidSchema.parse(productId);
    const body = await parseJsonBody(request);
    const input = upsertStoreProductOfferingSchema.parse(body);
    const offering = await internalStoreOpsService.upsertProductOffering(
      internalActor,
      storeId,
      productId,
      input,
    );
    return ok(offering, "Store product offering saved successfully");
  },
);
