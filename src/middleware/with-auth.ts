import type { NextRequest, NextResponse } from "next/server";
import { verifyAccessToken } from "@/auth/jwt";
import { UnauthorizedError } from "@/errors/app-error";
import { type ApiHandlerContext, withApiHandler } from "@/middleware/with-api-handler";
import { sessionRepository } from "@/repositories/session.repository";
import type { AuthContext } from "@/types/auth-context";

export interface AuthenticatedApiHandlerContext<TParams = Record<string, string>>
  extends ApiHandlerContext<TParams> {
  auth: AuthContext;
}

export type AuthenticatedRouteHandler<TParams = Record<string, string>> = (
  request: NextRequest,
  context: AuthenticatedApiHandlerContext<TParams>,
) => Promise<NextResponse>;

function extractBearerToken(request: NextRequest): string {
  const authHeader = request.headers.get("authorization");
  if (!authHeader) {
    throw new UnauthorizedError("Authorization header is required");
  }

  const [scheme, token] = authHeader.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token || token.trim() === "") {
    throw new UnauthorizedError("Invalid Authorization header format");
  }

  return token.trim();
}

/**
 * Wraps protected Route Handlers: verifies Bearer JWT, confirms the underlying
 * CustomerSession is active/non-revoked and the Customer is not deleted.
 */
export function withAuth<TParams = Record<string, string>>(
  handler: AuthenticatedRouteHandler<TParams>,
) {
  return withApiHandler<TParams>(async (request, context) => {
    const token = extractBearerToken(request);
    const claims = await verifyAccessToken(token);

    const activeSession = await sessionRepository.findActiveSessionByIdAndCustomer(
      claims.sessionId,
      claims.customerId,
      new Date(),
    );

    if (!activeSession) {
      throw new UnauthorizedError("Session has expired or been revoked");
    }

    return handler(request, {
      ...context,
      auth: {
        customerId: claims.customerId,
        sessionId: claims.sessionId,
        tokenIssuedAt: claims.issuedAt,
        tokenExpiresAt: claims.expiresAt,
      },
    });
  });
}

export interface OptionalAuthApiHandlerContext<TParams = Record<string, string>>
  extends ApiHandlerContext<TParams> {
  auth: AuthContext | null;
}

export type OptionalAuthRouteHandler<TParams = Record<string, string>> = (
  request: NextRequest,
  context: OptionalAuthApiHandlerContext<TParams>,
) => Promise<NextResponse>;

/**
 * Wraps public/customer-aware Route Handlers: attaches `auth` when a valid
 * Bearer JWT + active CustomerSession are present; otherwise passes `auth: null`.
 */
export function withOptionalAuth<TParams = Record<string, string>>(
  handler: OptionalAuthRouteHandler<TParams>,
) {
  return withApiHandler<TParams>(async (request, context) => {
    const authHeader = request.headers.get("authorization");
    if (!authHeader) {
      return handler(request, { ...context, auth: null });
    }

    try {
      const token = extractBearerToken(request);
      const claims = await verifyAccessToken(token);
      const activeSession = await sessionRepository.findActiveSessionByIdAndCustomer(
        claims.sessionId,
        claims.customerId,
        new Date(),
      );
      if (!activeSession) {
        return handler(request, { ...context, auth: null });
      }
      return handler(request, {
        ...context,
        auth: {
          customerId: claims.customerId,
          sessionId: claims.sessionId,
          tokenIssuedAt: claims.issuedAt,
          tokenExpiresAt: claims.expiresAt,
        },
      });
    } catch {
      return handler(request, { ...context, auth: null });
    }
  });
}
