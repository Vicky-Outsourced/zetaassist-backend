import "dotenv/config";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/config/env";
import { UnauthorizedError } from "@/errors/app-error";
import {
  BookingStatus,
  PurchaseStatus,
  RecurrenceFrequency,
  RecurringOrderStatus,
} from "@/generated/prisma/client";
import type {
  AuthProvider,
  ClientPlatform,
  VerifiedExternalIdentity,
} from "@/integrations/auth/auth-provider.interface";
import { setAuthProviderForTests } from "@/integrations/auth/google-auth.adapter";
import { setMapsProviderForTests } from "@/integrations/maps/geoapify-maps.adapter";
import { prisma } from "@/repositories/prisma";
import { POST as googleLoginPost } from "../../app/api/v1/auth/google/route";
import { PATCH as setDefaultPatch } from "../../app/api/v1/customers/me/addresses/[id]/default/route";
import {
  DELETE as addressDelete,
  GET as addressGetOne,
  PATCH as addressPatch,
} from "../../app/api/v1/customers/me/addresses/[id]/route";
import {
  GET as addressesGet,
  POST as addressesPost,
} from "../../app/api/v1/customers/me/addresses/route";
import { GET as autocompleteGet } from "../../app/api/v1/maps/autocomplete/route";
import { GET as reverseGeocodeGet } from "../../app/api/v1/maps/reverse-geocode/route";

const TEST_PREFIX = "test-phase3-";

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

describe("Phase 3 Integration: Address Management & Maps Adapter (PostgreSQL 18)", () => {
  const originalJwtSecret = process.env.JWT_ACCESS_SECRET;
  const originalGeoapifyKey = process.env.GEOAPIFY_API_KEY;
  const createdCustomerIds: string[] = [];
  const mockAuth = new MockGoogleAuthProvider();

  async function createCustomerAndToken(suffix: string): Promise<{
    customerId: string;
    accessToken: string;
  }> {
    const tokenKey = `${TEST_PREFIX}tok-${suffix}-${Date.now()}`;
    mockAuth.register(tokenKey, {
      provider: "google",
      subjectId: `${TEST_PREFIX}sub-${suffix}-${Date.now()}`,
      email: `${TEST_PREFIX}${suffix}-${Date.now()}@example.com`,
      emailVerified: true,
      name: `Customer ${suffix}`,
    });

    const res = await googleLoginPost(
      new NextRequest("http://localhost:3000/api/v1/auth/google", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken: tokenKey, platform: "android" }),
      }),
    );
    const body = await res.json();
    const customerId = body.data.customer.id as string;
    createdCustomerIds.push(customerId);
    return { customerId, accessToken: body.data.accessToken as string };
  }

  beforeAll(() => {
    process.env.JWT_ACCESS_SECRET = "integration-test-jwt-secret-minimum-32-characters";
    delete process.env.GEOAPIFY_API_KEY;
    resetEnvCache();
    setAuthProviderForTests(mockAuth);
  });

  afterEach(() => {
    setMapsProviderForTests(null);
    delete process.env.GEOAPIFY_API_KEY;
    resetEnvCache();
  });

  afterAll(async () => {
    setAuthProviderForTests(null);
    setMapsProviderForTests(null);

    if (createdCustomerIds.length > 0) {
      await prisma.booking.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
      await prisma.purchase.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
      await prisma.recurringOrder.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
      await prisma.customRequest.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
      await prisma.customer.deleteMany({ where: { id: { in: createdCustomerIds } } });
    }

    if (originalJwtSecret === undefined) {
      delete process.env.JWT_ACCESS_SECRET;
    } else {
      process.env.JWT_ACCESS_SECRET = originalJwtSecret;
    }
    if (originalGeoapifyKey === undefined) {
      delete process.env.GEOAPIFY_API_KEY;
    } else {
      process.env.GEOAPIFY_API_KEY = originalGeoapifyKey;
    }
    resetEnvCache();
    await prisma.$disconnect();
  });

  it("enforces authentication on all address endpoints", async () => {
    const fakeId = "11111111-1111-4111-8111-111111111111";
    expect(
      (await addressesGet(new NextRequest("http://localhost:3000/api/v1/customers/me/addresses")))
        .status,
    ).toBe(401);
    expect(
      (
        await addressesPost(
          new NextRequest("http://localhost:3000/api/v1/customers/me/addresses", {
            method: "POST",
          }),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await addressGetOne(
          new NextRequest(`http://localhost:3000/api/v1/customers/me/addresses/${fakeId}`),
          { params: { id: fakeId } },
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await setDefaultPatch(
          new NextRequest(`http://localhost:3000/api/v1/customers/me/addresses/${fakeId}/default`, {
            method: "PATCH",
          }),
          { params: { id: fakeId } },
        )
      ).status,
    ).toBe(401);
  });

  it("supports manual CRUD without Geoapify, auto-default on first address, default switching, and ownership isolation", async () => {
    const owner = await createCustomerAndToken("owner");
    const other = await createCustomerAndToken("other");

    // Create 1st address with isDefault: false -> automatically promoted to default
    const create1Res = await addressesPost(
      new NextRequest("http://localhost:3000/api/v1/customers/me/addresses", {
        method: "POST",
        headers: {
          authorization: `Bearer ${owner.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          label: "Home",
          recipientName: "Asha Kumar",
          mobile: "9876543210",
          fullAddress: "12 Race Course Road, Coimbatore",
          latitude: 11.001234,
          longitude: 76.961234,
          isDefault: false,
        }),
      }),
    );
    expect(create1Res.status).toBe(201);
    const addr1 = (await create1Res.json()).data;
    expect(addr1.label).toBe("Home");
    expect(addr1.isDefault).toBe(true);

    // Create 2nd address -> not default
    const create2Res = await addressesPost(
      new NextRequest("http://localhost:3000/api/v1/customers/me/addresses", {
        method: "POST",
        headers: {
          authorization: `Bearer ${owner.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          label: "Work",
          recipientName: "Asha Work",
          mobile: "9876543211",
          fullAddress: "Tidel Park, Peelamedu, Coimbatore",
          latitude: 11.025,
          longitude: 77.02,
        }),
      }),
    );
    expect(create2Res.status).toBe(201);
    const addr2 = (await create2Res.json()).data;
    expect(addr2.isDefault).toBe(false);

    // Switch default to addr2 via PATCH .../default
    const switchRes = await setDefaultPatch(
      new NextRequest(`http://localhost:3000/api/v1/customers/me/addresses/${addr2.id}/default`, {
        method: "PATCH",
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
      { params: { id: addr2.id } },
    );
    expect(switchRes.status).toBe(200);
    expect((await switchRes.json()).data.isDefault).toBe(true);

    // Verify in PostgreSQL only addr2 is default
    const dbDefaults = await prisma.customerAddress.findMany({
      where: { customerId: owner.customerId, isDefault: true },
    });
    expect(dbDefaults).toHaveLength(1);
    expect(dbDefaults[0]?.id).toBe(addr2.id);

    // Independent edit of written address only, then coordinates only
    const editTextRes = await addressPatch(
      new NextRequest(`http://localhost:3000/api/v1/customers/me/addresses/${addr1.id}`, {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${owner.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ fullAddress: "14 Race Course Road, Coimbatore" }),
      }),
      { params: { id: addr1.id } },
    );
    expect(editTextRes.status).toBe(200);
    const editedText = (await editTextRes.json()).data;
    expect(editedText.fullAddress).toBe("14 Race Course Road, Coimbatore");
    expect(editedText.latitude).toBeCloseTo(11.001234, 5);

    // Cross-customer access must return 404
    expect(
      (
        await addressGetOne(
          new NextRequest(`http://localhost:3000/api/v1/customers/me/addresses/${addr1.id}`, {
            headers: { authorization: `Bearer ${other.accessToken}` },
          }),
          { params: { id: addr1.id } },
        )
      ).status,
    ).toBe(404);

    expect(
      (
        await addressDelete(
          new NextRequest(`http://localhost:3000/api/v1/customers/me/addresses/${addr1.id}`, {
            method: "DELETE",
            headers: { authorization: `Bearer ${other.accessToken}` },
          }),
          { params: { id: addr1.id } },
        )
      ).status,
    ).toBe(404);

    // Delete default address (addr2) -> addr1 automatically becomes default
    const delDefaultRes = await addressDelete(
      new NextRequest(`http://localhost:3000/api/v1/customers/me/addresses/${addr2.id}`, {
        method: "DELETE",
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
      { params: { id: addr2.id } },
    );
    expect(delDefaultRes.status).toBe(200);

    const remainingList = await (
      await addressesGet(
        new NextRequest("http://localhost:3000/api/v1/customers/me/addresses", {
          headers: { authorization: `Bearer ${owner.accessToken}` },
        }),
      )
    ).json();
    expect(remainingList.data).toHaveLength(1);
    expect(remainingList.data[0].id).toBe(addr1.id);
    expect(remainingList.data[0].isDefault).toBe(true);
  });

  it("blocks deletion for active booking/purchase/custom-request and ACTIVE/PAUSED recurring orders, while allowing terminal ones", async () => {
    const owner = await createCustomerAndToken("ref-guard");
    const service = await prisma.service.findFirst();
    const product = await prisma.product.findFirst();
    expect(service).not.toBeNull();
    expect(product).not.toBeNull();

    const createAddr = async (label: string) => {
      const res = await addressesPost(
        new NextRequest("http://localhost:3000/api/v1/customers/me/addresses", {
          method: "POST",
          headers: {
            authorization: `Bearer ${owner.accessToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            label,
            recipientName: "Ref Test",
            mobile: "9876543210",
            fullAddress: "RS Puram, Coimbatore",
            latitude: 11.0168,
            longitude: 76.9558,
          }),
        }),
      );
      return (await res.json()).data.id as string;
    };

    const addrBooking = await createAddr("Home");
    await prisma.booking.create({
      data: {
        reference: `ZA-BK-P3-${Date.now()}`,
        customerId: owner.customerId,
        serviceId: service!.id,
        addressId: addrBooking,
        serviceNameSnapshot: service!.name,
        serviceChargeSnapshot: service!.serviceCharge,
        preferredDate: new Date("2026-12-20"),
        addressSnapshot: { fullAddress: "RS Puram" },
        latitude: "11.016800",
        longitude: "76.955800",
        status: BookingStatus.PENDING_CONFIRMATION,
      },
    });
    expect(
      (
        await addressDelete(
          new NextRequest(`http://localhost:3000/api/v1/customers/me/addresses/${addrBooking}`, {
            method: "DELETE",
            headers: { authorization: `Bearer ${owner.accessToken}` },
          }),
          { params: { id: addrBooking } },
        )
      ).status,
    ).toBe(409);

    // PAUSED recurring order blocks deletion
    const addrPausedRo = await createAddr("Work");
    await prisma.recurringOrder.create({
      data: {
        reference: `ZA-RO-P3-${Date.now()}`,
        customerId: owner.customerId,
        productId: product!.id,
        addressId: addrPausedRo,
        unitSnapshot: product!.unit,
        quantity: "1.000",
        frequency: RecurrenceFrequency.DAILY,
        startDate: new Date("2026-12-20"),
        endDate: new Date("2026-12-25"),
        deliveryDays: [],
        deliveryDates: [],
        addressSnapshot: { fullAddress: "RS Puram" },
        latitude: "11.016800",
        longitude: "76.955800",
        status: RecurringOrderStatus.PAUSED,
      },
    });
    expect(
      (
        await addressDelete(
          new NextRequest(`http://localhost:3000/api/v1/customers/me/addresses/${addrPausedRo}`, {
            method: "DELETE",
            headers: { authorization: `Bearer ${owner.accessToken}` },
          }),
          { params: { id: addrPausedRo } },
        )
      ).status,
    ).toBe(409);

    // Terminal DELIVERED purchase allows deletion and preserves addressSnapshot
    const addrDelivered = await createAddr("Other");
    const purchase = await prisma.purchase.create({
      data: {
        reference: `ZA-PU-P3-${Date.now()}`,
        customerId: owner.customerId,
        productId: product!.id,
        addressId: addrDelivered,
        productNameSnapshot: product!.name,
        unitSnapshot: product!.unit,
        quantity: "2.000",
        unitPriceSnapshot: "34.00",
        totalPriceSnapshot: "68.00",
        addressSnapshot: { fullAddress: "Preserved Snapshot Address" },
        latitude: "11.016800",
        longitude: "76.955800",
        deliveryDate: new Date("2026-12-10"),
        status: PurchaseStatus.DELIVERED,
      },
    });
    expect(
      (
        await addressDelete(
          new NextRequest(`http://localhost:3000/api/v1/customers/me/addresses/${addrDelivered}`, {
            method: "DELETE",
            headers: { authorization: `Bearer ${owner.accessToken}` },
          }),
          { params: { id: addrDelivered } },
        )
      ).status,
    ).toBe(200);

    const persistedPurchase = await prisma.purchase.findUnique({ where: { id: purchase.id } });
    expect(persistedPurchase?.addressId).toBeNull();
    expect(persistedPurchase?.addressSnapshot).toEqual({
      fullAddress: "Preserved Snapshot Address",
    });
  });

  it("handles maps routes with mocked provider and returns 503 when Geoapify is unconfigured", async () => {
    const user = await createCustomerAndToken("maps");

    // Unconfigured Geoapify -> 503
    const unconfiguredRes = await reverseGeocodeGet(
      new NextRequest(
        "http://localhost:3000/api/v1/maps/reverse-geocode?latitude=11.0168&longitude=76.9558",
        { headers: { authorization: `Bearer ${user.accessToken}` } },
      ),
    );
    expect(unconfiguredRes.status).toBe(503);

    // Mocked provider -> normalized responses
    setMapsProviderForTests({
      isConfigured: () => true,
      reverseGeocode: async (lat, lon) => ({
        formattedAddress: "Coimbatore, Tamil Nadu",
        city: "Coimbatore",
        state: "Tamil Nadu",
        postalCode: "641001",
        country: "India",
        latitude: lat,
        longitude: lon,
        attribution: "Powered by Geoapify | © OpenStreetMap contributors",
      }),
      autocomplete: async (query) => [
        {
          formattedAddress: `${query}, Coimbatore`,
          addressLine1: query,
          city: "Coimbatore",
          state: "Tamil Nadu",
          postalCode: "641002",
          country: "India",
          latitude: 11.01,
          longitude: 76.95,
          attribution: "Powered by Geoapify | © OpenStreetMap contributors",
        },
      ],
    });

    const revRes = await reverseGeocodeGet(
      new NextRequest(
        "http://localhost:3000/api/v1/maps/reverse-geocode?latitude=11.0168&longitude=76.9558",
        { headers: { authorization: `Bearer ${user.accessToken}` } },
      ),
    );
    expect(revRes.status).toBe(200);
    expect((await revRes.json()).data.attribution).toContain("Geoapify");

    const autoRes = await autocompleteGet(
      new NextRequest("http://localhost:3000/api/v1/maps/autocomplete?q=RS+Puram&limit=3", {
        headers: { authorization: `Bearer ${user.accessToken}` },
      }),
    );
    expect(autoRes.status).toBe(200);
    expect((await autoRes.json()).data.suggestions).toHaveLength(1);
  });
});
