export { OPTIONS } from "@/middleware/cors";
import { withApiHandler } from "@/middleware/with-api-handler";
import { recurringOrderService } from "@/services/recurring-order.service";
import { ok } from "@/utils/response";
import { productIdParamSchema } from "@/validations/catalogue.schema";

export const GET = withApiHandler<{ productId: string }>(async (_request, { params }) => {
  const { productId } = productIdParamSchema.parse(params);
  const options = await recurringOrderService.getRecurringOptions(productId);
  return ok(options, "Recurring order options retrieved successfully");
});
