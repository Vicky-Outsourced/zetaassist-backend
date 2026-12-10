export { OPTIONS } from "@/middleware/cors";
import { withApiHandler } from "@/middleware/with-api-handler";
import { supportService } from "@/services/support.service";
import { ok } from "@/utils/response";
import { faqIdParamSchema } from "@/validations/catalogue.schema";

export const GET = withApiHandler<{ faqId: string }>(async (_request, { params }) => {
  const { faqId } = faqIdParamSchema.parse(params);
  const faq = await supportService.getFaqById(faqId);
  return ok(faq, "FAQ retrieved successfully");
});
