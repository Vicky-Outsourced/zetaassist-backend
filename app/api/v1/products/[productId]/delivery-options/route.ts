export { OPTIONS } from "@/middleware/cors";
import { withApiHandler } from "@/middleware/with-api-handler";
import { purchaseService } from "@/services/purchase.service";
import { ok } from "@/utils/response";
import { productIdParamSchema } from "@/validations/catalogue.schema";
import { deliveryOptionsQuerySchema } from "@/validations/purchase.schema";

export const GET = withApiHandler<{ productId: string }>(async (request, { params }) => {
  const { productId } = productIdParamSchema.parse(params);
  const query = deliveryOptionsQuerySchema.parse({
    date: request.nextUrl.searchParams.get("date") ?? undefined,
    quantity: request.nextUrl.searchParams.get("quantity") ?? undefined,
  });

  const options = await purchaseService.getDeliveryOptions(productId, query);
  return ok(options, "Delivery options retrieved successfully");
});
