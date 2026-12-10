export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { recurringOrderService } from "@/services/recurring-order.service";
import { ok } from "@/utils/response";
import { recurringOrderIdParamSchema } from "@/validations/recurring-order.schema";

export const PATCH = withAuth<{ recurringOrderId: string }>(async (_request, { auth, params }) => {
  const { recurringOrderId } = recurringOrderIdParamSchema.parse(params);
  const order = await recurringOrderService.resumeRecurringOrder(
    auth.customerId,
    recurringOrderId,
  );
  return ok(order, "Recurring order resumed successfully");
});
