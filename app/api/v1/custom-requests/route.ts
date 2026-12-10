export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { customRequestService } from "@/services/custom-request.service";
import { parseJsonBody } from "@/utils/request";
import { created, paginated } from "@/utils/response";
import {
  createCustomRequestSchema,
  listCustomRequestsQuerySchema,
} from "@/validations/custom-request.schema";

export const POST = withAuth(async (request, { auth }) => {
  const body = await parseJsonBody(request);
  const input = createCustomRequestSchema.parse(body);

  const customRequest = await customRequestService.createCustomRequest(auth.customerId, input);
  return created(customRequest, "Custom request submitted successfully");
});

export const GET = withAuth(async (request, { auth }) => {
  const query = listCustomRequestsQuerySchema.parse({
    status: request.nextUrl.searchParams.get("status") ?? undefined,
    group: request.nextUrl.searchParams.get("group") ?? undefined,
    page: request.nextUrl.searchParams.get("page") ?? undefined,
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });

  const result = await customRequestService.listCustomRequests(auth.customerId, query);
  return paginated(result.items, result.pagination, "Custom requests retrieved successfully");
});
