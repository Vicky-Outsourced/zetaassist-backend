import "dotenv/config";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/config/env";
import { UnauthorizedError } from "@/errors/app-error";
import {
  CancellationRequestStatus,
  CustomRequestStatus,
  NotificationRelatedType,
  NotificationType,
  RecurrenceFrequency,
} from "@/generated/prisma/client";
import type {
  AuthProvider,
  ClientPlatform,
  VerifiedExternalIdentity,
} from "@/integrations/auth/auth-provider.interface";
import { setAuthProviderForTests } from "@/integrations/auth/google-auth.adapter";
import { prisma } from "@/repositories/prisma";
import { notificationService } from "@/services/notification.service";
import { POST as googleLoginPost } from "../../app/api/v1/auth/google/route";
import { POST as bookingsPost } from "../../app/api/v1/bookings/route";
import { POST as customRequestCancelPost } from "../../app/api/v1/custom-requests/[requestId]/cancellation-requests/route";
import { GET as customRequestDetailGet } from "../../app/api/v1/custom-requests/[requestId]/route";
import {
  GET as customRequestsGet,
  POST as customRequestsPost,
} from "../../app/api/v1/custom-requests/route";
import {
  PATCH as addressPatch,
  GET as _addressDetailGet,
} from "../../app/api/v1/customers/me/addresses/[id]/route";
import { POST as addressesPost } from "../../app/api/v1/customers/me/addresses/route";
import { PATCH as customerPatch } from "../../app/api/v1/customers/me/route";
import {
  GET as notificationSettingsGet,
  PATCH as notificationSettingsPatch,
} from "../../app/api/v1/notification-settings/route";
import { PATCH as notificationReadPatch } from "../../app/api/v1/notifications/[notificationId]/read/route";
import { DELETE as notificationDelete } from "../../app/api/v1/notifications/[notificationId]/route";
import { PATCH as notificationsReadAllPatch } from "../../app/api/v1/notifications/read-all/route";
import {
  DELETE as notificationsClearDelete,
  GET as notificationsListGet,
} from "../../app/api/v1/notifications/route";
import { GET as notificationsUnreadCountGet } from "../../app/api/v1/notifications/unread-count/route";
import { POST as purchasesPost } from "../../app/api/v1/purchases/route";
import { PATCH as recurringPausePatch } from "../../app/api/v1/recurring-orders/[recurringOrderId]/pause/route";
import { PATCH as recurringResumePatch } from "../../app/api/v1/recurring-orders/[recurringOrderId]/resume/route";
import { POST as recurringCreatePost } from "../../app/api/v1/recurring-orders/route";

const TEST_PREFIX = "test-phase8-";

function futureIstDate(daysAhead: number): string {
  const target = new Date(Date.now() + daysAhead * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(target);
}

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

describe("Phase 8 Integration: Notifications, Settings & Get Anything Done (PostgreSQL 18)", () => {
  const originalJwtSecret = process.env.JWT_ACCESS_SECRET;
  const createdCustomerIds: string[] = [];
  const mockAuth = new MockGoogleAuthProvider();

  async function createCustomer(suffix: string, withMobileAndAddress = true) {
    const unique = `${suffix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const tokenKey = `${TEST_PREFIX}tok-${unique}`;
    mockAuth.register(tokenKey, {
      provider: "google",
      subjectId: `${TEST_PREFIX}sub-${unique}`,
      email: `${TEST_PREFIX}${unique}@example.com`,
      emailVerified: true,
      name: `Phase8 Customer ${suffix}`,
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

    let addressId: string | null = null;
    if (withMobileAndAddress) {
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
      addressId = (await addrRes.json()).data.id as string;
    }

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
      await prisma.customRequest.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
      await prisma.booking.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
      await prisma.purchase.deleteMany({ where: { customerId: { in: createdCustomerIds } } });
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

  it("manages notification settings defaults, partial updates, and strict validation", async () => {
    const owner = await createCustomer("settings", false);

    // Unauthenticated rejected
    const unauthRes = await notificationSettingsGet(
      new NextRequest("http://localhost:3000/api/v1/notification-settings"),
    );
    expect(unauthRes.status).toBe(401);

    // Defaults all true
    const getRes = await notificationSettingsGet(
      new NextRequest("http://localhost:3000/api/v1/notification-settings", {
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
    );
    expect(getRes.status).toBe(200);
    const defaults = (await getRes.json()).data;
    expect(defaults.bookingUpdates).toBe(true);
    expect(defaults.purchaseUpdates).toBe(true);
    expect(defaults.recurringOrderUpdates).toBe(true);
    expect(defaults.customRequestUpdates).toBe(true);
    expect(defaults.promotionalNotifications).toBe(true);
    expect(defaults.generalAnnouncements).toBe(true);

    // Partial PATCH preserves other fields
    const patchRes = await notificationSettingsPatch(
      new NextRequest("http://localhost:3000/api/v1/notification-settings", {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${owner.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          customRequestUpdates: false,
          promotionalNotifications: false,
        }),
      }),
    );
    expect(patchRes.status).toBe(200);
    const updated = (await patchRes.json()).data;
    expect(updated.customRequestUpdates).toBe(false);
    expect(updated.promotionalNotifications).toBe(false);
    expect(updated.bookingUpdates).toBe(true);
    expect(updated.generalAnnouncements).toBe(true);

    // Unknown field rejected
    const invalidRes = await notificationSettingsPatch(
      new NextRequest("http://localhost:3000/api/v1/notification-settings", {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${owner.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ unknownSetting: false }),
      }),
    );
    expect(invalidRes.status).toBe(400);
  });

  it("supports notification listing, unread count, read toggles, deletion, clear-all, ownership isolation, and deduplication", async () => {
    const owner = await createCustomer("notif-crud", false);
    const stranger = await createCustomer("notif-stranger", false);

    // Create 3 notifications (newest first) + test deduplication
    const n1 = await notificationService.notifyGeneralAnnouncement({
      customerId: owner.customerId,
      title: "First Announcement",
      message: "Welcome to ZetaAssist",
    });
    expect(n1).not.toBeNull();

    const n2 = await notificationService.notifyPromotionalOffer({
      customerId: owner.customerId,
      offerId: "11111111-1111-4111-8111-111111111111",
      title: "Summer Offer",
      message: "10% off on cleaning",
    });
    expect(n2).not.toBeNull();

    // Duplicate retryable notification is suppressed (returns existing record idempotently)
    const n2Dup = await notificationService.notifyPromotionalOffer({
      customerId: owner.customerId,
      offerId: "11111111-1111-4111-8111-111111111111",
      title: "Summer Offer",
      message: "10% off on cleaning",
    });
    expect(n2Dup?.id).toBe(n2!.id);

    const n3 = await notificationService.notifyBookingEvent({
      customerId: owner.customerId,
      bookingId: "22222222-2222-4222-8222-222222222222",
      reference: "ZA-BK-20261210-0001",
      type: NotificationType.BOOKING_CONFIRMED,
      title: "Booking Confirmed",
      message: "Your booking is confirmed.",
    });
    expect(n3).not.toBeNull();

    // Unread count should be 3
    const countRes = await notificationsUnreadCountGet(
      new NextRequest("http://localhost:3000/api/v1/notifications/unread-count", {
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
    );
    expect(countRes.status).toBe(200);
    expect((await countRes.json()).data.unreadCount).toBe(3);

    // List paginated (page=1, limit=2) -> newest first
    const listRes = await notificationsListGet(
      new NextRequest("http://localhost:3000/api/v1/notifications?page=1&limit=2", {
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
    );
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.data).toHaveLength(2);
    expect(listBody.pagination.total).toBe(3);
    expect(listBody.data[0].id).toBe(n3!.id);

    // Stranger cannot mark or delete owner's notification (404)
    const strangerReadRes = await notificationReadPatch(
      new NextRequest(`http://localhost:3000/api/v1/notifications/${n3!.id}/read`, {
        method: "PATCH",
        headers: { authorization: `Bearer ${stranger.accessToken}` },
      }),
      { params: { notificationId: n3!.id } },
    );
    expect(strangerReadRes.status).toBe(404);

    const strangerDelRes = await notificationDelete(
      new NextRequest(`http://localhost:3000/api/v1/notifications/${n3!.id}`, {
        method: "DELETE",
        headers: { authorization: `Bearer ${stranger.accessToken}` },
      }),
      { params: { notificationId: n3!.id } },
    );
    expect(strangerDelRes.status).toBe(404);

    // Mark one as read
    const readOneRes = await notificationReadPatch(
      new NextRequest(`http://localhost:3000/api/v1/notifications/${n3!.id}/read`, {
        method: "PATCH",
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
      { params: { notificationId: n3!.id } },
    );
    expect(readOneRes.status).toBe(200);
    expect((await readOneRes.json()).data.isRead).toBe(true);

    // Filter read=false -> 2 left
    const unreadListRes = await notificationsListGet(
      new NextRequest("http://localhost:3000/api/v1/notifications?read=false", {
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
    );
    expect((await unreadListRes.json()).data).toHaveLength(2);

    // Mark all read -> unread count 0
    const readAllRes = await notificationsReadAllPatch(
      new NextRequest("http://localhost:3000/api/v1/notifications/read-all", {
        method: "PATCH",
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
    );
    expect(readAllRes.status).toBe(200);
    expect((await readAllRes.json()).data.updatedCount).toBe(2);

    const countZeroRes = await notificationsUnreadCountGet(
      new NextRequest("http://localhost:3000/api/v1/notifications/unread-count", {
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
    );
    expect((await countZeroRes.json()).data.unreadCount).toBe(0);

    // Delete one
    const delOneRes = await notificationDelete(
      new NextRequest(`http://localhost:3000/api/v1/notifications/${n1!.id}`, {
        method: "DELETE",
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
      { params: { notificationId: n1!.id } },
    );
    expect(delOneRes.status).toBe(200);

    // Clear all
    const clearRes = await notificationsClearDelete(
      new NextRequest("http://localhost:3000/api/v1/notifications", {
        method: "DELETE",
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
    );
    expect(clearRes.status).toBe(200);
    expect((await clearRes.json()).data.deletedCount).toBe(2);
  });

  it("creates preference-gated notifications across Booking, Purchase, RecurringOrder, CustomRequest, and suppresses disabled categories", async () => {
    const owner = await createCustomer("workflows", true);
    const service = await prisma.service.findFirst({ where: { isActive: true } });
    const product = await prisma.product.findFirst({
      where: { isActive: true, isAvailable: true, isPerishable: false },
    });
    const recurringProduct = await prisma.product.findFirst({
      where: {
        isActive: true,
        isAvailable: true,
        recurringEnabled: true,
        recurrenceOptions: { has: RecurrenceFrequency.DAILY },
      },
    });
    expect(service).not.toBeNull();
    expect(product).not.toBeNull();
    expect(recurringProduct).not.toBeNull();

    const dateStr = futureIstDate(3);
    const endStr = futureIstDate(4);

    // 1. Booking creates BOOKING_SUBMITTED notification
    const bookingRes = await bookingsPost(
      new NextRequest("http://localhost:3000/api/v1/bookings", {
        method: "POST",
        headers: {
          authorization: `Bearer ${owner.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          serviceId: service!.id,
          addressId: owner.addressId,
          preferredDate: dateStr,
          preferredTime: "10:00",
        }),
      }),
    );
    expect(bookingRes.status).toBe(201);

    // 2. Purchase creates PURCHASE_SUBMITTED notification
    const purchaseRes = await purchasesPost(
      new NextRequest("http://localhost:3000/api/v1/purchases", {
        method: "POST",
        headers: {
          authorization: `Bearer ${owner.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          productId: product!.id,
          quantity: Number(product!.minimumQuantity),
          deliveryDate: dateStr,
          addressId: owner.addressId,
        }),
      }),
    );
    expect(purchaseRes.status).toBe(201);

    // 3. Recurring order + pause + resume creates 3 notifications
    const recRes = await recurringCreatePost(
      new NextRequest("http://localhost:3000/api/v1/recurring-orders", {
        method: "POST",
        headers: {
          authorization: `Bearer ${owner.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          productId: recurringProduct!.id,
          frequency: "daily",
          quantity: Number(recurringProduct!.minimumQuantity),
          startDate: dateStr,
          endDate: endStr,
          addressId: owner.addressId,
          ...(recurringProduct!.isPerishable ? { deliverySlot: "07:00" } : {}),
        }),
      }),
    );
    expect(recRes.status).toBe(201);
    const recurringOrderId = (await recRes.json()).data.id as string;

    const pauseRes = await recurringPausePatch(
      new NextRequest(`http://localhost:3000/api/v1/recurring-orders/${recurringOrderId}/pause`, {
        method: "PATCH",
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
      { params: { recurringOrderId } },
    );
    expect(pauseRes.status).toBe(200);

    const resumeRes = await recurringResumePatch(
      new NextRequest(`http://localhost:3000/api/v1/recurring-orders/${recurringOrderId}/resume`, {
        method: "PATCH",
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
      { params: { recurringOrderId } },
    );
    expect(resumeRes.status).toBe(200);

    // Verify all 5 workflow notifications exist
    const listRes = await notificationsListGet(
      new NextRequest("http://localhost:3000/api/v1/notifications?limit=20", {
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
    );
    const items = (await listRes.json()).data as Array<{
      type: NotificationType;
      relatedRecordType: NotificationRelatedType;
    }>;
    const types = items.map((i) => i.type);
    expect(types).toContain(NotificationType.BOOKING_SUBMITTED);
    expect(types).toContain(NotificationType.PURCHASE_SUBMITTED);
    expect(types).toContain(NotificationType.RECURRING_SCHEDULE_CREATED);
    expect(types).toContain(NotificationType.RECURRING_SCHEDULE_PAUSED);
    expect(types).toContain(NotificationType.RECURRING_SCHEDULE_RESUMED);

    // Disable customRequestUpdates and promotionalNotifications
    await notificationSettingsPatch(
      new NextRequest("http://localhost:3000/api/v1/notification-settings", {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${owner.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          customRequestUpdates: false,
          promotionalNotifications: false,
        }),
      }),
    );

    // Create custom request -> notification suppressed because customRequestUpdates=false
    const crRes = await customRequestsPost(
      new NextRequest("http://localhost:3000/api/v1/custom-requests", {
        method: "POST",
        headers: {
          authorization: `Bearer ${owner.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          description: "Collect courier package from hub",
          preferredDate: dateStr,
          addressId: owner.addressId,
        }),
      }),
    );
    expect(crRes.status).toBe(201);

    const promoResult = await notificationService.notifyPromotionalOffer({
      customerId: owner.customerId,
      offerId: "33333333-3333-4333-8333-333333333333",
      title: "Suppressed Promo",
      message: "Should not be stored",
    });
    expect(promoResult).toBeNull();

    const afterListRes = await notificationsListGet(
      new NextRequest("http://localhost:3000/api/v1/notifications?limit=20", {
        headers: { authorization: `Bearer ${owner.accessToken}` },
      }),
    );
    const afterTypes = ((await afterListRes.json()).data as Array<{ type: NotificationType }>).map(
      (i) => i.type,
    );
    expect(afterTypes).not.toContain(NotificationType.CUSTOM_REQUEST_SUBMITTED);
    expect(afterTypes).not.toContain(NotificationType.PROMOTIONAL_OFFER);
  });

  it("supports Get Anything Done without mobile gate, preserves address snapshots, handles inline addresses, and enforces concurrent cancellation safety", async () => {
    // Customer WITHOUT mobile number
    const noMobileCustomer = await createCustomer("gad-nomobile", false);
    const stranger = await createCustomer("gad-stranger", true);
    const dateStr = futureIstDate(4);

    // Create custom request with inline address even when customer has no mobile number
    const inlineRes = await customRequestsPost(
      new NextRequest("http://localhost:3000/api/v1/custom-requests", {
        method: "POST",
        headers: {
          authorization: `Bearer ${noMobileCustomer.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          description: "Deliver urgent printed contracts to client office",
          preferredDate: dateStr,
          preferredTime: "15:30",
          address: {
            label: "Work",
            recipientName: "Karthik S",
            mobile: "+919876500001",
            fullAddress: "Race Course Road, Coimbatore 641018",
            latitude: 11.001,
            longitude: 76.968,
          },
        }),
      }),
    );
    expect(inlineRes.status).toBe(201);
    const inlineBody = (await inlineRes.json()).data;
    expect(inlineBody.reference).toMatch(/^ZA-CR-\d{8}-\d{4}$/);
    expect(inlineBody.status).toBe(CustomRequestStatus.PENDING_CONFIRMATION);
    expect(inlineBody.preferredTime).toBe("15:30");

    // Notification CUSTOM_REQUEST_SUBMITTED created (default setting is true)
    const notifRes = await notificationsListGet(
      new NextRequest("http://localhost:3000/api/v1/notifications", {
        headers: { authorization: `Bearer ${noMobileCustomer.accessToken}` },
      }),
    );
    const notifData = (await notifRes.json()).data;
    expect(notifData).toHaveLength(1);
    expect(notifData[0].type).toBe(NotificationType.CUSTOM_REQUEST_SUBMITTED);
    expect(notifData[0].relatedRecordId).toBe(inlineBody.id);

    // Saved address snapshot isolation: create with saved address, then edit saved address
    const savedRes = await customRequestsPost(
      new NextRequest("http://localhost:3000/api/v1/custom-requests", {
        method: "POST",
        headers: {
          authorization: `Bearer ${stranger.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          description: "Pick up tailored clothes from boutique",
          preferredDate: dateStr,
          addressId: stranger.addressId,
        }),
      }),
    );
    expect(savedRes.status).toBe(201);
    const savedRequestId = (await savedRes.json()).data.id as string;

    await addressPatch(
      new NextRequest(`http://localhost:3000/api/v1/customers/me/addresses/${stranger.addressId}`, {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${stranger.accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ fullAddress: "999 Updated Street, Coimbatore" }),
      }),
      { params: { id: stranger.addressId! } },
    );

    const detailAfterEditRes = await customRequestDetailGet(
      new NextRequest(`http://localhost:3000/api/v1/custom-requests/${savedRequestId}`, {
        headers: { authorization: `Bearer ${stranger.accessToken}` },
      }),
      { params: { requestId: savedRequestId } },
    );
    expect(detailAfterEditRes.status).toBe(200);
    const detailBody = (await detailAfterEditRes.json()).data;
    expect(detailBody.addressSnapshot.fullAddress).toBe("25 Saibaba Colony, Coimbatore");

    // Ownership isolation: noMobileCustomer cannot view stranger's custom request
    const crossReadRes = await customRequestDetailGet(
      new NextRequest(`http://localhost:3000/api/v1/custom-requests/${savedRequestId}`, {
        headers: { authorization: `Bearer ${noMobileCustomer.accessToken}` },
      }),
      { params: { requestId: savedRequestId } },
    );
    expect(crossReadRes.status).toBe(404);

    // List filtering: group=active returns 1, group=past returns 0
    const activeListRes = await customRequestsGet(
      new NextRequest("http://localhost:3000/api/v1/custom-requests?group=active", {
        headers: { authorization: `Bearer ${noMobileCustomer.accessToken}` },
      }),
    );
    expect((await activeListRes.json()).data).toHaveLength(1);

    const pastListRes = await customRequestsGet(
      new NextRequest("http://localhost:3000/api/v1/custom-requests?group=past", {
        headers: { authorization: `Bearer ${noMobileCustomer.accessToken}` },
      }),
    );
    expect((await pastListRes.json()).data).toHaveLength(0);

    // Concurrent cancellation requests -> one 201, one 409; parent stays PENDING_CONFIRMATION
    const [cancelA, cancelB] = await Promise.all([
      customRequestCancelPost(
        new NextRequest(
          `http://localhost:3000/api/v1/custom-requests/${inlineBody.id}/cancellation-requests`,
          {
            method: "POST",
            headers: {
              authorization: `Bearer ${noMobileCustomer.accessToken}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({ reason: "No longer needed" }),
          },
        ),
        { params: { requestId: inlineBody.id } },
      ),
      customRequestCancelPost(
        new NextRequest(
          `http://localhost:3000/api/v1/custom-requests/${inlineBody.id}/cancellation-requests`,
          {
            method: "POST",
            headers: {
              authorization: `Bearer ${noMobileCustomer.accessToken}`,
              "content-type": "application/json",
            },
            body: JSON.stringify({ reason: "Duplicate attempt" }),
          },
        ),
        { params: { requestId: inlineBody.id } },
      ),
    ]);

    const statuses = [cancelA.status, cancelB.status].sort();
    expect(statuses).toEqual([201, 409]);

    const afterCancelDetailRes = await customRequestDetailGet(
      new NextRequest(`http://localhost:3000/api/v1/custom-requests/${inlineBody.id}`, {
        headers: { authorization: `Bearer ${noMobileCustomer.accessToken}` },
      }),
      { params: { requestId: inlineBody.id } },
    );
    const afterCancelBody = (await afterCancelDetailRes.json()).data;
    expect(afterCancelBody.status).toBe(CustomRequestStatus.PENDING_CONFIRMATION);
    expect(afterCancelBody.cancellationRequest?.status).toBe(CancellationRequestStatus.PENDING);
  });
});
