export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { storeMembershipService } from "@/services/store-membership.service";
import { parseJsonBody } from "@/utils/request";
import { created, ok } from "@/utils/response";
import { joinStoreSchema } from "@/validations/store.schema";

export const GET = withAuth(async (_request, { auth }) => {
  const memberships = await storeMembershipService.listMemberships(auth.customerId);
  return ok(memberships, "Store memberships retrieved successfully");
});

export const POST = withAuth(async (request, { auth }) => {
  const body = await parseJsonBody(request);
  const input = joinStoreSchema.parse(body);
  const result = await storeMembershipService.joinStoreByQr(auth.customerId, input.qrIdentifier);
  if (result.alreadyMember) {
    return ok(result, "Store membership confirmed");
  }
  return created(result, "Joined Store successfully");
});
