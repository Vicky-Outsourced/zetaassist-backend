export { OPTIONS } from "@/middleware/cors";
import { withApiHandler } from "@/middleware/with-api-handler";
import { offerService } from "@/services/offer.service";
import { ok } from "@/utils/response";
import { offerIdParamSchema } from "@/validations/catalogue.schema";

export const GET = withApiHandler<{ offerId: string }>(async (_request, { params }) => {
  const { offerId } = offerIdParamSchema.parse(params);
  const offer = await offerService.getValidOfferById(offerId);
  return ok(offer, "Offer details retrieved successfully");
});
