export { OPTIONS } from "@/middleware/cors";
import { withApiHandler } from "@/middleware/with-api-handler";
import { offerService } from "@/services/offer.service";
import { paginated } from "@/utils/response";
import { paginationQuerySchema } from "@/validations/catalogue.schema";

export const GET = withApiHandler(async (request) => {
  const query = paginationQuerySchema.parse({
    page: request.nextUrl.searchParams.get("page") ?? undefined,
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });

  const result = await offerService.listValidOffers(query);
  return paginated(result.items, result.pagination, "Offers retrieved successfully");
});
