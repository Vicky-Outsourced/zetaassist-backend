export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { recurringOrderService } from "@/services/recurring-order.service";
import { parseJsonBody } from "@/utils/request";
import { created, paginated } from "@/utils/response";
import {
  createRecurringOrderSchema,
  listRecurringOrdersQuerySchema,
} from "@/validations/recurring-order.schema";

export const POST = withAuth(async (request, { auth }) => {
  const body = await parseJsonBody(request);
  const input = createRecurringOrderSchema.parse(body);

  const order = await recurringOrderService.createRecurringOrder(auth.customerId, input);
  return created(order, "Recurring order created successfully");
});

export const GET = withAuth(async (request, { auth }) => {
  const query = listRecurringOrdersQuerySchema.parse({
    status: request.nextUrl.searchParams.get("status") ?? undefined,
    page: request.nextUrl.searchParams.get("page") ?? undefined,
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });

  const result = await recurringOrderService.listRecurringOrders(auth.customerId, query);
  return paginated(result.items, result.pagination, "Recurring orders retrieved successfully");
});
