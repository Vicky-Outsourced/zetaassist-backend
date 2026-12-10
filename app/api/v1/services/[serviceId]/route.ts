export { OPTIONS } from "@/middleware/cors";
import { withApiHandler } from "@/middleware/with-api-handler";
import { serviceCatalogueService } from "@/services/service-catalogue.service";
import { ok } from "@/utils/response";
import { serviceIdParamSchema } from "@/validations/catalogue.schema";

export const GET = withApiHandler<{ serviceId: string }>(async (_request, { params }) => {
  const { serviceId } = serviceIdParamSchema.parse(params);
  const service = await serviceCatalogueService.getServiceById(serviceId);
  return ok(service, "Service details retrieved successfully");
});
