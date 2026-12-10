export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { bookingService } from "@/services/booking.service";
import { parseOptionalJsonBody } from "@/utils/request";
import { created, ok } from "@/utils/response";
import {
  bookingIdParamSchema,
  createCancellationRequestSchema,
} from "@/validations/booking.schema";

export const POST = withAuth<{ bookingId: string }>(async (request, { auth, params }) => {
  const { bookingId } = bookingIdParamSchema.parse(params);
  const body = await parseOptionalJsonBody(request);
  const input = createCancellationRequestSchema.parse(body ?? {});

  const cancellationRequest = await bookingService.createCancellationRequest(
    auth.customerId,
    bookingId,
    input,
  );
  return created(cancellationRequest, "Cancellation request submitted successfully");
});

export const GET = withAuth<{ bookingId: string }>(async (_request, { auth, params }) => {
  const { bookingId } = bookingIdParamSchema.parse(params);
  const requests = await bookingService.listCancellationRequests(auth.customerId, bookingId);
  return ok(requests, "Cancellation requests retrieved successfully");
});
