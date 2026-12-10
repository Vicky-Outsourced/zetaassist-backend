export { OPTIONS } from "@/middleware/cors";
import { withApiHandler } from "@/middleware/with-api-handler";
import { productCatalogueService } from "@/services/product-catalogue.service";
import { ok } from "@/utils/response";
import { productCategoryIdParamSchema } from "@/validations/catalogue.schema";

export const GET = withApiHandler<{ categoryId: string }>(async (_request, { params }) => {
  const { categoryId } = productCategoryIdParamSchema.parse(params);
  const category = await productCatalogueService.getCategoryById(categoryId);
  return ok(category, "Product category retrieved successfully");
});
