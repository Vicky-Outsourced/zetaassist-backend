import type { OAuth2Client } from "google-auth-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvCache } from "@/config/env";
import { ExternalServiceError, UnauthorizedError } from "@/errors/app-error";
import { GoogleAuthAdapter } from "@/integrations/auth/google-auth.adapter";

describe("GoogleAuthAdapter", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    resetEnvCache();
    process.env.GOOGLE_CLIENT_ID_WEB = "web-client-id.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_ID_ANDROID = "android-client-id.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_ID_IOS = "ios-client-id.apps.googleusercontent.com";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    resetEnvCache();
  });

  function createMockClient(payload: Record<string, unknown> | Error): OAuth2Client {
    return {
      verifyIdToken: vi.fn().mockImplementation(async () => {
        if (payload instanceof Error) {
          throw payload;
        }
        return {
          getPayload: () => payload,
        };
      }),
    } as unknown as OAuth2Client;
  }

  const now = Math.floor(Date.now() / 1000);

  it("verifies a valid Google ID token for android", async () => {
    const mockClient = createMockClient({
      iss: "https://accounts.google.com",
      aud: "android-client-id.apps.googleusercontent.com",
      sub: "google-sub-123",
      email: "Customer@Example.com",
      email_verified: true,
      name: "Asha Kumar",
      iat: now - 10,
      exp: now + 3600,
    });

    const adapter = new GoogleAuthAdapter(mockClient);
    const identity = await adapter.verifyIdToken("valid-token", "android");

    expect(identity).toEqual({
      provider: "google",
      subjectId: "google-sub-123",
      email: "customer@example.com",
      emailVerified: true,
      name: "Asha Kumar",
    });
  });

  it("rejects invalid signature / verification failure with 401", async () => {
    const mockClient = createMockClient(new Error("Invalid token signature"));
    const adapter = new GoogleAuthAdapter(mockClient);

    await expect(adapter.verifyIdToken("bad-sig", "web")).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("rejects invalid issuer with 401", async () => {
    const mockClient = createMockClient({
      iss: "https://evil.example.com",
      sub: "google-sub-123",
      email: "user@example.com",
      email_verified: true,
      exp: now + 3600,
    });
    const adapter = new GoogleAuthAdapter(mockClient);

    await expect(adapter.verifyIdToken("bad-iss", "web")).rejects.toThrow(/issuer/i);
  });

  it("throws ExternalServiceError (503) when platform audience is not configured", async () => {
    delete process.env.GOOGLE_CLIENT_ID_IOS;
    resetEnvCache();
    const mockClient = createMockClient({});
    const adapter = new GoogleAuthAdapter(mockClient);

    await expect(adapter.verifyIdToken("token", "ios")).rejects.toBeInstanceOf(
      ExternalServiceError,
    );
  });

  it("rejects expired token with 401", async () => {
    const mockClient = createMockClient({
      iss: "https://accounts.google.com",
      sub: "google-sub-123",
      email: "user@example.com",
      email_verified: true,
      exp: now - 60,
    });
    const adapter = new GoogleAuthAdapter(mockClient);

    await expect(adapter.verifyIdToken("expired", "web")).rejects.toThrow(/expired/i);
  });

  it("rejects missing subject or unverified email", async () => {
    const missingSub = createMockClient({
      iss: "accounts.google.com",
      email: "user@example.com",
      email_verified: true,
      exp: now + 3600,
    });
    await expect(new GoogleAuthAdapter(missingSub).verifyIdToken("t", "web")).rejects.toThrow(
      /subject/i,
    );

    const unverifiedEmail = createMockClient({
      iss: "accounts.google.com",
      sub: "sub-1",
      email: "user@example.com",
      email_verified: false,
      exp: now + 3600,
    });
    await expect(new GoogleAuthAdapter(unverifiedEmail).verifyIdToken("t", "web")).rejects.toThrow(
      /verified/i,
    );
  });

  it("maps network errors to 503 ExternalServiceError", async () => {
    const mockClient = createMockClient(new Error("FetchError: network timeout"));
    const adapter = new GoogleAuthAdapter(mockClient);

    await expect(adapter.verifyIdToken("token", "web")).rejects.toBeInstanceOf(
      ExternalServiceError,
    );
  });
});
