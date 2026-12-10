import {
  OpenAPIRegistry,
  type ResponseConfig,
  extendZodWithOpenApi,
} from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

extendZodWithOpenApi(z);

export const paginationMetaSchema = z.object({
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  total: z.number().int().min(0),
  totalPages: z.number().int().min(0),
});

export const apiErrorDetailSchema = z.object({
  field: z.string().optional(),
  message: z.string(),
});

export const apiErrorResponseSchema = z.object({
  success: z.literal(false),
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.array(apiErrorDetailSchema),
    requestId: z.string().optional(),
  }),
});

export function successEnvelopeSchema(dataSchema: z.ZodTypeAny) {
  return z.object({
    success: z.literal(true),
    data: dataSchema,
    message: z.string().optional(),
  });
}

export function paginatedEnvelopeSchema(itemSchema: z.ZodTypeAny) {
  return z.object({
    success: z.literal(true),
    data: z.array(itemSchema),
    pagination: paginationMetaSchema,
    message: z.string().optional(),
  });
}

export function registerCommonComponents(registry: OpenAPIRegistry) {
  registry.registerComponent("securitySchemes", "BearerAuth", {
    type: "http",
    scheme: "bearer",
    bearerFormat: "JWT",
    description:
      "ZetaAssist-issued HS256 JWT access token obtained from POST /api/v1/auth/google or POST /api/v1/auth/refresh.",
  });

  registry.registerComponent("securitySchemes", "RefreshCookieAuth", {
    type: "apiKey",
    in: "cookie",
    name: "za_refresh_token",
    description:
      "HttpOnly refresh token cookie set for Flutter Web clients on /api/v1/auth. Cookie-based refresh/logout requires a valid Origin or Referer header.",
  });

  registry.register("PaginationMeta", paginationMetaSchema);
  registry.register("ApiErrorDetail", apiErrorDetailSchema);
  registry.register("ApiErrorResponse", apiErrorResponseSchema);
}

export const ERROR_DESCRIPTIONS: Record<number, string> = {
  400: "Validation error or malformed request",
  401: "Authentication required or token invalid/expired",
  403: "Forbidden (e.g. untrusted Origin/Referer)",
  404: "Requested resource not found",
  409: "Conflict (e.g. duplicate cancellation request, address in use, identity conflict)",
  422: "Business rule validation failed",
  429: "Rate limit exceeded",
  502: "Upstream third-party integration error",
  503: "Service dependency unavailable",
};

export function standardErrorResponses(
  codes: number[],
): Record<number, ResponseConfig> {
  const responses: Record<number, ResponseConfig> = {};
  for (const code of codes) {
    responses[code] = {
      description: ERROR_DESCRIPTIONS[code] ?? "Error response",
      content: {
        "application/json": {
          schema: apiErrorResponseSchema,
        },
      },
    };
  }
  return responses;
}
