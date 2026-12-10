import "dotenv/config";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { REFRESH_COOKIE_NAME } from "@/auth/cookies";
import { resetEnvCache } from "@/config/env";
import { UnauthorizedError } from "@/errors/app-error";
import type {
  AuthProvider,
  ClientPlatform,
  VerifiedExternalIdentity,
} from "@/integrations/auth/auth-provider.interface";
import { setAuthProviderForTests } from "@/integrations/auth/google-auth.adapter";
import { prisma } from "@/repositories/prisma";
import { POST as googleLoginPost } from "../../app/api/v1/auth/google/route";
import { POST as logoutAllPost } from "../../app/api/v1/auth/logout-all/route";
import { POST as logoutPost } from "../../app/api/v1/auth/logout/route";
import { POST as refreshPost } from "../../app/api/v1/auth/refresh/route";
import { GET as sessionGet } from "../../app/api/v1/auth/session/route";
import {
  DELETE as customerDelete,
  GET as customerGet,
  PATCH as customerPatch,
} from "../../app/api/v1/customers/me/route";

const TEST_PREFIX = "test-stage3-";

class MockGoogleAuthProvider implements AuthProvider {
  private readonly tokens = new Map<string, VerifiedExternalIdentity>();

  register(idToken: string, identity: VerifiedExternalIdentity): void {
    this.tokens.set(idToken, identity);
  }

  async verifyIdToken(idToken: string, _platform: ClientPlatform): Promise<VerifiedExternalIdentity> {
    const match = this.tokens.get(idToken);
    if (!match) {
      throw new UnauthorizedError("Invalid mock Google token");
    }
    return match;
  }
}

describe("Stage 3 Integration: Auth & Customer Profile (PostgreSQL 18)", () => {
  const originalJwtSecret = process.env.JWT_ACCESS_SECRET;
  const originalOrigins = process.env.CORS_ALLOWED_ORIGINS;
  const createdCustomerIds: string[] = [];
  const mockProvider = new MockGoogleAuthProvider();

  beforeAll(() => {
    process.env.JWT_ACCESS_SECRET = "integration-test-jwt-secret-minimum-32-characters";
    process.env.CORS_ALLOWED_ORIGINS = "http://localhost:8080";
    resetEnvCache();
    setAuthProviderForTests(mockProvider);
  });

  afterEach(() => {
    setAuthProviderForTests(mockProvider);
  });

  afterAll(async () => {
    setAuthProviderForTests(null);

    if (createdCustomerIds.length > 0) {
      await prisma.booking.deleteMany({
        where: { customerId: { in: createdCustomerIds } },
      });
      await prisma.customer.deleteMany({
        where: { id: { in: createdCustomerIds } },
      });
    }

    if (originalJwtSecret === undefined) {
      delete process.env.JWT_ACCESS_SECRET;
    } else {
      process.env.JWT_ACCESS_SECRET = originalJwtSecret;
    }
    if (originalOrigins === undefined) {
      delete process.env.CORS_ALLOWED_ORIGINS;
    } else {
      process.env.CORS_ALLOWED_ORIGINS = originalOrigins;
    }
    resetEnvCache();
    await prisma.$disconnect();
  });

  it("creates first-time customer, logs in repeat customer, and prevents unsafe email linking", async () => {
    const sub1 = `${TEST_PREFIX}sub-1-${Date.now()}`;
    const email1 = `${TEST_PREFIX}user1-${Date.now()}@example.com`;
    mockProvider.register("token-user1", {
      provider: "google",
      subjectId: sub1,
      email: email1,
      emailVerified: true,
      name: "Priya Nair",
    });

    // First-time login (android -> refreshToken in body)
    const loginRes = await googleLoginPost(
      new NextRequest("http://localhost:3000/api/v1/auth/google", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken: "token-user1", platform: "android" }),
      }),
    );
    expect(loginRes.status).toBe(200);
    const loginBody = await loginRes.json();
    expect(loginBody.success).toBe(true);
    expect(loginBody.data.customer.email).toBe(email1);
    expect(loginBody.data.customer.mobile).toBeNull();
    expect(loginBody.data.accessToken).toBeTruthy();
    expect(loginBody.data.refreshToken).toBeTruthy();
    expect(loginBody.data.refreshTokenDelivery).toBe("body");

    const customerId = loginBody.data.customer.id as string;
    createdCustomerIds.push(customerId);
    expect(customerId).not.toBe(sub1);

    // Default notification settings created with all 6 preferences true
    const settings = await prisma.notificationSettings.findUnique({
      where: { customerId },
    });
    expect(settings).not.toBeNull();
    expect(settings?.customRequestUpdates).toBe(true);

    // Repeat login returns same internal UUID
    const repeatRes = await googleLoginPost(
      new NextRequest("http://localhost:3000/api/v1/auth/google", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken: "token-user1", platform: "android" }),
      }),
    );
    expect(repeatRes.status).toBe(200);
    const repeatBody = await repeatRes.json();
    expect(repeatBody.data.customer.id).toBe(customerId);

    // Different Google subject with same email must NOT silently link
    mockProvider.register("token-different-sub-same-email", {
      provider: "google",
      subjectId: `${TEST_PREFIX}other-sub-${Date.now()}`,
      email: email1,
      emailVerified: true,
      name: "Impostor",
    });
    const conflictRes = await googleLoginPost(
      new NextRequest("http://localhost:3000/api/v1/auth/google", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          idToken: "token-different-sub-same-email",
          platform: "android",
        }),
      }),
    );
    expect(conflictRes.status).toBe(409);
    const conflictBody = await conflictRes.json();
    expect(conflictBody.success).toBe(false);
    expect(conflictBody.error.code).toBe("ACCOUNT_IDENTITY_CONFLICT");

    // Verify no duplicate customer was created and existing account was not modified
    const matchingCustomers = await prisma.customer.findMany({ where: { email: email1 } });
    expect(matchingCustomers).toHaveLength(1);
    expect(matchingCustomers[0]?.googleSubjectId).toBe(sub1);
  });

  it("handles concurrent refresh-token race atomically and revokes all active sessions", async () => {
    const sub = `${TEST_PREFIX}sub-conc-${Date.now()}`;
    const email = `${TEST_PREFIX}conc-${Date.now()}@example.com`;
    mockProvider.register("token-conc", {
      provider: "google",
      subjectId: sub,
      email,
      emailVerified: true,
      name: "Concurrent User",
    });

    const loginRes = await googleLoginPost(
      new NextRequest("http://localhost:3000/api/v1/auth/google", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken: "token-conc", platform: "android" }),
      }),
    );
    const loginBody = await loginRes.json();
    const customerId = loginBody.data.customer.id as string;
    const initialRefreshToken = loginBody.data.refreshToken as string;
    createdCustomerIds.push(customerId);

    const [resA, resB] = await Promise.all([
      refreshPost(
        new NextRequest("http://localhost:3000/api/v1/auth/refresh", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ refreshToken: initialRefreshToken }),
        }),
      ),
      refreshPost(
        new NextRequest("http://localhost:3000/api/v1/auth/refresh", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ refreshToken: initialRefreshToken }),
        }),
      ),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 401]);

    // Both the original session and the winning concurrent session must be revoked in PostgreSQL
    const activeSessions = await prisma.customerSession.findMany({
      where: { customerId, revokedAt: null },
    });
    expect(activeSessions).toHaveLength(0);

    // The winning access token is also immediately rejected because its session was revoked
    const winningRes = resA.status === 200 ? resA : resB;
    const winningBody = await winningRes.json();
    const afterRaceSession = await sessionGet(
      new NextRequest("http://localhost:3000/api/v1/auth/session", {
        headers: { authorization: `Bearer ${winningBody.data.accessToken}` },
      }),
    );
    expect(afterRaceSession.status).toBe(401);
  });

  it("enforces Origin/Referer CSRF on cookie refresh and cookie logout while preserving mobile", async () => {
    const sub = `${TEST_PREFIX}sub-csrf-${Date.now()}`;
    const email = `${TEST_PREFIX}csrf-${Date.now()}@example.com`;
    mockProvider.register("token-csrf", {
      provider: "google",
      subjectId: sub,
      email,
      emailVerified: true,
      name: "CSRF Test User",
    });

    const webLogin = await googleLoginPost(
      new NextRequest("http://localhost:3000/api/v1/auth/google", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken: "token-csrf", platform: "web" }),
      }),
    );
    const webBody = await webLogin.json();
    createdCustomerIds.push(webBody.data.customer.id as string);
    const cookieVal = webLogin.cookies.get(REFRESH_COOKIE_NAME)!.value;

    // Missing both Origin and Referer -> 403
    const missingHeadersRes = await refreshPost(
      new NextRequest("http://localhost:3000/api/v1/auth/refresh", {
        method: "POST",
        headers: { cookie: `${REFRESH_COOKIE_NAME}=${cookieVal}` },
      }),
    );
    expect(missingHeadersRes.status).toBe(403);

    // Cookie-bearing logout with untrusted Origin -> 403
    const badLogoutRes = await logoutPost(
      new NextRequest("http://localhost:3000/api/v1/auth/logout", {
        method: "POST",
        headers: {
          authorization: `Bearer ${webBody.data.accessToken}`,
          origin: "https://evil.example.com",
          cookie: `${REFRESH_COOKIE_NAME}=${cookieVal}`,
        },
      }),
    );
    expect(badLogoutRes.status).toBe(403);

    // Missing Origin with valid Referer -> 200
    const refererRefreshRes = await refreshPost(
      new NextRequest("http://localhost:3000/api/v1/auth/refresh", {
        method: "POST",
        headers: {
          referer: "http://localhost:8080/dashboard",
          cookie: `${REFRESH_COOKIE_NAME}=${cookieVal}`,
        },
      }),
    );
    expect(refererRefreshRes.status).toBe(200);
    expect(refererRefreshRes.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(refererRefreshRes.headers.get("Vary")).toBe("Origin");
  });

  it("rotates refresh tokens, detects reuse, and supports web HttpOnly cookies + logout", async () => {
    const sub = `${TEST_PREFIX}sub-rot-${Date.now()}`;
    const email = `${TEST_PREFIX}rot-${Date.now()}@example.com`;
    mockProvider.register("token-rot", {
      provider: "google",
      subjectId: sub,
      email,
      emailVerified: true,
      name: "Karthik Raja",
    });

    // Web login -> HttpOnly cookie, no refreshToken in JSON body
    const webLoginRes = await googleLoginPost(
      new NextRequest("http://localhost:3000/api/v1/auth/google", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken: "token-rot", platform: "web" }),
      }),
    );
    expect(webLoginRes.status).toBe(200);
    const webBody = await webLoginRes.json();
    createdCustomerIds.push(webBody.data.customer.id as string);
    expect(webBody.data.refreshToken).toBeUndefined();
    expect(webBody.data.refreshTokenDelivery).toBe("cookie");

    const cookie = webLoginRes.cookies.get(REFRESH_COOKIE_NAME);
    expect(cookie?.value).toBeTruthy();
    expect(cookie?.httpOnly).toBe(true);

    // CSRF origin check blocks untrusted origin on cookie refresh
    const badOriginRes = await refreshPost(
      new NextRequest("http://localhost:3000/api/v1/auth/refresh", {
        method: "POST",
        headers: {
          origin: "https://evil.example.com",
          cookie: `${REFRESH_COOKIE_NAME}=${cookie!.value}`,
        },
      }),
    );
    expect(badOriginRes.status).toBe(403);

    // Valid cookie refresh rotates token
    const refreshRes = await refreshPost(
      new NextRequest("http://localhost:3000/api/v1/auth/refresh", {
        method: "POST",
        headers: {
          origin: "http://localhost:8080",
          cookie: `${REFRESH_COOKIE_NAME}=${cookie!.value}`,
        },
      }),
    );
    expect(refreshRes.status).toBe(200);
    const refreshBody = await refreshRes.json();
    const newAccessToken = refreshBody.data.accessToken as string;
    const rotatedCookie = refreshRes.cookies.get(REFRESH_COOKIE_NAME);
    expect(rotatedCookie?.value).toBeTruthy();
    expect(rotatedCookie?.value).not.toBe(cookie!.value);

    // Session endpoint works with new access token
    const sessionRes = await sessionGet(
      new NextRequest("http://localhost:3000/api/v1/auth/session", {
        method: "GET",
        headers: { authorization: `Bearer ${newAccessToken}` },
      }),
    );
    expect(sessionRes.status).toBe(200);

    // Reuse of old refresh token -> 401 AND revokes all active sessions for customer
    const reuseRes = await refreshPost(
      new NextRequest("http://localhost:3000/api/v1/auth/refresh", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ refreshToken: cookie!.value }),
      }),
    );
    expect(reuseRes.status).toBe(401);

    // Previously valid access token is now rejected because session was revoked
    const afterReuseSessionRes = await sessionGet(
      new NextRequest("http://localhost:3000/api/v1/auth/session", {
        method: "GET",
        headers: { authorization: `Bearer ${newAccessToken}` },
      }),
    );
    expect(afterReuseSessionRes.status).toBe(401);
  });

  it("supports logout and logout-all session revocation", async () => {
    const sub = `${TEST_PREFIX}sub-logout-${Date.now()}`;
    const email = `${TEST_PREFIX}logout-${Date.now()}@example.com`;
    mockProvider.register("token-logout", {
      provider: "google",
      subjectId: sub,
      email,
      emailVerified: true,
      name: "Meena S",
    });

    const login1 = await (
      await googleLoginPost(
        new NextRequest("http://localhost:3000/api/v1/auth/google", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ idToken: "token-logout", platform: "android" }),
        }),
      )
    ).json();
    createdCustomerIds.push(login1.data.customer.id as string);

    const login2 = await (
      await googleLoginPost(
        new NextRequest("http://localhost:3000/api/v1/auth/google", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ idToken: "token-logout", platform: "ios" }),
        }),
      )
    ).json();

    // Logout session 1 only
    const logout1Res = await logoutPost(
      new NextRequest("http://localhost:3000/api/v1/auth/logout", {
        method: "POST",
        headers: { authorization: `Bearer ${login1.data.accessToken}` },
      }),
    );
    expect(logout1Res.status).toBe(200);

    // Session 1 rejected, Session 2 still valid
    expect(
      (
        await sessionGet(
          new NextRequest("http://localhost:3000/api/v1/auth/session", {
            headers: { authorization: `Bearer ${login1.data.accessToken}` },
          }),
        )
      ).status,
    ).toBe(401);

    expect(
      (
        await sessionGet(
          new NextRequest("http://localhost:3000/api/v1/auth/session", {
            headers: { authorization: `Bearer ${login2.data.accessToken}` },
          }),
        )
      ).status,
    ).toBe(200);

    // Logout-all revokes Session 2
    const logoutAllRes = await logoutAllPost(
      new NextRequest("http://localhost:3000/api/v1/auth/logout-all", {
        method: "POST",
        headers: { authorization: `Bearer ${login2.data.accessToken}` },
      }),
    );
    expect(logoutAllRes.status).toBe(200);
    expect((await logoutAllRes.json()).data.revokedCount).toBe(1);

    expect(
      (
        await sessionGet(
          new NextRequest("http://localhost:3000/api/v1/auth/session", {
            headers: { authorization: `Bearer ${login2.data.accessToken}` },
          }),
        )
      ).status,
    ).toBe(401);
  });

  it("retrieves and updates profile, blocks protected field edits, and anonymizes on Option A deletion", async () => {
    const sub = `${TEST_PREFIX}sub-prof-${Date.now()}`;
    const email = `${TEST_PREFIX}prof-${Date.now()}@example.com`;
    mockProvider.register("token-prof", {
      provider: "google",
      subjectId: sub,
      email,
      emailVerified: true,
      name: "Initial Name",
    });

    const login = await (
      await googleLoginPost(
        new NextRequest("http://localhost:3000/api/v1/auth/google", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ idToken: "token-prof", platform: "android" }),
        }),
      )
    ).json();
    const customerId = login.data.customer.id as string;
    const accessToken = login.data.accessToken as string;
    const refreshToken = login.data.refreshToken as string;
    createdCustomerIds.push(customerId);

    // Unauthenticated request rejected
    expect(
      (await customerGet(new NextRequest("http://localhost:3000/api/v1/customers/me"))).status,
    ).toBe(401);

    // Retrieve own profile
    const getRes = await customerGet(
      new NextRequest("http://localhost:3000/api/v1/customers/me", {
        headers: { authorization: `Bearer ${accessToken}` },
      }),
    );
    expect(getRes.status).toBe(200);
    expect((await getRes.json()).data.email).toBe(email);

    // Update name and mobile
    const patchRes = await customerPatch(
      new NextRequest("http://localhost:3000/api/v1/customers/me", {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ name: "Updated Name", mobile: "9876543210" }),
      }),
    );
    expect(patchRes.status).toBe(200);
    const patchBody = await patchRes.json();
    expect(patchBody.data.name).toBe("Updated Name");
    expect(patchBody.data.mobile).toBe("9876543210");

    // Reject email / id / googleSubjectId modification
    for (const badPayload of [
      { email: "hacked@example.com" },
      { id: "00000000-0000-4000-8000-000000000000" },
      { googleSubjectId: "other-sub" },
    ]) {
      const badPatch = await customerPatch(
        new NextRequest("http://localhost:3000/api/v1/customers/me", {
          method: "PATCH",
          headers: {
            authorization: `Bearer ${accessToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify(badPayload),
        }),
      );
      expect(badPatch.status).toBe(400);
    }

    // Create a booking record to verify historical transaction preservation on deletion
    const seededService = await prisma.service.findFirst();
    expect(seededService).not.toBeNull();
    const booking = await prisma.booking.create({
      data: {
        reference: `ZA-BK-TEST-${Date.now()}`,
        customerId,
        serviceId: seededService!.id,
        serviceNameSnapshot: seededService!.name,
        serviceChargeSnapshot: seededService!.serviceCharge,
        preferredDate: new Date("2026-12-20"),
        addressSnapshot: { fullAddress: "Coimbatore" },
        latitude: "11.016800",
        longitude: "76.955800",
      },
    });

    // Deletion requires confirmation: true
    const unconfirmedDel = await customerDelete(
      new NextRequest("http://localhost:3000/api/v1/customers/me", {
        method: "DELETE",
        headers: {
          authorization: `Bearer ${accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ confirmation: false }),
      }),
    );
    expect(unconfirmedDel.status).toBe(400);

    // Execute Option A deletion
    const delRes = await customerDelete(
      new NextRequest("http://localhost:3000/api/v1/customers/me", {
        method: "DELETE",
        headers: {
          authorization: `Bearer ${accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ confirmation: true }),
      }),
    );
    expect(delRes.status).toBe(200);

    // Verify PII anonymized & deletedAt set
    const anonymized = await prisma.customer.findUnique({ where: { id: customerId } });
    expect(anonymized?.deletedAt).not.toBeNull();
    expect(anonymized?.name).toBe("Deleted Customer");
    expect(anonymized?.mobile).toBeNull();
    expect(anonymized?.email).toBe(`deleted+${customerId}@anonymized.local`);
    expect(anonymized?.googleSubjectId).toBe(`deleted:${customerId}`);

    // Historical booking preserved
    const preservedBooking = await prisma.booking.findUnique({ where: { id: booking.id } });
    expect(preservedBooking).not.toBeNull();
    expect(preservedBooking?.customerId).toBe(customerId);

    // Subsequent access-token & refresh-token requests rejected
    expect(
      (
        await customerGet(
          new NextRequest("http://localhost:3000/api/v1/customers/me", {
            headers: { authorization: `Bearer ${accessToken}` },
          }),
        )
      ).status,
    ).toBe(401);

    expect(
      (
        await refreshPost(
          new NextRequest("http://localhost:3000/api/v1/auth/refresh", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ refreshToken }),
          }),
        )
      ).status,
    ).toBe(401);

    // Returning Google user gets a brand-new internal UUID
    const reLogin = await (
      await googleLoginPost(
        new NextRequest("http://localhost:3000/api/v1/auth/google", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ idToken: "token-prof", platform: "android" }),
        }),
      )
    ).json();
    createdCustomerIds.push(reLogin.data.customer.id as string);
    expect(reLogin.data.customer.id).not.toBe(customerId);
  });
});
