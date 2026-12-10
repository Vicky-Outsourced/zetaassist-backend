import { SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { JWT_AUDIENCE, JWT_ISSUER, signAccessToken, verifyAccessToken } from "@/auth/jwt";
import { resetEnvCache } from "@/config/env";
import { UnauthorizedError } from "@/errors/app-error";

describe("JWT access tokens", () => {
  const originalEnv = { ...process.env };
  const secret = "test-jwt-access-secret-minimum-32-chars-long";

  beforeEach(() => {
    resetEnvCache();
    process.env.JWT_ACCESS_SECRET = secret;
    process.env.JWT_ACCESS_TTL_SECONDS = "3600";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    resetEnvCache();
  });

  it("signs and verifies a valid access token", async () => {
    const { token, expiresIn } = await signAccessToken({
      customerId: "11111111-1111-4111-8111-111111111111",
      sessionId: "22222222-2222-4222-8222-222222222222",
    });

    expect(expiresIn).toBe(3600);
    const claims = await verifyAccessToken(token);
    expect(claims.customerId).toBe("11111111-1111-4111-8111-111111111111");
    expect(claims.sessionId).toBe("22222222-2222-4222-8222-222222222222");
  });

  it("rejects an expired access token", async () => {
    const expiredToken = await new SignJWT({ sid: "sess-1" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("cust-1")
      .setIssuer(JWT_ISSUER)
      .setAudience(JWT_AUDIENCE)
      .setIssuedAt(Math.floor(Date.now() / 1000) - 120)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(new TextEncoder().encode(secret));

    await expect(verifyAccessToken(expiredToken)).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("rejects an access token signed with a different secret", async () => {
    const otherToken = await new SignJWT({ sid: "sess-1" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("cust-1")
      .setIssuer(JWT_ISSUER)
      .setAudience(JWT_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode("another-completely-different-32-char-secret"));

    await expect(verifyAccessToken(otherToken)).rejects.toBeInstanceOf(UnauthorizedError);
  });
});
