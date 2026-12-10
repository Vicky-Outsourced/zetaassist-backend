export { OPTIONS } from "@/middleware/cors";
import { withApiHandler } from "@/middleware/with-api-handler";
import { serviceCatalogueService } from "@/services/service-catalogue.service";
import { ok } from "@/utils/response";

export const GET = withApiHandler(async () => {
  const categories = await serviceCatalogueService.listCategories();
  return ok(categories, "Service categories retrieved successfully");
});
