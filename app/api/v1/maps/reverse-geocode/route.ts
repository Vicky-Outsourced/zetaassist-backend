export { OPTIONS } from "@/middleware/cors";
import { withApiHandler } from "@/middleware/with-api-handler";
import { mapsService } from "@/services/maps.service";
import { ok } from "@/utils/response";
import { reverseGeocodeQuerySchema } from "@/validations/maps.schema";

export const GET = withApiHandler(async (request) => {
  const query = reverseGeocodeQuerySchema.parse({
    latitude: request.nextUrl.searchParams.get("latitude"),
    longitude: request.nextUrl.searchParams.get("longitude"),
  });

  const result = await mapsService.reverseGeocode(query.latitude, query.longitude);
  return ok(result, "Location resolved successfully");
});
