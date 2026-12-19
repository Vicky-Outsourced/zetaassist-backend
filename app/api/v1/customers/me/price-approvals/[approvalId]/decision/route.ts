export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { storePriceApprovalService } from "@/services/store-price-approval.service";
import { parseJsonBody } from "@/utils/request";
import { ok } from "@/utils/response";
import { uuidSchema } from "@/validations/common.schema";
import { priceApprovalDecisionSchema } from "@/validations/store.schema";

export const POST = withAuth<{ approvalId: string }>(async (request, { params, auth }) => {
  const { approvalId } = await params;
  uuidSchema.parse(approvalId);
  const body = await parseJsonBody(request);
  const input = priceApprovalDecisionSchema.parse(body);
  const result = await storePriceApprovalService.decideApproval(
    auth.customerId,
    approvalId,
    input,
  );
  return ok(result, "Price approval decision recorded");
});
