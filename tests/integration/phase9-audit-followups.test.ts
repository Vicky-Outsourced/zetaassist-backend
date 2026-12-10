import "dotenv/config";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/config/env";
import { UnauthorizedError } from "@/errors/app-error";
import {
  NotificationType,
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
import { notificationService } from "@/services/notification.service";
import { recurringOrderService } from "@/services/recurring-order.service";
import { POST as googleLoginPost } from "../../app/api/v1/auth/google/route";
import { POST as addressesPost } from "../../app/api/v1/customers/me/addresses/route";
import { PATCH as customerPatch } from "../../app/api/v1/customers/me/route";
import { PATCH as notificationSettingsPatch } from "../../app/api/v1/notification-settings/route";

const TEST_PREFIX = "test-phase9-";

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

describe("Phase 9 Integration: Audit Follow-ups (Rollback, Completion & Preference Suppression)", () => {
  const originalJwtSecret = process.env.JWT_ACCESS_SECRET;
  const createdCustomerIds: string[] = [];
  const mockAuth = new MockGoogleAuthProvider();

  async function createCustomer(suffix: string) {
    const unique = `${suffix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const tokenKey = `${TEST_PREFIX}tok-${unique}`;
    mockAuth.register(tokenKey, {
      provider: "google",
      subjectId: `${TEST_PREFIX}sub-${unique}`,
      email: `${TEST_PREFIX}${unique}@example.com`,
      emailVerified: true,
      name: `Phase9 Customer ${suffix}`,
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
          fullAddress: "100 Cross Cut Road, Coimbatore",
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
      await prisma.notification.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
      await prisma.notificationSettings.deleteMany({
        where: { customerId: { in: createdCustomerIds } },
      });
      await prisma.recurringOrder.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
      await prisma.customer.deleteMany({ where: { id: { in: createdCustomerIds } } });
    }

    if (originalJwtSecret === undefined) {
      delete process.env.JWT_ACCESS_SECRET;
    } else {
      process.env.JWT_ACCESS_SECRET = originalJwtSecret;
    }
    resetEnvCache();
    await prisma.$disconnect();
  });

  it("rolls back notification creation when the originating transaction fails", async () => {
    const customer = await createCustomer("rollback");

    await expect(
      prisma.$transaction(async (tx) => {
        await notificationService.notifyBookingEvent(
          {
            customerId: customer.customerId,
            bookingId: "44444444-4444-4444-8444-444444444444",
            reference: "ZA-BK-20261210-9999",
            type: NotificationType.BOOKING_SUBMITTED,
          },
          tx,
        );
        throw new Error("Simulated downstream transaction failure");
      }),
    ).rejects.toThrow("Simulated downstream transaction failure");

    const count = await prisma.notification.count({
      where: { customerId: customer.customerId },
    });
    expect(count).toBe(0);
  });

  it("emits a deduplicated completion notification when a recurring schedule passes its endDate", async () => {
    const customer = await createCustomer("completion");
    const product = await prisma.product.findFirst({
      where: { isActive: true, isAvailable: true, recurringEnabled: true },
    });
    expect(product).not.toBeNull();

    const order = await prisma.recurringOrder.create({
      data: {
        reference: `ZA-RO-20261201-${Math.floor(1000 + Math.random() * 9000)}`,
        customerId: customer.customerId,
        productId: product!.id,
        addressId: customer.addressId,
        quantity: 1,
        unitSnapshot: product!.unit,
        frequency: RecurrenceFrequency.DAILY,
        deliveryDays: [],
        deliveryDates: [],
        startDate: new Date("2026-12-01T00:00:00.000Z"),
        endDate: new Date("2026-12-05T00:00:00.000Z"),
        addressSnapshot: {
          label: "Home",
          recipientName: "Recipient",
          mobile: "9876543210",
          fullAddress: "100 Cross Cut Road, Coimbatore",
          latitude: 11.018,
          longitude: 76.968,
        },
        latitude: 11.018,
        longitude: 76.968,
        status: RecurringOrderStatus.ACTIVE,
      },
    });

    const result = await recurringOrderService.generateDeliveriesForSchedule(
      order.id,
      new Date("2026-12-10T06:00:00.000Z"),
    );
    expect(result.completed).toBe(true);

    const updated = await prisma.recurringOrder.findUnique({ where: { id: order.id } });
    expect(updated?.status).toBe(RecurringOrderStatus.COMPLETED);

    const notifs = await prisma.notification.findMany({
      where: { customerId: customer.customerId, relatedRecordId: order.id },
    });
    expect(notifs).toHaveLength(1);
    expect(notifs[0]!.type).toBe(NotificationType.RECURRING_DELIVERY_STATUS_CHANGED);
    expect(notifs[0]!.title).toBe("Recurring Schedule Completed");
  });

  it("suppresses general announcement notifications when generalAnnouncements is disabled", async () => {
    const customer = await createCustomer("general-suppress");

    await notificationSettingsPatch(
      new NextRequest("http://localhost:3000/api/v1/notification-settings", {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${customer.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ generalAnnouncements: false }),
      }),
    );

    const created = await notificationService.notifyGeneralAnnouncement({
      customerId: customer.customerId,
      title: "Maintenance Window",
      message: "Scheduled maintenance tonight.",
    });
    expect(created).toBeNull();

    const count = await prisma.notification.count({
      where: { customerId: customer.customerId },
    });
    expect(count).toBe(0);
  });
});
