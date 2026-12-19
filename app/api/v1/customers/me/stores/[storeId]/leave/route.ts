export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { storeMembershipService } from "@/services/store-membership.service";
import { parseJsonBody } from "@/utils/request";
import { ok } from "@/utils/response";
import { uuidSchema } from "@/validations/common.schema";
import { leaveStoreSchema } from "@/validations/store.schema";

export const POST = withAuth<{ storeId: string }>(async (request, { params, auth }) => {
  const { storeId } = await params;
  uuidSchema.parse(storeId);
  const body = await parseJsonBody(request);
  const input = leaveStoreSchema.parse(body);
  const result = await storeMembershipService.leaveStore(auth.customerId, storeId, input);
  return ok(result, "Store removal request processed");
});
