export { OPTIONS } from "@/middleware/cors";
import { withApiHandler } from "@/middleware/with-api-handler";
import { productCatalogueService } from "@/services/product-catalogue.service";
import { ok } from "@/utils/response";

export const GET = withApiHandler(async () => {
  const categories = await productCatalogueService.listCategories();
  return ok(categories, "Product categories retrieved successfully");
});
