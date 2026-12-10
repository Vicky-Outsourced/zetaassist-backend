import "dotenv/config";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/config/env";
import { UnauthorizedError } from "@/errors/app-error";
import { BookingStatus } from "@/generated/prisma/client";
import { todayIsoDateInIst } from "@/utils/timezone";
import type {
  AuthProvider,
  ClientPlatform,
  VerifiedExternalIdentity,
} from "@/integrations/auth/auth-provider.interface";
import { setAuthProviderForTests } from "@/integrations/auth/google-auth.adapter";
import { prisma } from "@/repositories/prisma";
import { POST as googleLoginPost } from "../../app/api/v1/auth/google/route";
import {
  GET as bookingCancellationGet,
  POST as bookingCancellationPost,
} from "../../app/api/v1/bookings/[bookingId]/cancellation-requests/route";
import { GET as bookingDetailGet } from "../../app/api/v1/bookings/[bookingId]/route";
import { GET as bookingsGet, POST as bookingsPost } from "../../app/api/v1/bookings/route";
import { PATCH as addressPatch } from "../../app/api/v1/customers/me/addresses/[id]/route";
import { POST as addressesPost } from "../../app/api/v1/customers/me/addresses/route";
import { PATCH as customerPatch } from "../../app/api/v1/customers/me/route";

const TEST_PREFIX = "test-phase5-";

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

describe("Phase 5 Integration: Service Bookings (PostgreSQL 18)", () => {
  const originalJwtSecret = process.env.JWT_ACCESS_SECRET;
  const createdCustomerIds: string[] = [];
  const createdServiceIds: string[] = [];
  const mockAuth = new MockGoogleAuthProvider();

  async function createCustomerWithAddress(suffix: string, withMobile = true) {
    const tokenKey = `${TEST_PREFIX}tok-${suffix}-${Date.now()}`;
    mockAuth.register(tokenKey, {
      provider: "google",
      subjectId: `${TEST_PREFIX}sub-${suffix}-${Date.now()}`,
      email: `${TEST_PREFIX}${suffix}-${Date.now()}@example.com`,
      emailVerified: true,
      name: `Booking Customer ${suffix}`,
    });

    const loginRes = await googleLoginPost(
      new NextRequest("http://localhost:3000/api/v1/auth/google", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken: tokenKey, platform: "android" }),
      }),
    );
    const loginBody = await loginRes.json();
    const customerId = loginBody.data.customer.id as string;
    const accessToken = loginBody.data.accessToken as string;
    createdCustomerIds.push(customerId);

    if (withMobile) {
      await customerPatch(
        new NextRequest("http://localhost:3000/api/v1/customers/me", {
          method: "PATCH",
          headers: {
            authorization: `Bearer ${accessToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ mobile: "9876543210" }),
        }),
      );
    }

    const addrRes = await addressesPost(
      new NextRequest("http://localhost:3000/api/v1/customers/me/addresses", {
        method: "POST",
        headers: {
          authorization: `Bearer ${accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          label: "Home",
          recipientName: `Recipient ${suffix}`,
          mobile: "9876543210",
          fullAddress: "100 Avinashi Road, Coimbatore",
          latitude: 11.0168,
          longitude: 76.9558,
        }),
      }),
    );
    const addressId = (await addrRes.json()).data.id as string;

    return { customerId, accessToken, addressId };
  }

  beforeAll(() => {
    process.env.JWT_ACCESS_SECRET = "integration-test-jwt-secret-minimum-32-characters";
    resetEnvCache();
    setAuthProviderForTests(mockAuth);
  });

  afterAll(async () => {
    setAuthProviderForTests(null);

    if (createdCustomerIds.length > 0) {
      await prisma.booking.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
      await prisma.customer.deleteMany({ where: { id: { in: createdCustomerIds } } });
    }
    if (createdServiceIds.length > 0) {
      await prisma.service.deleteMany({ where: { id: { in: createdServiceIds } } });
    }

    if (originalJwtSecret === undefined) {
      delete process.env.JWT_ACCESS_SECRET;
    } else {
      process.env.JWT_ACCESS_SECRET = originalJwtSecret;
    }
    resetEnvCache();
    await prisma.$disconnect();
  });

  it("enforces auth, mobile-number gate, active service, address ownership, and date rules", async () => {
    // Unauthenticated
    expect(
      (
        await bookingsPost(
          new NextRequest("http://localhost:3000/api/v1/bookings", { method: "POST" }),
        )
      ).status,
    ).toBe(401);

    const activeService = await prisma.service.findFirst({ where: { isActive: true } });
    expect(activeService).not.toBeNull();

    const noMobileUser = await createCustomerWithAddress("nomobile", false);
    const otherUser = await createCustomerWithAddress("other", true);

    // Missing mobile -> 422
    const noMobileRes = await bookingsPost(
      new NextRequest("http://localhost:3000/api/v1/bookings", {
        method: "POST",
        headers: {
          authorization: `Bearer ${noMobileUser.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          serviceId: activeService!.id,
          preferredDate: "2026-12-25",
          addressId: noMobileUser.addressId,
        }),
      }),
    );
    expect(noMobileRes.status).toBe(422);

    // Inactive service -> 404
    const inactiveService = await prisma.service.create({
      data: {
        categoryId: activeService!.categoryId,
        name: `Inactive Service ${Date.now()}`,
        description: "Inactive",
        serviceCharge: "999.00",
        inclusions: [],
        isActive: false,
      },
    });
    createdServiceIds.push(inactiveService.id);

    expect(
      (
        await bookingsPost(
          new NextRequest("http://localhost:3000/api/v1/bookings", {
            method: "POST",
            headers: {
              authorization: `Bearer ${otherUser.accessToken}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({
              serviceId: inactiveService.id,
              preferredDate: "2026-12-25",
              addressId: otherUser.addressId,
            }),
          }),
        )
      ).status,
    ).toBe(404);

    // Address owned by another customer -> 404
    expect(
      (
        await bookingsPost(
          new NextRequest("http://localhost:3000/api/v1/bookings", {
            method: "POST",
            headers: {
              authorization: `Bearer ${otherUser.accessToken}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({
              serviceId: activeService!.id,
              preferredDate: "2026-12-25",
              addressId: noMobileUser.addressId,
            }),
          }),
        )
      ).status,
    ).toBe(404);

    // Past date -> 422
    expect(
      (
        await bookingsPost(
          new NextRequest("http://localhost:3000/api/v1/bookings", {
            method: "POST",
            headers: {
              authorization: `Bearer ${otherUser.accessToken}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({
              serviceId: activeService!.id,
              preferredDate: "2020-01-01",
              addressId: otherUser.addressId,
            }),
          }),
        )
      ).status,
    ).toBe(422);
  });

  it("creates booking with immutable snapshots, generates concurrent unique references, and isolates retrieval", async () => {
    const owner = await createCustomerWithAddress("owner", true);
    const stranger = await createCustomerWithAddress("stranger", true);
    const service = await prisma.service.findFirst({ where: { isActive: true } });
    expect(service).not.toBeNull();

    // Concurrent booking creation -> unique ZA-BK references
    const [res1, res2] = await Promise.all([
      bookingsPost(
        new NextRequest("http://localhost:3000/api/v1/bookings", {
          method: "POST",
          headers: {
            authorization: `Bearer ${owner.accessToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            serviceId: service!.id,
            preferredDate: "2026-12-26",
            preferredTime: "10:00",
            addressId: owner.addressId,
          }),
        }),
      ),
      bookingsPost(
        new NextRequest("http://localhost:3000/api/v1/bookings", {
          method: "POST",
          headers: {
            authorization: `Bearer ${owner.accessToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            serviceId: service!.id,
            preferredDate: "2026-12-27",
            addressId: owner.addressId,
          }),
        }),
      ),
    ]);

    expect(res1.status).toBe(201);
    expect(res2.status).toBe(201);
    const b1 = (await res1.json()).data;
    const b2 = (await res2.json()).data;
    expect(b1.reference).toMatch(/^ZA-BK-\d{8}-\d{4}$/);
    expect(b2.reference).toMatch(/^ZA-BK-\d{8}-\d{4}$/);
    expect(b1.reference).not.toBe(b2.reference);
    expect(b1.status).toBe(BookingStatus.PENDING_CONFIRMATION);
    expect(b1.serviceCharge).toBe(Number(service!.serviceCharge));

    // Edit saved address -> booking snapshot must remain unchanged
    await addressPatch(
      new NextRequest(`http://localhost:3000/api/v1/customers/me/addresses/${owner.addressId}`, {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${owner.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ fullAddress: "Completely New Address, Coimbatore" }),
      }),
      { params: { id: owner.addressId } },
    );

    const detailRes = await bookingDetailGet(
      new NextRequest(`http://localhost:3000/api/v1/bookings/${b1.id}`, {
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
      { params: { bookingId: b1.id } },
    );
    expect(detailRes.status).toBe(200);
    expect((await detailRes.json()).data.addressSnapshot.fullAddress).toBe(
      "100 Avinashi Road, Coimbatore",
    );

    // Cross-customer retrieval blocked -> 404
    expect(
      (
        await bookingDetailGet(
          new NextRequest(`http://localhost:3000/api/v1/bookings/${b1.id}`, {
            headers: { authorization: `Bearer ${stranger.accessToken}` },
          }),
          { params: { bookingId: b1.id } },
        )
      ).status,
    ).toBe(404);

    // Upcoming vs Past grouping
    await prisma.booking.update({
      where: { id: b2.id },
      data: { status: BookingStatus.COMPLETED },
    });

    const upcomingRes = await bookingsGet(
      new NextRequest("http://localhost:3000/api/v1/bookings?group=upcoming", {
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
    );
    const upcomingIds = (await upcomingRes.json()).data.map((b: { id: string }) => b.id);
    expect(upcomingIds).toContain(b1.id);
    expect(upcomingIds).not.toContain(b2.id);

    const pastRes = await bookingsGet(
      new NextRequest("http://localhost:3000/api/v1/bookings?group=past", {
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
    );
    const pastIds = (await pastRes.json()).data.map((b: { id: string }) => b.id);
    expect(pastIds).toContain(b2.id);
    expect(pastIds).not.toContain(b1.id);

    // Same-day IST booking (without preferredTime) succeeds
    const sameDayRes = await bookingsPost(
      new NextRequest("http://localhost:3000/api/v1/bookings", {
        method: "POST",
        headers: {
          authorization: `Bearer ${owner.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          serviceId: service!.id,
          preferredDate: todayIsoDateInIst(),
          addressId: owner.addressId,
        }),
      }),
    );
    expect(sameDayRes.status).toBe(201);

    // Pagination & deterministic sorting (newest first)
    const page1Res = await bookingsGet(
      new NextRequest("http://localhost:3000/api/v1/bookings?page=1&limit=1", {
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
    );
    expect(page1Res.status).toBe(200);
    const page1Body = await page1Res.json();
    expect(page1Body.data).toHaveLength(1);
    expect(page1Body.pagination).toEqual({
      page: 1,
      limit: 1,
      total: 3,
      totalPages: 3,
    });
    expect(page1Body.data[0].id).toBe((await sameDayRes.json()).data.id);
  });

  it("handles cancellation requests, prevents duplicates and concurrency races, and blocks ineligible bookings", async () => {
    const owner = await createCustomerWithAddress("cancel-owner", true);
    const stranger = await createCustomerWithAddress("cancel-stranger", true);
    const service = await prisma.service.findFirst({ where: { isActive: true } });
    expect(service).not.toBeNull();

    const createRes = await bookingsPost(
      new NextRequest("http://localhost:3000/api/v1/bookings", {
        method: "POST",
        headers: {
          authorization: `Bearer ${owner.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          serviceId: service!.id,
          preferredDate: "2026-12-28",
          addressId: owner.addressId,
        }),
      }),
    );
    const bookingId = (await createRes.json()).data.id as string;

    // Cross-customer cancellation -> 404
    expect(
      (
        await bookingCancellationPost(
          new NextRequest(
            `http://localhost:3000/api/v1/bookings/${bookingId}/cancellation-requests`,
            {
              method: "POST",
              headers: {
                authorization: `Bearer ${stranger.accessToken}`,
                "content-type": "application/json",
              },
              body: JSON.stringify({ reason: "Not mine" }),
            },
          ),
          { params: { bookingId } },
        )
      ).status,
    ).toBe(404);

    // Concurrent cancellation submissions -> one 201, one 409
    const [c1, c2] = await Promise.all([
      bookingCancellationPost(
        new NextRequest(`http://localhost:3000/api/v1/bookings/${bookingId}/cancellation-requests`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${owner.accessToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ reason: "Need to reschedule" }),
        }),
        { params: { bookingId } },
      ),
      bookingCancellationPost(
        new NextRequest(`http://localhost:3000/api/v1/bookings/${bookingId}/cancellation-requests`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${owner.accessToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ reason: "Duplicate click" }),
        }),
        { params: { bookingId } },
      ),
    ]);

    expect([c1.status, c2.status].sort((a, b) => a - b)).toEqual([201, 409]);

    // Booking status remains PENDING_CONFIRMATION while cancellation is PENDING
    const bookingDetail = await (
      await bookingDetailGet(
        new NextRequest(`http://localhost:3000/api/v1/bookings/${bookingId}`, {
          headers: { authorization: `Bearer ${owner.accessToken}` },
        }),
        { params: { bookingId } },
      )
    ).json();
    expect(bookingDetail.data.status).toBe(BookingStatus.PENDING_CONFIRMATION);
    expect(bookingDetail.data.cancellationRequest?.status).toBe("PENDING");

    // Retrieve cancellation requests list
    const listCancelRes = await bookingCancellationGet(
      new NextRequest(`http://localhost:3000/api/v1/bookings/${bookingId}/cancellation-requests`, {
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
      { params: { bookingId } },
    );
    expect(listCancelRes.status).toBe(200);
    expect((await listCancelRes.json()).data).toHaveLength(1);

    // Ineligible completed booking -> 409
    await prisma.booking.update({
      where: { id: bookingId },
      data: { status: BookingStatus.COMPLETED },
    });
    const ineligibleRes = await bookingCancellationPost(
      new NextRequest(`http://localhost:3000/api/v1/bookings/${bookingId}/cancellation-requests`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${owner.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ reason: "Too late" }),
      }),
      { params: { bookingId } },
    );
    expect(ineligibleRes.status).toBe(409);
  });
});
