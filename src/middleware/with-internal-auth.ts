import crypto from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/config/env";
import { BadRequestError, ExternalServiceError, UnauthorizedError } from "@/errors/app-error";
import { type ApiHandlerContext, withApiHandler } from "@/middleware/with-api-handler";

export const VERIFIED_INTERNAL_SERVICE_ACTOR = "service:internal-ops";

export interface InternalApiHandlerContext<TParams = Record<string, string>>
  extends ApiHandlerContext<TParams> {
  /** Verified server-to-server service identity (never client-supplied). */
  internalActor: typeof VERIFIED_INTERNAL_SERVICE_ACTOR;
}

export type InternalRouteHandler<TParams = Record<string, string>> = (
  request: NextRequest,
  context: InternalApiHandlerContext<TParams>,
) => Promise<NextResponse>;

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Protects `/api/v1/internal/*` server-to-server routes via `X-Internal-Api-Key`.
 * Rejects untrusted client-supplied `X-Internal-Actor` headers and always
 * attributes audit records to `service:internal-ops` until Admin SSO exists.
 */
export function withInternalAuth<TParams = Record<string, string>>(
  handler: InternalRouteHandler<TParams>,
) {
  return withApiHandler<TParams>(async (request, context) => {
    const configuredKey =
      getEnv().INTERNAL_ADMIN_API_KEY ?? process.env.INTERNAL_ADMIN_API_KEY;
    if (!configuredKey) {
      throw new ExternalServiceError("Internal operational API key is not configured");
    }

    if (request.headers.has("x-internal-actor")) {
      throw new BadRequestError("Untrusted actor headers are not permitted");
    }

    const providedKey = request.headers.get("x-internal-api-key");
    if (!providedKey || !timingSafeEqualString(providedKey, configuredKey)) {
      throw new UnauthorizedError("Invalid or missing internal API key");
    }

    return handler(request, {
      ...context,
      internalActor: VERIFIED_INTERNAL_SERVICE_ACTOR,
    });
  });
}
