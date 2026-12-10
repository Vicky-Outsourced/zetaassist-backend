export { OPTIONS } from "@/middleware/cors";
import { withApiHandler } from "@/middleware/with-api-handler";
import { productCatalogueService } from "@/services/product-catalogue.service";
import { ok } from "@/utils/response";
import { productIdParamSchema } from "@/validations/catalogue.schema";

export const GET = withApiHandler<{ productId: string }>(async (_request, { params }) => {
  const { productId } = productIdParamSchema.parse(params);
  const product = await productCatalogueService.getProductById(productId);
  return ok(product, "Product details retrieved successfully");
});
