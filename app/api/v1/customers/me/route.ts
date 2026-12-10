import { clearRefreshTokenCookie } from "@/auth/cookies";
export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { customerService } from "@/services/customer.service";
import { parseJsonBody } from "@/utils/request";
import { ok } from "@/utils/response";
import {
  deleteCustomerAccountSchema,
  updateCustomerProfileSchema,
} from "@/validations/customer.schema";

export const GET = withAuth(async (_request, { auth }) => {
  const profile = await customerService.getProfile(auth.customerId);
  return ok(profile, "Customer profile retrieved successfully");
});

export const PATCH = withAuth(async (request, { auth }) => {
  const body = await parseJsonBody(request);
  const input = updateCustomerProfileSchema.parse(body);

  const updated = await customerService.updateProfile(auth.customerId, input);
  return ok(updated, "Customer profile updated successfully");
});

export const DELETE = withAuth(async (request, { auth }) => {
  const body = await parseJsonBody(request);
  deleteCustomerAccountSchema.parse(body);

  await customerService.deleteAccount(auth.customerId);

  const response = ok(null, "Customer account deleted successfully");
  clearRefreshTokenCookie(response);
  return response;
});
