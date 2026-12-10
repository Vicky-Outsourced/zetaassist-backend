export { OPTIONS } from "@/middleware/cors";
import { withApiHandler } from "@/middleware/with-api-handler";
import { discoveryService } from "@/services/discovery.service";
import { ok } from "@/utils/response";
import { homeQuerySchema } from "@/validations/catalogue.schema";

export const GET = withApiHandler(async (request) => {
  const query = homeQuerySchema.parse({
    latitude: request.nextUrl.searchParams.get("latitude") ?? undefined,
    longitude: request.nextUrl.searchParams.get("longitude") ?? undefined,
  });

  const location =
    query.latitude !== undefined && query.longitude !== undefined
      ? { latitude: query.latitude, longitude: query.longitude }
      : undefined;

  const data = await discoveryService.getHome(location);
  return ok(data, "Homepage content retrieved successfully");
});
