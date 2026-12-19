import { describe, expect, it, vi } from "vitest";
import { NotificationType } from "@/generated/prisma/client";

vi.mock("@/repositories/prisma", () => ({
  prisma: {},
}));

import { notificationService } from "@/services/notification.service";
import { createCustomRequestSchema } from "@/validations/custom-request.schema";
import { updateNotificationSettingsSchema } from "@/validations/notification.schema";

describe("Phase 8 Unit Tests: Notification Preferences & Custom Request Validation", () => {
  describe("NotificationService.getPreferenceKeyForType", () => {
    it("maps all 29 NotificationType values to the 6 approved preference keys", () => {
      const bookingTypes: NotificationType[] = [
        NotificationType.BOOKING_SUBMITTED,
        NotificationType.BOOKING_CONFIRMED,
        NotificationType.BOOKING_DECLINED,
        NotificationType.BOOKING_IN_PROGRESS,
        NotificationType.BOOKING_COMPLETED,
        NotificationType.BOOKING_CANCELLATION_APPROVED,
        NotificationType.BOOKING_CANCELLATION_DECLINED,
      ];
      for (const type of bookingTypes) {
        expect(notificationService.getPreferenceKeyForType(type)).toBe("bookingUpdates");
      }

      const purchaseTypes: NotificationType[] = [
        NotificationType.PURCHASE_SUBMITTED,
        NotificationType.PURCHASE_CONFIRMED,
        NotificationType.PURCHASE_DECLINED,
        NotificationType.PURCHASE_OUT_FOR_DELIVERY,
        NotificationType.PURCHASE_DELIVERED,
        NotificationType.PURCHASE_CANCELLED,
        NotificationType.STORE_PRICE_APPROVAL_REQUIRED,
        NotificationType.STORE_PRICE_APPROVAL_RESOLVED,
        NotificationType.STORE_SOURCE_CHANGED,
      ];
      for (const type of purchaseTypes) {
        expect(notificationService.getPreferenceKeyForType(type)).toBe("purchaseUpdates");
      }

      const recurringTypes: NotificationType[] = [
        NotificationType.RECURRING_SCHEDULE_CREATED,
        NotificationType.RECURRING_UPCOMING_DELIVERY,
        NotificationType.RECURRING_DELIVERY_STATUS_CHANGED,
        NotificationType.RECURRING_SCHEDULE_PAUSED,
        NotificationType.RECURRING_SCHEDULE_RESUMED,
        NotificationType.RECURRING_SCHEDULE_CANCELLED,
        NotificationType.STORE_MEMBERSHIP_REMOVAL_COMPLETED,
        NotificationType.STORE_MEMBERSHIP_REMOVAL_BLOCKED,
      ];
      for (const type of recurringTypes) {
        expect(notificationService.getPreferenceKeyForType(type)).toBe("recurringOrderUpdates");
      }

      const customRequestTypes: NotificationType[] = [
        NotificationType.CUSTOM_REQUEST_SUBMITTED,
        NotificationType.CUSTOM_REQUEST_CONFIRMED,
        NotificationType.CUSTOM_REQUEST_IN_PROGRESS,
        NotificationType.CUSTOM_REQUEST_COMPLETED,
        NotificationType.CUSTOM_REQUEST_DECLINED,
        NotificationType.CUSTOM_REQUEST_CANCELLED,
        NotificationType.CUSTOM_REQUEST_CANCELLATION_APPROVED,
        NotificationType.CUSTOM_REQUEST_CANCELLATION_DECLINED,
      ];
      for (const type of customRequestTypes) {
        expect(notificationService.getPreferenceKeyForType(type)).toBe("customRequestUpdates");
      }

      const promoTypes: NotificationType[] = [NotificationType.PROMOTIONAL_OFFER];
      for (const type of promoTypes) {
        expect(notificationService.getPreferenceKeyForType(type)).toBe("promotionalNotifications");
      }

      const generalTypes: NotificationType[] = [NotificationType.GENERAL_ANNOUNCEMENT];
      for (const type of generalTypes) {
        expect(notificationService.getPreferenceKeyForType(type)).toBe("generalAnnouncements");
      }

      // Ensure every enum value in NotificationType was covered
      const totalCovered =
        bookingTypes.length +
        purchaseTypes.length +
        recurringTypes.length +
        customRequestTypes.length +
        promoTypes.length +
        generalTypes.length;
      expect(totalCovered).toBe(Object.values(NotificationType).length);
    });
  });

  describe("updateNotificationSettingsSchema", () => {
    it("accepts partial preference updates", () => {
      const result = updateNotificationSettingsSchema.safeParse({
        customRequestUpdates: false,
      });
      expect(result.success).toBe(true);
    });

    it("rejects empty objects and unknown fields", () => {
      expect(updateNotificationSettingsSchema.safeParse({}).success).toBe(false);
      expect(
        updateNotificationSettingsSchema.safeParse({
          bookingUpdates: true,
          unknownFlag: false,
        }).success,
      ).toBe(false);
    });
  });

  describe("createCustomRequestSchema", () => {
    const validAddressId = "11111111-1111-4111-8111-111111111111";

    it("accepts a valid request using a saved addressId", () => {
      const result = createCustomRequestSchema.safeParse({
        description: "Pick up legal documents from court and deliver home",
        preferredDate: "2026-12-20",
        preferredTime: "14:30",
        addressId: validAddressId,
      });
      expect(result.success).toBe(true);
    });

    it("accepts a valid request using an inline address", () => {
      const result = createCustomRequestSchema.safeParse({
        description: "Pick up keys from office reception",
        preferredDate: "2026-12-20",
        address: {
          label: "Work",
          recipientName: "Asha Rao",
          mobile: "+919876543210",
          fullAddress: "MG Road, Bengaluru 560001",
          latitude: 12.9716,
          longitude: 77.5946,
        },
      });
      expect(result.success).toBe(true);
    });

    it("rejects missing description or preferredDate", () => {
      expect(
        createCustomRequestSchema.safeParse({
          preferredDate: "2026-12-20",
          addressId: validAddressId,
        }).success,
      ).toBe(false);

      expect(
        createCustomRequestSchema.safeParse({
          description: "Deliver parcel to friend",
          addressId: validAddressId,
        }).success,
      ).toBe(false);
    });

    it("rejects providing both addressId and inline address, or neither", () => {
      expect(
        createCustomRequestSchema.safeParse({
          description: "Deliver parcel to friend",
          preferredDate: "2026-12-20",
          addressId: validAddressId,
          address: {
            label: "Home",
            recipientName: "Asha Rao",
            mobile: "+919876543210",
            fullAddress: "MG Road, Bengaluru 560001",
            latitude: 12.9716,
            longitude: 77.5946,
          },
        }).success,
      ).toBe(false);

      expect(
        createCustomRequestSchema.safeParse({
          description: "Deliver parcel to friend",
          preferredDate: "2026-12-20",
        }).success,
      ).toBe(false);
    });

    it("rejects unknown fields such as customerId, status, or budget", () => {
      for (const extra of [
        { customerId: validAddressId },
        { status: "CONFIRMED" },
        { budget: 500 },
      ]) {
        const result = createCustomRequestSchema.safeParse({
          description: "Deliver parcel to friend",
          preferredDate: "2026-12-20",
          addressId: validAddressId,
          ...extra,
        });
        expect(result.success).toBe(false);
      }
    });

    it("rejects out-of-range inline address coordinates", () => {
      const invalidLat = createCustomRequestSchema.safeParse({
        description: "Deliver parcel to friend",
        preferredDate: "2026-12-20",
        address: {
          label: "Home",
          recipientName: "Asha Rao",
          mobile: "+919876543210",
          fullAddress: "MG Road, Bengaluru 560001",
          latitude: 95,
          longitude: 77.5946,
        },
      });
      expect(invalidLat.success).toBe(false);

      const invalidLng = createCustomRequestSchema.safeParse({
        description: "Deliver parcel to friend",
        preferredDate: "2026-12-20",
        address: {
          label: "Home",
          recipientName: "Asha Rao",
          mobile: "+919876543210",
          fullAddress: "MG Road, Bengaluru 560001",
          latitude: 12.9716,
          longitude: -190,
        },
      });
      expect(invalidLng.success).toBe(false);
    });
  });
});
