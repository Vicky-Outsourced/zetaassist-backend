export { OPTIONS } from "@/middleware/cors";
import { withInternalAuth } from "@/middleware/with-internal-auth";
import { internalStoreOpsService } from "@/services/internal-store-ops.service";
import { ok } from "@/utils/response";
import { uuidSchema } from "@/validations/common.schema";

export const POST = withInternalAuth<{ purchaseId: string }>(
  async (_request, { params, internalActor }) => {
    const { purchaseId } = await params;
    uuidSchema.parse(purchaseId);
    const result = await internalStoreOpsService.revalidateRecurringDelivery(
      internalActor,
      purchaseId,
    );
    return ok(result, "Recurring delivery revalidated");
  },
);
