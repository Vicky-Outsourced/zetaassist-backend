export { OPTIONS } from "@/middleware/cors";
import { withApiHandler } from "@/middleware/with-api-handler";
import { productCatalogueService } from "@/services/product-catalogue.service";
import { paginated } from "@/utils/response";
import { productsQuerySchema } from "@/validations/catalogue.schema";

export const GET = withApiHandler(async (request) => {
  const query = productsQuerySchema.parse({
    categoryId: request.nextUrl.searchParams.get("categoryId") ?? undefined,
    q: request.nextUrl.searchParams.get("q") ?? undefined,
    sort: request.nextUrl.searchParams.get("sort") ?? undefined,
    page: request.nextUrl.searchParams.get("page") ?? undefined,
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });

  const result = await productCatalogueService.listProducts(query);
  return paginated(result.items, result.pagination, "Products retrieved successfully");
});
