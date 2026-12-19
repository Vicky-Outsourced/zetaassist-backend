export { OPTIONS } from "@/middleware/cors";
import { withOptionalAuth } from "@/middleware/with-auth";
import { productCatalogueService } from "@/services/product-catalogue.service";
import { ok } from "@/utils/response";
import { productIdParamSchema } from "@/validations/catalogue.schema";

export const GET = withOptionalAuth<{ productId: string }>(
  async (_request, { params, auth }) => {
    const resolvedParams = await params;
    const { productId } = productIdParamSchema.parse(resolvedParams);
    const product = await productCatalogueService.getProductById(
      productId,
      auth?.customerId ?? null,
    );
    return ok(product, "Product details retrieved successfully");
  },
);
