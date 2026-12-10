export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { addressService } from "@/services/address.service";
import { parseJsonBody } from "@/utils/request";
import { ok } from "@/utils/response";
import { addressIdParamSchema, updateAddressSchema } from "@/validations/address.schema";

export const GET = withAuth<{ id: string }>(async (_request, { auth, params }) => {
  const { id } = addressIdParamSchema.parse(params);
  const address = await addressService.getAddress(auth.customerId, id);
  return ok(address, "Address retrieved successfully");
});

export const PATCH = withAuth<{ id: string }>(async (request, { auth, params }) => {
  const { id } = addressIdParamSchema.parse(params);
  const body = await parseJsonBody(request);
  const input = updateAddressSchema.parse(body);

  const address = await addressService.updateAddress(auth.customerId, id, input);
  return ok(address, "Address updated successfully");
});

export const DELETE = withAuth<{ id: string }>(async (_request, { auth, params }) => {
  const { id } = addressIdParamSchema.parse(params);
  await addressService.deleteAddress(auth.customerId, id);
  return ok(null, "Address deleted successfully");
});
