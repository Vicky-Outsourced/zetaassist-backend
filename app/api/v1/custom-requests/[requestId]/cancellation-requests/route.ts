export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { customRequestService } from "@/services/custom-request.service";
import { parseOptionalJsonBody } from "@/utils/request";
import { created } from "@/utils/response";
import { createCancellationRequestSchema } from "@/validations/booking.schema";
import { customRequestIdParamSchema } from "@/validations/custom-request.schema";

export const POST = withAuth<{ requestId: string }>(async (request, { auth, params }) => {
  const { requestId } = customRequestIdParamSchema.parse(params);
  const body = await parseOptionalJsonBody(request);
  const input = createCancellationRequestSchema.parse(body ?? {});

  const cancellationRequest = await customRequestService.createCancellationRequest(
    auth.customerId,
    requestId,
    input,
  );
  return created(cancellationRequest, "Cancellation request submitted successfully");
});
