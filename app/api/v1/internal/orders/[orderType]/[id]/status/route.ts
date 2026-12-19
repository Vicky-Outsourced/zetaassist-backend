export { OPTIONS } from "@/middleware/cors";
import { BadRequestError } from "@/errors/app-error";
import { withInternalAuth } from "@/middleware/with-internal-auth";
import { internalStoreOpsService } from "@/services/internal-store-ops.service";
import { parseJsonBody } from "@/utils/request";
import { ok } from "@/utils/response";
import { uuidSchema } from "@/validations/common.schema";
import { internalOrderStatusUpdateSchema } from "@/validations/internal-store.schema";

export const POST = withInternalAuth<{ orderType: string; id: string }>(
  async (request, { params, internalActor }) => {
    const { orderType, id } = await params;
    if (orderType !== "purchase" && orderType !== "booking") {
      throw new BadRequestError("orderType must be 'purchase' or 'booking'");
    }
    uuidSchema.parse(id);
    const body = await parseJsonBody(request);
    const input = internalOrderStatusUpdateSchema.parse(body);
    const result = await internalStoreOpsService.updateOrderStatus(
      internalActor,
      orderType,
      id,
      input.status,
    );
    return ok(result, "Order status updated");
  },
);
