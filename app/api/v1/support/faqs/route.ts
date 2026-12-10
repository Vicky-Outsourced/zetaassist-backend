export { OPTIONS } from "@/middleware/cors";
import { withApiHandler } from "@/middleware/with-api-handler";
import { supportService } from "@/services/support.service";
import { paginated } from "@/utils/response";
import { faqsQuerySchema } from "@/validations/catalogue.schema";

export const GET = withApiHandler(async (request) => {
  const query = faqsQuerySchema.parse({
    category: request.nextUrl.searchParams.get("category") ?? undefined,
    q: request.nextUrl.searchParams.get("q") ?? undefined,
    page: request.nextUrl.searchParams.get("page") ?? undefined,
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });

  const result = await supportService.listFaqs(query);
  return paginated(result.items, result.pagination, "FAQs retrieved successfully");
});
