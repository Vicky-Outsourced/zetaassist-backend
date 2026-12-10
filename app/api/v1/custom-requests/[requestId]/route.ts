export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { customRequestService } from "@/services/custom-request.service";
import { ok } from "@/utils/response";
import { customRequestIdParamSchema } from "@/validations/custom-request.schema";

export const GET = withAuth<{ requestId: string }>(async (_request, { auth, params }) => {
  const { requestId } = customRequestIdParamSchema.parse(params);
  const customRequest = await customRequestService.getCustomRequestById(
    auth.customerId,
    requestId,
  );
  return ok(customRequest, "Custom request retrieved successfully");
});
