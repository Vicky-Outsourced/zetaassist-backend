export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { purchaseService } from "@/services/purchase.service";
import { parseOptionalJsonBody } from "@/utils/request";
import { created, ok } from "@/utils/response";
import { createCancellationRequestSchema } from "@/validations/booking.schema";
import { purchaseIdParamSchema } from "@/validations/purchase.schema";

export const POST = withAuth<{ purchaseId: string }>(async (request, { auth, params }) => {
  const { purchaseId } = purchaseIdParamSchema.parse(params);
  const body = await parseOptionalJsonBody(request);
  const input = createCancellationRequestSchema.parse(body ?? {});

  const cancellationRequest = await purchaseService.createCancellationRequest(
    auth.customerId,
    purchaseId,
    input,
  );
  return created(cancellationRequest, "Cancellation request submitted successfully");
});

export const GET = withAuth<{ purchaseId: string }>(async (_request, { auth, params }) => {
  const { purchaseId } = purchaseIdParamSchema.parse(params);
  const requests = await purchaseService.listCancellationRequests(auth.customerId, purchaseId);
  return ok(requests, "Cancellation requests retrieved successfully");
});
