import { NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/config/env";
import { ForbiddenError } from "@/errors/app-error";
import { normalizeError } from "@/errors/error-handler";

const ALLOWED_METHODS = "GET, POST, PATCH, DELETE, OPTIONS";
const ALLOWED_HEADERS = "Content-Type, Authorization";

export function resolveAllowedCorsOrigin(request: NextRequest): string | null {
  const origin = request.headers.get("origin");
  if (!origin) {
    return null;
  }

  const allowedOrigins = getEnv().CORS_ALLOWED_ORIGINS;
  return allowedOrigins.includes(origin) ? origin : null;
}

export function applyCorsHeaders(request: NextRequest, response: NextResponse): NextResponse {
  const allowedOrigin = resolveAllowedCorsOrigin(request);
  response.headers.append("Vary", "Origin");

  if (allowedOrigin) {
    response.headers.set("Access-Control-Allow-Origin", allowedOrigin);
    response.headers.set("Access-Control-Allow-Credentials", "true");
    response.headers.set("Access-Control-Allow-Methods", ALLOWED_METHODS);
    response.headers.set("Access-Control-Allow-Headers", ALLOWED_HEADERS);
  }

  return response;
}

export async function OPTIONS(request: NextRequest): Promise<NextResponse> {
  const origin = request.headers.get("origin");
  const allowedOrigin = resolveAllowedCorsOrigin(request);

  if (!origin || !allowedOrigin) {
    const normalized = normalizeError(
      new ForbiddenError("CORS origin is not allowed"),
      request.headers.get("x-request-id") ?? undefined,
    );
    const rejected = NextResponse.json(normalized.body, { status: normalized.statusCode });
    rejected.headers.append("Vary", "Origin");
    return rejected;
  }

  const response = new NextResponse(null, { status: 204 });
  response.headers.set("Access-Control-Allow-Origin", allowedOrigin);
  response.headers.set("Access-Control-Allow-Credentials", "true");
  response.headers.set("Access-Control-Allow-Methods", ALLOWED_METHODS);
  response.headers.set("Access-Control-Allow-Headers", ALLOWED_HEADERS);
  response.headers.set("Access-Control-Max-Age", "86400");
  response.headers.append("Vary", "Origin");
  return response;
}
