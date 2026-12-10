import { SignJWT, jwtVerify } from "jose";
import { getEnv } from "@/config/env";
import { ExternalServiceError, UnauthorizedError } from "@/errors/app-error";

export const JWT_ISSUER = "zetaassist-api";
export const JWT_AUDIENCE = "zetaassist-customer";

export interface AccessTokenClaims {
  customerId: string;
  sessionId: string;
  issuedAt: number;
  expiresAt: number;
}

function getJwtSecretBytes(): Uint8Array {
  const secret = getEnv().JWT_ACCESS_SECRET;
  if (!secret || secret.length < 32) {
    throw new ExternalServiceError(
      "JWT_ACCESS_SECRET must be configured with at least 32 characters",
    );
  }
  return new TextEncoder().encode(secret);
}

export async function signAccessToken(params: {
  customerId: string;
  sessionId: string;
}): Promise<{ token: string; expiresIn: number }> {
  const env = getEnv();
  const secret = getJwtSecretBytes();
  const expiresIn = env.JWT_ACCESS_TTL_SECONDS;

  const token = await new SignJWT({ sid: params.sessionId })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(params.customerId)
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${expiresIn}s`)
    .sign(secret);

  return { token, expiresIn };
}

export async function verifyAccessToken(token: string): Promise<AccessTokenClaims> {
  const secret = getJwtSecretBytes();

  try {
    const { payload } = await jwtVerify(token, secret, {
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      algorithms: ["HS256"],
    });

    if (
      typeof payload.sub !== "string" ||
      payload.sub.length === 0 ||
      typeof payload.sid !== "string" ||
      payload.sid.length === 0 ||
      typeof payload.iat !== "number" ||
      typeof payload.exp !== "number"
    ) {
      throw new UnauthorizedError("Invalid access token claims");
    }

    return {
      customerId: payload.sub,
      sessionId: payload.sid,
      issuedAt: payload.iat,
      expiresAt: payload.exp,
    };
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      throw error;
    }
    throw new UnauthorizedError("Invalid or expired access token");
  }
}
