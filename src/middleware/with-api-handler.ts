import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { applyCorsHeaders } from "@/middleware/cors";
import { normalizeError } from "@/errors/error-handler";
import { logger } from "@/logging/logger";

export interface ApiHandlerContext<TParams = Record<string, string>> {
  requestId: string;
  params: TParams;
}

export type RouteHandler<TParams = Record<string, string>> = (
  request: NextRequest,
  context: ApiHandlerContext<TParams>,
) => Promise<NextResponse>;

type NextRouteContext<TParams> = {
  params?: Promise<TParams> | TParams;
};

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Cache-Control": "no-store",
};

function applySecurityHeaders(response: NextResponse, requestId: string): NextResponse {
  response.headers.set("X-Request-Id", requestId);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    if (!response.headers.has(key)) {
      response.headers.set(key, value);
    }
  }
  return response;
}

/**
 * Wraps Next.js Route Handlers with request ID tracking, structured logging,
 * security headers, and centralized error normalization.
 */
export function withApiHandler<TParams = Record<string, string>>(handler: RouteHandler<TParams>) {
  return async (
    request: NextRequest,
    routeContext?: NextRouteContext<TParams>,
  ): Promise<NextResponse> => {
    const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
    const startTime = Date.now();

    try {
      const resolvedParams = routeContext?.params
        ? await routeContext.params
        : ({} as TParams);

      const response = await handler(request, {
        requestId,
        params: resolvedParams,
      });

      logger.info(
        {
          requestId,
          method: request.method,
          path: request.nextUrl.pathname,
          statusCode: response.status,
          durationMs: Date.now() - startTime,
        },
        "API request completed",
      );

      return applyCorsHeaders(request, applySecurityHeaders(response, requestId));
    } catch (error) {
      const normalized = normalizeError(error, requestId);

      logger.warn(
        {
          requestId,
          method: request.method,
          path: request.nextUrl.pathname,
          statusCode: normalized.statusCode,
          errorCode: normalized.body.error.code,
          durationMs: Date.now() - startTime,
        },
        "API request failed",
      );

      const response = NextResponse.json(normalized.body, { status: normalized.statusCode });
      return applyCorsHeaders(request, applySecurityHeaders(response, requestId));
    }
  };
}
