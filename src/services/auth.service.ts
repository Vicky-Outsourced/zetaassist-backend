import { signAccessToken } from "@/auth/jwt";
import { generateRefreshToken, hashRefreshToken } from "@/auth/refresh-token";
import { getEnv } from "@/config/env";
import {
  AccountIdentityConflictError,
  ForbiddenError,
  UnauthorizedError,
} from "@/errors/app-error";
import { Prisma } from "@/generated/prisma/client";
import type { ClientPlatform } from "@/integrations/auth/auth-provider.interface";
import { getAuthProvider } from "@/integrations/auth/google-auth.adapter";
import { logger } from "@/logging/logger";
import { customerRepository } from "@/repositories/customer.repository";
import { prisma } from "@/repositories/prisma";
import { sessionRepository } from "@/repositories/session.repository";

export interface AuthenticatedCustomerDto {
  id: string;
  name: string;
  email: string;
  mobile: string | null;
  createdAt: string;
}

export interface AuthTokenBundleResult {
  customer: AuthenticatedCustomerDto;
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  refreshTokenExpiresInSeconds: number;
  sessionId: string;
}

export interface SessionInfoDto {
  sessionId: string;
  customerId: string;
  createdAt: string;
  expiresAt: string;
}

function getRefreshTtlSeconds(): number {
  return getEnv().REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60;
}

function isEmailUniqueConstraintError(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
    return false;
  }

  const meta = error.meta as Record<string, unknown> | undefined;
  if (!meta) {
    return error.message.toLowerCase().includes("email");
  }

  const target = meta.target;
  if (Array.isArray(target) && target.some((col) => String(col).toLowerCase() === "email")) {
    return true;
  }
  if (typeof target === "string" && target.toLowerCase().includes("email")) {
    return true;
  }

  // Prisma 7 driver-adapter errors may surface constraint fields inside driverAdapterError
  return JSON.stringify(meta).toLowerCase().includes("email");
}

export class AuthService {
  async loginWithGoogle(params: {
    idToken: string;
    platform: ClientPlatform;
  }): Promise<AuthTokenBundleResult> {
    const authProvider = getAuthProvider();
    const verified = await authProvider.verifyIdToken(params.idToken, params.platform);

    const refreshToken = generateRefreshToken();
    const refreshTokenHash = hashRefreshToken(refreshToken);
    const refreshTtlSeconds = getRefreshTtlSeconds();
    const refreshExpiresAt = new Date(Date.now() + refreshTtlSeconds * 1000);

    let customerAndSession;
    try {
      customerAndSession = await prisma.$transaction(async (tx) => {
        let existing = await customerRepository.findByGoogleSubjectId(verified.subjectId, tx);

        if (existing && existing.deletedAt !== null) {
          throw new ForbiddenError("This customer account has been deleted");
        }

        if (!existing) {
          existing = await customerRepository.createWithDefaultNotificationSettings(
            {
              name: verified.name,
              email: verified.email,
              googleSubjectId: verified.subjectId,
            },
            tx,
          );
        }

        const createdSession = await sessionRepository.createSession(
          {
            customerId: existing.id,
            refreshTokenHash,
            expiresAt: refreshExpiresAt,
          },
          tx,
        );

        return { customer: existing, session: createdSession };
      });
    } catch (error) {
      if (isEmailUniqueConstraintError(error)) {
        throw new AccountIdentityConflictError(
          "An account with this email already exists under a different Google identity",
        );
      }
      throw error;
    }

    const { customer, session } = customerAndSession;
    const { token: accessToken, expiresIn } = await signAccessToken({
      customerId: customer.id,
      sessionId: session.id,
    });

    return {
      customer: {
        id: customer.id,
        name: customer.name,
        email: customer.email,
        mobile: customer.mobile,
        createdAt: customer.createdAt.toISOString(),
      },
      accessToken,
      expiresIn,
      refreshToken,
      refreshTokenExpiresInSeconds: refreshTtlSeconds,
      sessionId: session.id,
    };
  }

  async refreshSession(rawRefreshToken: string): Promise<AuthTokenBundleResult> {
    const tokenHash = hashRefreshToken(rawRefreshToken);
    const now = new Date();

    const existingSession = await sessionRepository.findByRefreshTokenHash(tokenHash);
    if (!existingSession) {
      throw new UnauthorizedError("Invalid refresh token");
    }

    if (existingSession.revokedAt !== null) {
      await sessionRepository.revokeAllActiveSessionsForCustomer(existingSession.customerId, now);
      logger.warn(
        {
          customerId: existingSession.customerId,
          sessionId: existingSession.id,
        },
        "Refresh token reuse detected; revoked all active customer sessions",
      );
      throw new UnauthorizedError("Refresh token has been revoked");
    }

    if (existingSession.expiresAt <= now) {
      throw new UnauthorizedError("Refresh token has expired");
    }

    if (existingSession.customer.deletedAt !== null) {
      await sessionRepository.revokeAllActiveSessionsForCustomer(existingSession.customerId, now);
      throw new UnauthorizedError("Customer account is no longer active");
    }

    const newRefreshToken = generateRefreshToken();
    const newRefreshTokenHash = hashRefreshToken(newRefreshToken);
    const refreshTtlSeconds = getRefreshTtlSeconds();
    const newExpiresAt = new Date(Date.now() + refreshTtlSeconds * 1000);

    const rotationResult = await prisma.$transaction(async (tx) => {
      const revokedCount = await sessionRepository.revokeSessionById(existingSession.id, now, tx);
      if (revokedCount === 0) {
        return { rotated: false as const };
      }

      const createdSession = await sessionRepository.createSession(
        {
          customerId: existingSession.customerId,
          refreshTokenHash: newRefreshTokenHash,
          expiresAt: newExpiresAt,
        },
        tx,
      );

      return { rotated: true as const, session: createdSession };
    });

    if (!rotationResult.rotated) {
      // Concurrent rotation race: commit revocation of all active sessions outside the transaction.
      await sessionRepository.revokeAllActiveSessionsForCustomer(existingSession.customerId, now);
      logger.warn(
        {
          customerId: existingSession.customerId,
          sessionId: existingSession.id,
        },
        "Concurrent refresh token rotation detected; revoked all active customer sessions",
      );
      throw new UnauthorizedError("Refresh token has been revoked");
    }

    const newSession = rotationResult.session;
    const { token: accessToken, expiresIn } = await signAccessToken({
      customerId: existingSession.customer.id,
      sessionId: newSession.id,
    });

    return {
      customer: {
        id: existingSession.customer.id,
        name: existingSession.customer.name,
        email: existingSession.customer.email,
        mobile: existingSession.customer.mobile,
        createdAt: existingSession.customer.createdAt.toISOString(),
      },
      accessToken,
      expiresIn,
      refreshToken: newRefreshToken,
      refreshTokenExpiresInSeconds: refreshTtlSeconds,
      sessionId: newSession.id,
    };
  }

  async logoutSession(sessionId: string): Promise<void> {
    await sessionRepository.revokeSessionById(sessionId, new Date());
  }

  async logoutAllSessions(customerId: string): Promise<{ revokedCount: number }> {
    const revokedCount = await sessionRepository.revokeAllActiveSessionsForCustomer(
      customerId,
      new Date(),
    );
    return { revokedCount };
  }

  async getCurrentSession(sessionId: string, customerId: string): Promise<SessionInfoDto> {
    const session = await sessionRepository.findActiveSessionByIdAndCustomer(
      sessionId,
      customerId,
      new Date(),
    );

    if (!session) {
      throw new UnauthorizedError("Session is invalid or revoked");
    }

    return {
      sessionId: session.id,
      customerId: session.customerId,
      createdAt: session.createdAt.toISOString(),
      expiresAt: session.expiresAt.toISOString(),
    };
  }
}

export const authService = new AuthService();
