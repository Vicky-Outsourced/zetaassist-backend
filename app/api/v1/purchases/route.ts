export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { purchaseService } from "@/services/purchase.service";
import { parseJsonBody } from "@/utils/request";
import { created, paginated } from "@/utils/response";
import { createPurchaseSchema, listPurchasesQuerySchema } from "@/validations/purchase.schema";

export const POST = withAuth(async (request, { auth }) => {
  const body = await parseJsonBody(request);
  const input = createPurchaseSchema.parse(body);

  const purchase = await purchaseService.createPurchase(auth.customerId, input);
  return created(purchase, "Purchase submitted successfully");
});

export const GET = withAuth(async (request, { auth }) => {
  const query = listPurchasesQuerySchema.parse({
    status: request.nextUrl.searchParams.get("status") ?? undefined,
    page: request.nextUrl.searchParams.get("page") ?? undefined,
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });

  const result = await purchaseService.listPurchases(auth.customerId, query);
  return paginated(result.items, result.pagination, "Purchases retrieved successfully");
});
