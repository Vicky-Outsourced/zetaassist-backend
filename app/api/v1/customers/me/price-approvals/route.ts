export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { storePriceApprovalService } from "@/services/store-price-approval.service";
import { paginated } from "@/utils/response";
import { listPriceApprovalsQuerySchema } from "@/validations/store.schema";

export const GET = withAuth(async (request, { auth }) => {
  const query = listPriceApprovalsQuerySchema.parse({
    status: request.nextUrl.searchParams.get("status") ?? undefined,
    page: request.nextUrl.searchParams.get("page") ?? undefined,
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });
  const result = await storePriceApprovalService.listApprovals(auth.customerId, query);
  return paginated(result.items, result.pagination, "Price approvals retrieved successfully");
});
