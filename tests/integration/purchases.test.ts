import "dotenv/config";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/config/env";
import { UnauthorizedError } from "@/errors/app-error";
import { PurchaseStatus, QuantityModel } from "@/generated/prisma/client";
import type {
  AuthProvider,
  ClientPlatform,
  VerifiedExternalIdentity,
} from "@/integrations/auth/auth-provider.interface";
import { setAuthProviderForTests } from "@/integrations/auth/google-auth.adapter";
import { prisma } from "@/repositories/prisma";
import { purchaseService } from "@/services/purchase.service";
import { POST as googleLoginPost } from "../../app/api/v1/auth/google/route";
import { PATCH as addressPatch } from "../../app/api/v1/customers/me/addresses/[id]/route";
import { POST as addressesPost } from "../../app/api/v1/customers/me/addresses/route";
import { PATCH as customerPatch } from "../../app/api/v1/customers/me/route";
import { GET as deliveryOptionsGet } from "../../app/api/v1/products/[productId]/delivery-options/route";
import {
  GET as purchaseCancellationGet,
  POST as purchaseCancellationPost,
} from "../../app/api/v1/purchases/[purchaseId]/cancellation-requests/route";
import { GET as purchaseDetailGet } from "../../app/api/v1/purchases/[purchaseId]/route";
import { GET as purchasesGet, POST as purchasesPost } from "../../app/api/v1/purchases/route";

const TEST_PREFIX = "test-phase6-";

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

describe("Phase 6 Integration: Product Purchases & Perishable Delivery Rules (PostgreSQL 18)", () => {
  const originalJwtSecret = process.env.JWT_ACCESS_SECRET;
  const createdCustomerIds: string[] = [];
  const createdProductIds: string[] = [];
  const mockAuth = new MockGoogleAuthProvider();

  async function createCustomerWithAddress(suffix: string, withMobile = true) {
    const tokenKey = `${TEST_PREFIX}tok-${suffix}-${Date.now()}`;
    mockAuth.register(tokenKey, {
      provider: "google",
      subjectId: `${TEST_PREFIX}sub-${suffix}-${Date.now()}`,
      email: `${TEST_PREFIX}${suffix}-${Date.now()}@example.com`,
      emailVerified: true,
      name: `Purchase Customer ${suffix}`,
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
          fullAddress: "50 Cross Cut Road, Coimbatore",
          latitude: 11.018,
          longitude: 76.968,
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
      await prisma.purchase.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
      await prisma.customer.deleteMany({ where: { id: { in: createdCustomerIds } } });
    }
    if (createdProductIds.length > 0) {
      await prisma.product.deleteMany({ where: { id: { in: createdProductIds } } });
    }

    if (originalJwtSecret === undefined) {
      delete process.env.JWT_ACCESS_SECRET;
    } else {
      process.env.JWT_ACCESS_SECRET = originalJwtSecret;
    }
    resetEnvCache();
    await prisma.$disconnect();
  });

  it("enforces auth, mobile gate, availability, ownership, quantity, and rejects client price tampering", async () => {
    expect(
      (
        await purchasesPost(
          new NextRequest("http://localhost:3000/api/v1/purchases", { method: "POST" }),
        )
      ).status,
    ).toBe(401);

    const prodCat = await prisma.productCategory.findFirst({ where: { isActive: true } });
    expect(prodCat).not.toBeNull();

    const oosProduct = await prisma.product.create({
      data: {
        categoryId: prodCat!.id,
        name: `OOS Product ${Date.now()}`,
        description: "Unavailable",
        price: "100.00",
        unit: "pack",
        quantityModel: QuantityModel.FIXED,
        quantityIncrement: "1.000",
        minimumQuantity: "1.000",
        maximumQuantity: "5.000",
        isPerishable: false,
        isAvailable: false,
        isActive: true,
      },
    });
    createdProductIds.push(oosProduct.id);

    const activeProduct = await prisma.product.findFirst({
      where: { isActive: true, isAvailable: true, isPerishable: false },
    });
    expect(activeProduct).not.toBeNull();

    const noMobile = await createCustomerWithAddress("nomobile", false);
    const buyer = await createCustomerWithAddress("buyer", true);

    // Missing mobile -> 422
    expect(
      (
        await purchasesPost(
          new NextRequest("http://localhost:3000/api/v1/purchases", {
            method: "POST",
            headers: {
              authorization: `Bearer ${noMobile.accessToken}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({
              productId: activeProduct!.id,
              quantity: 1,
              addressId: noMobile.addressId,
              deliveryDate: "2026-12-25",
            }),
          }),
        )
      ).status,
    ).toBe(422);

    // Out-of-stock -> 422
    expect(
      (
        await purchasesPost(
          new NextRequest("http://localhost:3000/api/v1/purchases", {
            method: "POST",
            headers: {
              authorization: `Bearer ${buyer.accessToken}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({
              productId: oosProduct.id,
              quantity: 1,
              addressId: buyer.addressId,
              deliveryDate: "2026-12-25",
            }),
          }),
        )
      ).status,
    ).toBe(422);

    // Address owned by another customer -> 404
    expect(
      (
        await purchasesPost(
          new NextRequest("http://localhost:3000/api/v1/purchases", {
            method: "POST",
            headers: {
              authorization: `Bearer ${buyer.accessToken}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({
              productId: activeProduct!.id,
              quantity: 1,
              addressId: noMobile.addressId,
              deliveryDate: "2026-12-25",
            }),
          }),
        )
      ).status,
    ).toBe(404);

    // Client-supplied unitPrice / status rejected by .strict() -> 400
    expect(
      (
        await purchasesPost(
          new NextRequest("http://localhost:3000/api/v1/purchases", {
            method: "POST",
            headers: {
              authorization: `Bearer ${buyer.accessToken}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({
              productId: activeProduct!.id,
              quantity: 1,
              addressId: buyer.addressId,
              deliveryDate: "2026-12-25",
              unitPrice: 1,
            }),
          }),
        )
      ).status,
    ).toBe(400);
  });

  it("creates perishable & non-perishable purchases with exact totals, concurrent references, and immutable snapshots", async () => {
    const owner = await createCustomerWithAddress("owner", true);
    const stranger = await createCustomerWithAddress("stranger", true);

    const perishable = await prisma.product.findFirst({
      where: { isActive: true, isAvailable: true, isPerishable: true },
    });
    const nonPerishable = await prisma.product.findFirst({
      where: { isActive: true, isAvailable: true, isPerishable: false },
    });
    expect(perishable).not.toBeNull();
    expect(nonPerishable).not.toBeNull();

    // Public delivery options endpoint
    const optsRes = await deliveryOptionsGet(
      new NextRequest(
        `http://localhost:3000/api/v1/products/${perishable!.id}/delivery-options?date=2026-12-26&quantity=2`,
      ),
      { params: { productId: perishable!.id } },
    );
    expect(optsRes.status).toBe(200);
    expect((await optsRes.json()).data.eligibleSlots).toHaveLength(15);

    // Concurrent purchase submissions -> unique ZA-PU references
    const [p1Res, p2Res] = await Promise.all([
      purchasesPost(
        new NextRequest("http://localhost:3000/api/v1/purchases", {
          method: "POST",
          headers: {
            authorization: `Bearer ${owner.accessToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            productId: perishable!.id,
            quantity: 3,
            addressId: owner.addressId,
            deliveryDate: "2026-12-26",
            deliverySlot: "08:00",
          }),
        }),
      ),
      purchasesPost(
        new NextRequest("http://localhost:3000/api/v1/purchases", {
          method: "POST",
          headers: {
            authorization: `Bearer ${owner.accessToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            productId: nonPerishable!.id,
            quantity: 1.5,
            addressId: owner.addressId,
            deliveryDate: "2026-12-27",
          }),
        }),
      ),
    ]);

    expect(p1Res.status).toBe(201);
    expect(p2Res.status).toBe(201);
    const p1 = (await p1Res.json()).data;
    const p2 = (await p2Res.json()).data;

    expect(p1.reference).toMatch(/^ZA-PU-\d{8}-\d{4}$/);
    expect(p2.reference).toMatch(/^ZA-PU-\d{8}-\d{4}$/);
    expect(p1.reference).not.toBe(p2.reference);
    expect(p1.status).toBe(PurchaseStatus.SUBMITTED);
    expect(p1.deliverySlot).toBe("08:00");
    expect(p1.totalAmount).toBe(Number(perishable!.price) * 3);
    expect(p2.deliverySlot).toBeNull();
    expect(p2.totalAmount).toBe(Number(nonPerishable!.price) * 1.5);

    // Edit address -> snapshot preserved
    await addressPatch(
      new NextRequest(`http://localhost:3000/api/v1/customers/me/addresses/${owner.addressId}`, {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${owner.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ fullAddress: "Mutated Address" }),
      }),
      { params: { id: owner.addressId } },
    );

    const detailRes = await purchaseDetailGet(
      new NextRequest(`http://localhost:3000/api/v1/purchases/${p1.id}`, {
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
      { params: { purchaseId: p1.id } },
    );
    expect(detailRes.status).toBe(200);
    expect((await detailRes.json()).data.addressSnapshot.fullAddress).toBe(
      "50 Cross Cut Road, Coimbatore",
    );

    // Cross-customer isolation -> 404
    expect(
      (
        await purchaseDetailGet(
          new NextRequest(`http://localhost:3000/api/v1/purchases/${p1.id}`, {
            headers: { authorization: `Bearer ${stranger.accessToken}` },
          }),
          { params: { purchaseId: p1.id } },
        )
      ).status,
    ).toBe(404);

    // Status filter + pagination
    const listRes = await purchasesGet(
      new NextRequest("http://localhost:3000/api/v1/purchases?status=SUBMITTED&page=1&limit=1", {
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
    );
    const listBody = await listRes.json();
    expect(listBody.data).toHaveLength(1);
    expect(listBody.pagination.total).toBe(2);
  });

  it("enforces deterministic 8:30 PM IST cutoff on perishable purchases via controllable clock", async () => {
    const owner = await createCustomerWithAddress("cutoff", true);
    const perishable = await prisma.product.findFirst({
      where: { isActive: true, isAvailable: true, isPerishable: true },
    });
    expect(perishable).not.toBeNull();

    // 2026-12-09 20:30:00 IST (15:00:00 UTC) -> same-day rejected, next day accepted
    const atCutoff = new Date("2026-12-09T15:00:00.000Z");

    await expect(
      purchaseService.createPurchase(
        owner.customerId,
        {
          productId: perishable!.id,
          quantity: 1,
          addressId: owner.addressId,
          deliveryDate: "2026-12-09",
          deliverySlot: "20:00",
        },
        atCutoff,
      ),
    ).rejects.toThrow(/8:30 PM IST/i);

    const nextDay = await purchaseService.createPurchase(
      owner.customerId,
      {
        productId: perishable!.id,
        quantity: 1,
        addressId: owner.addressId,
        deliveryDate: "2026-12-10",
        deliverySlot: "06:00",
      },
      atCutoff,
    );
    expect(nextDay.deliveryDate).toBe("2026-12-10");
    expect(nextDay.deliverySlot).toBe("06:00");
  });

  it("handles purchase cancellation requests, concurrency, and ineligible statuses", async () => {
    const owner = await createCustomerWithAddress("cancel-owner", true);
    const stranger = await createCustomerWithAddress("cancel-stranger", true);
    const nonPerishable = await prisma.product.findFirst({
      where: { isActive: true, isAvailable: true, isPerishable: false },
    });
    expect(nonPerishable).not.toBeNull();

    const createRes = await purchasesPost(
      new NextRequest("http://localhost:3000/api/v1/purchases", {
        method: "POST",
        headers: {
          authorization: `Bearer ${owner.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          productId: nonPerishable!.id,
          quantity: 1,
          addressId: owner.addressId,
          deliveryDate: "2026-12-28",
        }),
      }),
    );
    const purchaseId = (await createRes.json()).data.id as string;

    // Cross-customer cancellation -> 404
    expect(
      (
        await purchaseCancellationPost(
          new NextRequest(
            `http://localhost:3000/api/v1/purchases/${purchaseId}/cancellation-requests`,
            {
              method: "POST",
              headers: {
                authorization: `Bearer ${stranger.accessToken}`,
                "content-type": "application/json",
              },
              body: JSON.stringify({ reason: "Not mine" }),
            },
          ),
          { params: { purchaseId } },
        )
      ).status,
    ).toBe(404);

    // Concurrent cancellation submissions -> one 201, one 409
    const [c1, c2] = await Promise.all([
      purchaseCancellationPost(
        new NextRequest(
          `http://localhost:3000/api/v1/purchases/${purchaseId}/cancellation-requests`,
          {
            method: "POST",
            headers: {
              authorization: `Bearer ${owner.accessToken}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({ reason: "Ordered wrong weight" }),
          },
        ),
        { params: { purchaseId } },
      ),
      purchaseCancellationPost(
        new NextRequest(
          `http://localhost:3000/api/v1/purchases/${purchaseId}/cancellation-requests`,
          {
            method: "POST",
            headers: {
              authorization: `Bearer ${owner.accessToken}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({ reason: "Duplicate click" }),
          },
        ),
        { params: { purchaseId } },
      ),
    ]);

    expect([c1.status, c2.status].sort((a, b) => a - b)).toEqual([201, 409]);

    // Purchase status remains SUBMITTED while cancellation is PENDING
    const detailBody = await (
      await purchaseDetailGet(
        new NextRequest(`http://localhost:3000/api/v1/purchases/${purchaseId}`, {
          headers: { authorization: `Bearer ${owner.accessToken}` },
        }),
        { params: { purchaseId } },
      )
    ).json();
    expect(detailBody.data.status).toBe(PurchaseStatus.SUBMITTED);
    expect(detailBody.data.cancellationRequest?.status).toBe("PENDING");

    const listCancel = await purchaseCancellationGet(
      new NextRequest(`http://localhost:3000/api/v1/purchases/${purchaseId}/cancellation-requests`, {
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
      { params: { purchaseId } },
    );
    expect((await listCancel.json()).data).toHaveLength(1);

    // Delivered purchase cannot be cancelled -> 409
    await prisma.purchase.update({
      where: { id: purchaseId },
      data: { status: PurchaseStatus.DELIVERED },
    });
    const deliveredCancel = await purchaseCancellationPost(
      new NextRequest(
        `http://localhost:3000/api/v1/purchases/${purchaseId}/cancellation-requests`,
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${owner.accessToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ reason: "Already delivered" }),
        },
      ),
      { params: { purchaseId } },
    );
    expect(deliveredCancel.status).toBe(409);
  });
});
