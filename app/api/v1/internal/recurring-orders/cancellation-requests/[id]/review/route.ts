export { OPTIONS } from "@/middleware/cors";
import { withInternalAuth } from "@/middleware/with-internal-auth";
import { internalStoreOpsService } from "@/services/internal-store-ops.service";
import { parseJsonBody } from "@/utils/request";
import { ok } from "@/utils/response";
import { uuidSchema } from "@/validations/common.schema";
import { internalReviewCancellationSchema } from "@/validations/internal-store.schema";

export const POST = withInternalAuth<{ id: string }>(
  async (request, { params, internalActor }) => {
    const { id } = await params;
    uuidSchema.parse(id);
    const body = await parseJsonBody(request);
    const input = internalReviewCancellationSchema.parse(body);
    const result = await internalStoreOpsService.reviewRecurringCancellationRequest(
      internalActor,
      id,
      input.decision,
    );
    return ok(result, "Cancellation request reviewed");
  },
);
