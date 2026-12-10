export { OPTIONS } from "@/middleware/cors";
import { withAuth } from "@/middleware/with-auth";
import { mapsService } from "@/services/maps.service";
import { ok } from "@/utils/response";
import { autocompleteQuerySchema } from "@/validations/maps.schema";

export const GET = withAuth(async (request) => {
  const query = autocompleteQuerySchema.parse({
    q: request.nextUrl.searchParams.get("q"),
    limit: request.nextUrl.searchParams.get("limit") ?? undefined,
  });

  const result = await mapsService.autocomplete(query.q, query.limit);
  return ok(result, "Address suggestions retrieved successfully");
});
