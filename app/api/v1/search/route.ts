export { OPTIONS } from "@/middleware/cors";
import { withApiHandler } from "@/middleware/with-api-handler";
import { discoveryService } from "@/services/discovery.service";
import { paginated } from "@/utils/response";
import { searchQuerySchema } from "@/validations/catalogue.schema";

export const GET = withApiHandler(async (request) => {
  const query = searchQuerySchema.parse({
    q: request.nextUrl.searchParams.get("q"),
    type: request.nextUrl.searchParams.get("type") ?? undefined,
    page: request.nextUrl.searchParams.get("page") ?? undefined,
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });

  const result = await discoveryService.search(query);
  return paginated(result.items, result.pagination, "Search results retrieved successfully");
});
