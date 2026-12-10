export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { addressService } from "@/services/address.service";
import { parseJsonBody } from "@/utils/request";
import { created, ok } from "@/utils/response";
import { createAddressSchema } from "@/validations/address.schema";

export const GET = withAuth(async (_request, { auth }) => {
  const addresses = await addressService.listAddresses(auth.customerId);
  return ok(addresses, "Addresses retrieved successfully");
});

export const POST = withAuth(async (request, { auth }) => {
  const body = await parseJsonBody(request);
  const input = createAddressSchema.parse(body);

  const address = await addressService.createAddress(auth.customerId, input);
  return created(address, "Address created successfully");
});
