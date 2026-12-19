export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { storePriceApprovalService } from "@/services/store-price-approval.service";
import { ok } from "@/utils/response";
import { uuidSchema } from "@/validations/common.schema";

export const GET = withAuth<{ approvalId: string }>(async (_request, { params, auth }) => {
  const { approvalId } = await params;
  uuidSchema.parse(approvalId);
  const approval = await storePriceApprovalService.getApproval(auth.customerId, approvalId);
  return ok(approval, "Price approval retrieved successfully");
});
