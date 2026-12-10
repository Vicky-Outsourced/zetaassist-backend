export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { purchaseService } from "@/services/purchase.service";
import { ok } from "@/utils/response";
import { purchaseIdParamSchema } from "@/validations/purchase.schema";

export const GET = withAuth<{ purchaseId: string }>(async (_request, { auth, params }) => {
  const { purchaseId } = purchaseIdParamSchema.parse(params);
  const purchase = await purchaseService.getPurchaseById(auth.customerId, purchaseId);
  return ok(purchase, "Purchase retrieved successfully");
});
