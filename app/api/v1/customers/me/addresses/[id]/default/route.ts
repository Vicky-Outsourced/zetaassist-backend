export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { addressService } from "@/services/address.service";
import { ok } from "@/utils/response";
import { addressIdParamSchema } from "@/validations/address.schema";

export const PATCH = withAuth<{ id: string }>(async (_request, { auth, params }) => {
  const { id } = addressIdParamSchema.parse(params);
  const address = await addressService.setDefaultAddress(auth.customerId, id);
  return ok(address, "Default address updated successfully");
});
