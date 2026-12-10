export { OPTIONS } from "@/middleware/cors";
import { withApiHandler } from "@/middleware/with-api-handler";
import { serviceCatalogueService } from "@/services/service-catalogue.service";
import { paginated } from "@/utils/response";
import { servicesQuerySchema } from "@/validations/catalogue.schema";

export const GET = withApiHandler(async (request) => {
  const query = servicesQuerySchema.parse({
    categoryId: request.nextUrl.searchParams.get("categoryId") ?? undefined,
    q: request.nextUrl.searchParams.get("q") ?? undefined,
    featured: request.nextUrl.searchParams.get("featured") ?? undefined,
    page: request.nextUrl.searchParams.get("page") ?? undefined,
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });

  const result = await serviceCatalogueService.listServices(query);
  return paginated(result.items, result.pagination, "Services retrieved successfully");
});
