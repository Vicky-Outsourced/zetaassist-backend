export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { bookingService } from "@/services/booking.service";
import { parseJsonBody } from "@/utils/request";
import { created, paginated } from "@/utils/response";
import { createBookingSchema, listBookingsQuerySchema } from "@/validations/booking.schema";

export const POST = withAuth(async (request, { auth }) => {
  const body = await parseJsonBody(request);
  const input = createBookingSchema.parse(body);

  const booking = await bookingService.createBooking(auth.customerId, input);
  return created(booking, "Booking created successfully");
});

export const GET = withAuth(async (request, { auth }) => {
  const query = listBookingsQuerySchema.parse({
    status: request.nextUrl.searchParams.get("status") ?? undefined,
    group: request.nextUrl.searchParams.get("group") ?? undefined,
    page: request.nextUrl.searchParams.get("page") ?? undefined,
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });

  const result = await bookingService.listBookings(auth.customerId, query);
  return paginated(result.items, result.pagination, "Bookings retrieved successfully");
});
