export { OPTIONS } from "@/middleware/cors";
import { withApiHandler } from "@/middleware/with-api-handler";
import { offerService } from "@/services/offer.service";
import { ok } from "@/utils/response";

export const GET = withApiHandler(async () => {
  const banners = await offerService.listActiveBanners();
  return ok(banners, "Promotional banners retrieved successfully");
});
