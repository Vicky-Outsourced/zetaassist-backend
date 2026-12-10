export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { bookingService } from "@/services/booking.service";
import { ok } from "@/utils/response";
import { bookingIdParamSchema } from "@/validations/booking.schema";

export const GET = withAuth<{ bookingId: string }>(async (_request, { auth, params }) => {
  const { bookingId } = bookingIdParamSchema.parse(params);
  const booking = await bookingService.getBookingById(auth.customerId, bookingId);
  return ok(booking, "Booking retrieved successfully");
});
