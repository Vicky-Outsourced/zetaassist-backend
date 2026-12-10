import "dotenv/config";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/config/env";
import { UnauthorizedError } from "@/errors/app-error";
import {
  DayOfWeek,
  PurchaseStatus,
  QuantityModel,
  RecurrenceFrequency,
  RecurringOrderStatus,
} from "@/generated/prisma/client";
import type {
  AuthProvider,
  ClientPlatform,
  VerifiedExternalIdentity,
} from "@/integrations/auth/auth-provider.interface";
import { setAuthProviderForTests } from "@/integrations/auth/google-auth.adapter";
import { prisma } from "@/repositories/prisma";
import { recurringOrderService } from "@/services/recurring-order.service";
import { POST as googleLoginPost } from "../../app/api/v1/auth/google/route";
import { POST as addressesPost } from "../../app/api/v1/customers/me/addresses/route";
import { PATCH as customerPatch } from "../../app/api/v1/customers/me/route";
import { GET as recurringOptionsGet } from "../../app/api/v1/products/[productId]/recurring-options/route";
import { GET as purchasesGet } from "../../app/api/v1/purchases/route";
import { POST as recurringCancelPost } from "../../app/api/v1/recurring-orders/[recurringOrderId]/cancellation-requests/route";
import { GET as recurringDeliveriesGet } from "../../app/api/v1/recurring-orders/[recurringOrderId]/deliveries/route";
import { PATCH as recurringPausePatch } from "../../app/api/v1/recurring-orders/[recurringOrderId]/pause/route";
import { PATCH as recurringResumePatch } from "../../app/api/v1/recurring-orders/[recurringOrderId]/resume/route";
import { GET as recurringDetailGet } from "../../app/api/v1/recurring-orders/[recurringOrderId]/route";
import {
  GET as recurringListGet,
  POST as recurringCreatePost,
} from "../../app/api/v1/recurring-orders/route";

const TEST_PREFIX = "test-phase7-";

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

describe("Phase 7 Integration: Recurring Product Orders (PostgreSQL 18)", () => {
  const originalJwtSecret = process.env.JWT_ACCESS_SECRET;
  const createdCustomerIds: string[] = [];
  const createdProductIds: string[] = [];
  const mockAuth = new MockGoogleAuthProvider();

  async function createCustomerWithAddress(suffix: string) {
    const tokenKey = `${TEST_PREFIX}tok-${suffix}-${Date.now()}`;
    mockAuth.register(tokenKey, {
      provider: "google",
      subjectId: `${TEST_PREFIX}sub-${suffix}-${Date.now()}`,
      email: `${TEST_PREFIX}${suffix}-${Date.now()}@example.com`,
      emailVerified: true,
      name: `Recurring Customer ${suffix}`,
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
          fullAddress: "25 Saibaba Colony, Coimbatore",
          latitude: 11.028,
          longitude: 76.948,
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
      await prisma.recurringOrder.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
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

  it("enforces product recurring options, creates weekly perishable schedule + linked purchases, and exposes via purchase APIs", async () => {
    const owner = await createCustomerWithAddress("weekly");
    const stranger = await createCustomerWithAddress("stranger");

    const milk = await prisma.product.findFirst({
      where: { isActive: true, isAvailable: true, isPerishable: true, recurringEnabled: true },
    });
    expect(milk).not.toBeNull();

    // Public recurring-options endpoint
    const optsRes = await recurringOptionsGet(
      new NextRequest(`http://localhost:3000/api/v1/products/${milk!.id}/recurring-options`),
      { params: { productId: milk!.id } },
    );
    expect(optsRes.status).toBe(200);
    expect((await optsRes.json()).data.recurringEnabled).toBe(true);

    // Unsupported frequency (MONTHLY on milk which supports DAILY/WEEKLY) -> 422
    const unsupportedRes = await recurringCreatePost(
      new NextRequest("http://localhost:3000/api/v1/recurring-orders", {
        method: "POST",
        headers: {
          authorization: `Bearer ${owner.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          productId: milk!.id,
          quantity: 1,
          frequency: "monthly",
          startDate: "2026-12-20",
          endDate: "2026-12-30",
          deliveryDates: [25],
          deliverySlot: "07:00",
          addressId: owner.addressId,
        }),
      }),
    );
    expect(unsupportedRes.status).toBe(422);

    // Create WEEKLY schedule (Mon & Thu in 2026-12-21..2026-12-28 -> Dec 21, 24, 28)
    const createRes = await recurringCreatePost(
      new NextRequest("http://localhost:3000/api/v1/recurring-orders", {
        method: "POST",
        headers: {
          authorization: `Bearer ${owner.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          productId: milk!.id,
          quantity: 2,
          frequency: "weekly",
          startDate: "2026-12-21",
          endDate: "2026-12-28",
          deliveryDays: [DayOfWeek.MONDAY, DayOfWeek.THURSDAY],
          deliverySlot: "07:00",
          addressId: owner.addressId,
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const order = (await createRes.json()).data;

    expect(order.reference).toMatch(/^ZA-RO-\d{8}-\d{4}$/);
    expect(order.status).toBe(RecurringOrderStatus.ACTIVE);
    expect(order.deliveries).toHaveLength(3);
    expect(order.deliveries.map((d: { deliveryDate: string }) => d.deliveryDate)).toEqual([
      "2026-12-21",
      "2026-12-24",
      "2026-12-28",
    ]);
    expect(order.deliveries[0].status).toBe(PurchaseStatus.SUBMITTED);
    expect(order.deliveries[0].reference).toMatch(/^ZA-PU-\d{8}-\d{4}$/);

    // Generated deliveries appear in customer's /api/v1/purchases history
    const purchasesRes = await purchasesGet(
      new NextRequest("http://localhost:3000/api/v1/purchases", {
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
    );
    expect((await purchasesRes.json()).pagination.total).toBe(3);

    // Cross-customer retrieval blocked -> 404
    expect(
      (
        await recurringDetailGet(
          new NextRequest(`http://localhost:3000/api/v1/recurring-orders/${order.id}`, {
            headers: { authorization: `Bearer ${stranger.accessToken}` },
          }),
          { params: { recurringOrderId: order.id } },
        )
      ).status,
    ).toBe(404);

    // Deliveries sub-endpoint
    const delivRes = await recurringDeliveriesGet(
      new NextRequest(`http://localhost:3000/api/v1/recurring-orders/${order.id}/deliveries`, {
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
      { params: { recurringOrderId: order.id } },
    );
    expect((await delivRes.json()).data).toHaveLength(3);
  });

  it("handles monthly multi-dates (skipping Feb 31), concurrency/retry safety, price updates, and unavailable products", async () => {
    const owner = await createCustomerWithAddress("monthly");
    const prodCat = await prisma.productCategory.findFirst({ where: { isActive: true } });
    expect(prodCat).not.toBeNull();

    const rice = await prisma.product.create({
      data: {
        categoryId: prodCat!.id,
        name: `Test Monthly Rice ${Date.now()}`,
        description: "Monthly non-perishable",
        price: "100.00",
        unit: "kg",
        quantityModel: QuantityModel.WEIGHT_VOLUME,
        quantityIncrement: "0.500",
        minimumQuantity: "1.000",
        maximumQuantity: "10.000",
        isPerishable: false,
        recurringEnabled: true,
        recurrenceOptions: [RecurrenceFrequency.MONTHLY],
        isAvailable: true,
        isActive: true,
      },
    });
    createdProductIds.push(rice.id);

    // Create monthly order across Feb-Mar 2027 with dates [15, 31]
    const order = await recurringOrderService.createRecurringOrder(owner.customerId, {
      productId: rice.id,
      quantity: 2,
      frequency: RecurrenceFrequency.MONTHLY,
      startDate: "2027-02-01",
      endDate: "2027-03-31",
      deliveryDays: [],
      deliveryDates: [15, 31],
      addressId: owner.addressId,
    });

    expect(order.deliveries.map((d) => d.deliveryDate)).toEqual([
      "2027-02-15",
      "2027-03-15",
      "2027-03-31",
    ]);

    // Delete one generated delivery to simulate future pending occurrence, update price to 120.00,
    // and run concurrent generateDeliveriesForSchedule -> must generate exactly 1 (no duplicates!) at new price
    await prisma.purchase.delete({ where: { id: order.deliveries[2]!.id } });
    await prisma.product.update({ where: { id: rice.id }, data: { price: "120.00" } });

    const [gen1, gen2] = await Promise.all([
      recurringOrderService.generateDeliveriesForSchedule(order.id),
      recurringOrderService.generateDeliveriesForSchedule(order.id),
    ]);
    expect(gen1.generatedCount + gen2.generatedCount).toBe(1);

    const updatedOrder = await recurringOrderService.getRecurringOrderById(
      owner.customerId,
      order.id,
    );
    expect(updatedOrder.deliveries).toHaveLength(3);
    expect(updatedOrder.deliveries[2]!.totalAmount).toBe(240); // 2 * 120.00

    // Product becomes unavailable -> delete Mar 31 again, run generator -> 0 generated, no error
    await prisma.purchase.delete({ where: { id: updatedOrder.deliveries[2]!.id } });
    await prisma.product.update({ where: { id: rice.id }, data: { isAvailable: false } });
    const unavailableGen = await recurringOrderService.generateDeliveriesForSchedule(order.id);
    expect(unavailableGen.generatedCount).toBe(0);

    // Date range ended -> marks COMPLETED
    const afterEnd = new Date("2027-04-02T06:00:00.000Z");
    const completedGen = await recurringOrderService.generateDeliveriesForSchedule(
      order.id,
      afterEnd,
    );
    expect(completedGen.completed).toBe(true);
    const completedOrder = await recurringOrderService.getRecurringOrderById(
      owner.customerId,
      order.id,
    );
    expect(completedOrder.status).toBe(RecurringOrderStatus.COMPLETED);
  });

  it("supports pause, resume (no missed historical occurrences), and cancellation requests", async () => {
    const owner = await createCustomerWithAddress("lifecycle");
    const rice = await prisma.product.findFirst({
      where: { isActive: true, isAvailable: true, isPerishable: false, recurringEnabled: true },
    });
    expect(rice).not.toBeNull();

    // Create monthly schedule for Dec 15 & Dec 28 (using Dec 10 clock)
    const dec10 = new Date("2026-12-10T06:00:00.000Z");
    const order = await recurringOrderService.createRecurringOrder(
      owner.customerId,
      {
        productId: rice!.id,
        quantity: 1,
        frequency: RecurrenceFrequency.MONTHLY,
        startDate: "2026-12-15",
        endDate: "2026-12-30",
        deliveryDays: [],
        deliveryDates: [15, 28],
        addressId: owner.addressId,
      },
      dec10,
    );
    expect(order.deliveries).toHaveLength(2);

    // Pause active schedule
    const pauseRes = await recurringPausePatch(
      new NextRequest(`http://localhost:3000/api/v1/recurring-orders/${order.id}/pause`, {
        method: "PATCH",
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
      { params: { recurringOrderId: order.id } },
    );
    expect(pauseRes.status).toBe(200);
    expect((await pauseRes.json()).data.status).toBe(RecurringOrderStatus.PAUSED);

    // Invalid second pause -> 409
    expect(
      (
        await recurringPausePatch(
          new NextRequest(`http://localhost:3000/api/v1/recurring-orders/${order.id}/pause`, {
            method: "PATCH",
            headers: { authorization: `Bearer ${owner.accessToken}` },
          }),
          { params: { recurringOrderId: order.id } },
        )
      ).status,
    ).toBe(409);

    // Resume paused schedule -> ACTIVE, no duplicate deliveries
    const resumeRes = await recurringResumePatch(
      new NextRequest(`http://localhost:3000/api/v1/recurring-orders/${order.id}/resume`, {
        method: "PATCH",
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
      { params: { recurringOrderId: order.id } },
    );
    expect(resumeRes.status).toBe(200);
    const resumedBody = (await resumeRes.json()).data;
    expect(resumedBody.status).toBe(RecurringOrderStatus.ACTIVE);
    expect(resumedBody.deliveries).toHaveLength(2);

    // Concurrent cancellation requests -> one 201, one 409; schedule & deliveries remain intact
    const [c1, c2] = await Promise.all([
      recurringCancelPost(
        new NextRequest(
          `http://localhost:3000/api/v1/recurring-orders/${order.id}/cancellation-requests`,
          {
            method: "POST",
            headers: {
              authorization: `Bearer ${owner.accessToken}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({ reason: "Going out of town" }),
          },
        ),
        { params: { recurringOrderId: order.id } },
      ),
      recurringCancelPost(
        new NextRequest(
          `http://localhost:3000/api/v1/recurring-orders/${order.id}/cancellation-requests`,
          {
            method: "POST",
            headers: {
              authorization: `Bearer ${owner.accessToken}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({ reason: "Duplicate click" }),
          },
        ),
        { params: { recurringOrderId: order.id } },
      ),
    ]);
    expect([c1.status, c2.status].sort((a, b) => a - b)).toEqual([201, 409]);

    const listRes = await recurringListGet(
      new NextRequest("http://localhost:3000/api/v1/recurring-orders?status=ACTIVE", {
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
    );
    expect((await listRes.json()).data).toHaveLength(1);
  });
});
