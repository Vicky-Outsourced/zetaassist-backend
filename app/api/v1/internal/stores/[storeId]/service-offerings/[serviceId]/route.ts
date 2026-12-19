export { OPTIONS } from "@/middleware/cors";
import { withInternalAuth } from "@/middleware/with-internal-auth";
import { internalStoreOpsService } from "@/services/internal-store-ops.service";
import { parseJsonBody } from "@/utils/request";
import { ok } from "@/utils/response";
import { uuidSchema } from "@/validations/common.schema";
import { upsertStoreServiceOfferingSchema } from "@/validations/internal-store.schema";

export const PUT = withInternalAuth<{ storeId: string; serviceId: string }>(
  async (request, { params, internalActor }) => {
    const { storeId, serviceId } = await params;
    uuidSchema.parse(storeId);
    uuidSchema.parse(serviceId);
    const body = await parseJsonBody(request);
    const input = upsertStoreServiceOfferingSchema.parse(body);
    const offering = await internalStoreOpsService.upsertServiceOffering(
      internalActor,
      storeId,
      serviceId,
      input,
    );
    return ok(offering, "Store service offering saved successfully");
  },
);
