export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { recurringOrderService } from "@/services/recurring-order.service";
import { paginated } from "@/utils/response";
import {
  listRecurringDeliveriesQuerySchema,
  recurringOrderIdParamSchema,
} from "@/validations/recurring-order.schema";

export const GET = withAuth<{ recurringOrderId: string }>(async (request, { auth, params }) => {
  const { recurringOrderId } = recurringOrderIdParamSchema.parse(params);
  const query = listRecurringDeliveriesQuerySchema.parse({
    status: request.nextUrl.searchParams.get("status") ?? undefined,
    fromDate: request.nextUrl.searchParams.get("fromDate") ?? undefined,
    toDate: request.nextUrl.searchParams.get("toDate") ?? undefined,
    page: request.nextUrl.searchParams.get("page") ?? undefined,
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });

  const result = await recurringOrderService.listDeliveries(
    auth.customerId,
    recurringOrderId,
    query,
  );
  return paginated(result.items, result.pagination, "Recurring deliveries retrieved successfully");
});
