export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { mapsService } from "@/services/maps.service";
import { ok } from "@/utils/response";
import { reverseGeocodeQuerySchema } from "@/validations/maps.schema";

export const GET = withAuth(async (request) => {
  const query = reverseGeocodeQuerySchema.parse({
    latitude: request.nextUrl.searchParams.get("latitude"),
    longitude: request.nextUrl.searchParams.get("longitude"),
  });

  const result = await mapsService.reverseGeocode(query.latitude, query.longitude);
  return ok(result, "Location resolved successfully");
});
