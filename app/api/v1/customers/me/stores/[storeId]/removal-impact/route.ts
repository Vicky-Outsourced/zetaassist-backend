export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { storeMembershipService } from "@/services/store-membership.service";
import { ok } from "@/utils/response";
import { uuidSchema } from "@/validations/common.schema";

export const GET = withAuth<{ storeId: string }>(async (_request, { params, auth }) => {
  const { storeId } = await params;
  uuidSchema.parse(storeId);
  const impact = await storeMembershipService.getRemovalImpact(auth.customerId, storeId);
  return ok(impact, "Store removal impact retrieved successfully");
});
