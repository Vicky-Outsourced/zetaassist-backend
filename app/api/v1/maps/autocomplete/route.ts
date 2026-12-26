export { OPTIONS } from "@/middleware/cors";
import { withApiHandler } from "@/middleware/with-api-handler";
import { mapsService } from "@/services/maps.service";
import { ok } from "@/utils/response";
import { autocompleteQuerySchema } from "@/validations/maps.schema";

export const GET = withApiHandler(async (request) => {
  const query = autocompleteQuerySchema.parse({
    q: request.nextUrl.searchParams.get("q"),
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });

  const result = await mapsService.autocomplete(query.q, query.limit);
  return ok(result, "Address suggestions retrieved successfully");
});
