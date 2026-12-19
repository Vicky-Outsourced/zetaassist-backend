export { OPTIONS } from "@/middleware/cors";
import { withOptionalAuth } from "@/middleware/with-auth";
import { storeService } from "@/services/store.service";
import { ok } from "@/utils/response";

export const GET = withOptionalAuth<{ identifier: string }>(
  async (_request, { params, auth }) => {
    const { identifier } = await params;
    const preview = await storeService.getQrPreview(identifier, auth?.customerId ?? null);
    return ok(preview, "Store preview retrieved successfully");
  },
);
