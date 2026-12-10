export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { recurringOrderService } from "@/services/recurring-order.service";
import { parseOptionalJsonBody } from "@/utils/request";
import { created } from "@/utils/response";
import { createCancellationRequestSchema } from "@/validations/booking.schema";
import { recurringOrderIdParamSchema } from "@/validations/recurring-order.schema";

export const POST = withAuth<{ recurringOrderId: string }>(async (request, { auth, params }) => {
  const { recurringOrderId } = recurringOrderIdParamSchema.parse(params);
  const body = await parseOptionalJsonBody(request);
  const input = createCancellationRequestSchema.parse(body ?? {});

  const cancellationRequest = await recurringOrderService.createCancellationRequest(
    auth.customerId,
    recurringOrderId,
    input,
  );
  return created(cancellationRequest, "Cancellation request submitted successfully");
});
