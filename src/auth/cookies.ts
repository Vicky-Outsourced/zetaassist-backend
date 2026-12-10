import type { NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/config/env";
import { ForbiddenError } from "@/errors/app-error";

export const REFRESH_COOKIE_NAME = "za_refresh_token";

export function getRefreshCookieOptions(maxAgeSeconds: number) {
  const env = getEnv();
  const isSecure = env.NODE_ENV === "production" || env.NODE_ENV === "staging";

  return {
    httpOnly: true,
    secure: isSecure,
    sameSite: "lax" as const,
    path: "/api/v1/auth",
    maxAge: maxAgeSeconds,
  };
}

export function setRefreshTokenCookie(
  response: NextResponse,
  refreshToken: string,
  maxAgeSeconds: number,
): void {
  response.cookies.set(
    REFRESH_COOKIE_NAME,
    refreshToken,
    getRefreshCookieOptions(maxAgeSeconds),
  );
}

export function clearRefreshTokenCookie(response: NextResponse): void {
  response.cookies.set(REFRESH_COOKIE_NAME, "", getRefreshCookieOptions(0));
}

function parseExactOrigin(rawOrigin: string): string | null {
  try {
    const parsed = new URL(rawOrigin);
    if (parsed.origin === "null" || parsed.origin !== rawOrigin) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function parseRefererOrigin(rawReferer: string): string | null {
  try {
    const parsed = new URL(rawReferer);
    if (parsed.origin === "null") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Enforces strict CSRF origin validation when browser cookies are used:
 * 1. Validates Origin against CORS_ALLOWED_ORIGINS (rejecting malformed or untrusted origins).
 * 2. If Origin is absent, validates Referer against CORS_ALLOWED_ORIGINS.
 * 3. Rejects requests when neither header provides a trusted origin.
 */
export function assertValidCookieOrigin(request: NextRequest): void {
  const allowedOrigins = getEnv().CORS_ALLOWED_ORIGINS;
  const originHeader = request.headers.get("origin");

  if (originHeader !== null) {
    const normalizedOrigin = parseExactOrigin(originHeader);
    if (!normalizedOrigin) {
      throw new ForbiddenError("Malformed request Origin header");
    }
    if (!allowedOrigins.includes(normalizedOrigin)) {
      throw new ForbiddenError("Cross-origin cookie request is not permitted");
    }
    return;
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader !== null) {
    const refererOrigin = parseRefererOrigin(refererHeader);
    if (!refererOrigin || !allowedOrigins.includes(refererOrigin)) {
      throw new ForbiddenError("Untrusted request Referer for cookie-authenticated request");
    }
    return;
  }

  throw new ForbiddenError(
    "Origin or Referer header is required for cookie-authenticated requests",
  );
}
