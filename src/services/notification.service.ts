import { NotFoundError } from "@/errors/app-error";
import {
  type Notification,
  NotificationRelatedType,
  type NotificationSettings,
  NotificationType,
} from "@/generated/prisma/client";
import { notificationRepository } from "@/repositories/notification.repository";
import { type PrismaTransactionClient, prisma } from "@/repositories/prisma";
import { buildPaginationMeta } from "@/utils/pagination";
import type {
  ListNotificationsQuery,
  UpdateNotificationSettingsInput,
} from "@/validations/notification.schema";

export type NotificationPreferenceKey =
  | "bookingUpdates"
  | "purchaseUpdates"
  | "recurringOrderUpdates"
  | "customRequestUpdates"
  | "promotionalNotifications"
  | "generalAnnouncements";

export interface NotificationDto {
  id: string;
  title: string;
  message: string;
  type: NotificationType;
  relatedRecordType: NotificationRelatedType | null;
  relatedRecordId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationSettingsDto {
  bookingUpdates: boolean;
  purchaseUpdates: boolean;
  recurringOrderUpdates: boolean;
  customRequestUpdates: boolean;
  promotionalNotifications: boolean;
  generalAnnouncements: boolean;
  updatedAt: string;
}

const NOTIFICATION_PREFERENCE_MAP: Record<NotificationType, NotificationPreferenceKey> = {
  [NotificationType.BOOKING_SUBMITTED]: "bookingUpdates",
  [NotificationType.BOOKING_CONFIRMED]: "bookingUpdates",
  [NotificationType.BOOKING_DECLINED]: "bookingUpdates",
  [NotificationType.BOOKING_IN_PROGRESS]: "bookingUpdates",
  [NotificationType.BOOKING_COMPLETED]: "bookingUpdates",
  [NotificationType.BOOKING_CANCELLATION_APPROVED]: "bookingUpdates",
  [NotificationType.BOOKING_CANCELLATION_DECLINED]: "bookingUpdates",
  [NotificationType.PURCHASE_SUBMITTED]: "purchaseUpdates",
  [NotificationType.PURCHASE_CONFIRMED]: "purchaseUpdates",
  [NotificationType.PURCHASE_DECLINED]: "purchaseUpdates",
  [NotificationType.PURCHASE_OUT_FOR_DELIVERY]: "purchaseUpdates",
  [NotificationType.PURCHASE_DELIVERED]: "purchaseUpdates",
  [NotificationType.PURCHASE_CANCELLED]: "purchaseUpdates",
  [NotificationType.RECURRING_SCHEDULE_CREATED]: "recurringOrderUpdates",
  [NotificationType.RECURRING_UPCOMING_DELIVERY]: "recurringOrderUpdates",
  [NotificationType.RECURRING_DELIVERY_STATUS_CHANGED]: "recurringOrderUpdates",
  [NotificationType.RECURRING_SCHEDULE_PAUSED]: "recurringOrderUpdates",
  [NotificationType.RECURRING_SCHEDULE_RESUMED]: "recurringOrderUpdates",
  [NotificationType.RECURRING_SCHEDULE_CANCELLED]: "recurringOrderUpdates",
  [NotificationType.CUSTOM_REQUEST_SUBMITTED]: "customRequestUpdates",
  [NotificationType.CUSTOM_REQUEST_CONFIRMED]: "customRequestUpdates",
  [NotificationType.CUSTOM_REQUEST_IN_PROGRESS]: "customRequestUpdates",
  [NotificationType.CUSTOM_REQUEST_COMPLETED]: "customRequestUpdates",
  [NotificationType.CUSTOM_REQUEST_DECLINED]: "customRequestUpdates",
  [NotificationType.CUSTOM_REQUEST_CANCELLED]: "customRequestUpdates",
  [NotificationType.CUSTOM_REQUEST_CANCELLATION_APPROVED]: "customRequestUpdates",
  [NotificationType.CUSTOM_REQUEST_CANCELLATION_DECLINED]: "customRequestUpdates",
  [NotificationType.PROMOTIONAL_OFFER]: "promotionalNotifications",
  [NotificationType.GENERAL_ANNOUNCEMENT]: "generalAnnouncements",
  [NotificationType.STORE_PRICE_APPROVAL_REQUIRED]: "purchaseUpdates",
  [NotificationType.STORE_PRICE_APPROVAL_RESOLVED]: "purchaseUpdates",
  [NotificationType.STORE_SOURCE_CHANGED]: "purchaseUpdates",
  [NotificationType.STORE_MEMBERSHIP_REMOVAL_COMPLETED]: "recurringOrderUpdates",
  [NotificationType.STORE_MEMBERSHIP_REMOVAL_BLOCKED]: "recurringOrderUpdates",
};

function toNotificationDto(n: Notification): NotificationDto {
  return {
    id: n.id,
    title: n.title,
    message: n.message,
    type: n.type,
    relatedRecordType: n.relatedRecordType,
    relatedRecordId: n.relatedRecordId,
    isRead: n.isRead,
    createdAt: n.createdAt.toISOString(),
  };
}

function toSettingsDto(s: NotificationSettings): NotificationSettingsDto {
  return {
    bookingUpdates: s.bookingUpdates,
    purchaseUpdates: s.purchaseUpdates,
    recurringOrderUpdates: s.recurringOrderUpdates,
    customRequestUpdates: s.customRequestUpdates,
    promotionalNotifications: s.promotionalNotifications,
    generalAnnouncements: s.generalAnnouncements,
    updatedAt: s.updatedAt.toISOString(),
  };
}

export class NotificationService {
  getPreferenceKeyForType(type: NotificationType): NotificationPreferenceKey {
    return NOTIFICATION_PREFERENCE_MAP[type];
  }

  async createNotification(
    params: {
      customerId: string;
      title: string;
      message: string;
      type: NotificationType;
      relatedRecordType?: NotificationRelatedType | null;
      relatedRecordId?: string | null;
      deduplicate?: boolean;
    },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<NotificationDto | null> {
    const settings = await notificationRepository.getOrCreateSettings(params.customerId, tx);
    const preferenceKey = this.getPreferenceKeyForType(params.type);

    if (!settings[preferenceKey]) {
      return null;
    }

    const relatedRecordType = params.relatedRecordType ?? null;
    const relatedRecordId = params.relatedRecordId ?? null;

    if (params.deduplicate) {
      const existing = await notificationRepository.findDuplicateNotification(
        {
          customerId: params.customerId,
          type: params.type,
          relatedRecordType,
          relatedRecordId,
        },
        tx,
      );
      if (existing) {
        return toNotificationDto(existing);
      }
    }

    const created = await notificationRepository.create(
      {
        customerId: params.customerId,
        title: params.title,
        message: params.message,
        type: params.type,
        relatedRecordType,
        relatedRecordId,
      },
      tx,
    );

    return toNotificationDto(created);
  }

  async notifyBookingEvent(
    params: {
      customerId: string;
      bookingId: string;
      reference: string;
      type:
        | typeof NotificationType.BOOKING_SUBMITTED
        | typeof NotificationType.BOOKING_CONFIRMED
        | typeof NotificationType.BOOKING_DECLINED
        | typeof NotificationType.BOOKING_IN_PROGRESS
        | typeof NotificationType.BOOKING_COMPLETED
        | typeof NotificationType.BOOKING_CANCELLATION_APPROVED
        | typeof NotificationType.BOOKING_CANCELLATION_DECLINED;
      title?: string;
      message?: string;
    },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<NotificationDto | null> {
    const defaults: Record<typeof params.type, { title: string; message: string }> = {
      [NotificationType.BOOKING_SUBMITTED]: {
        title: "Booking Submitted",
        message: `Your service booking ${params.reference} has been submitted and is pending confirmation.`,
      },
      [NotificationType.BOOKING_CONFIRMED]: {
        title: "Booking Confirmed",
        message: `Your service booking ${params.reference} has been confirmed.`,
      },
      [NotificationType.BOOKING_DECLINED]: {
        title: "Booking Declined",
        message: `Your service booking ${params.reference} could not be confirmed.`,
      },
      [NotificationType.BOOKING_IN_PROGRESS]: {
        title: "Service In Progress",
        message: `Your service booking ${params.reference} is now in progress.`,
      },
      [NotificationType.BOOKING_COMPLETED]: {
        title: "Booking Completed",
        message: `Your service booking ${params.reference} has been completed.`,
      },
      [NotificationType.BOOKING_CANCELLATION_APPROVED]: {
        title: "Cancellation Approved",
        message: `Your cancellation request for booking ${params.reference} was approved.`,
      },
      [NotificationType.BOOKING_CANCELLATION_DECLINED]: {
        title: "Cancellation Declined",
        message: `Your cancellation request for booking ${params.reference} was declined.`,
      },
    };

    const content = defaults[params.type];
    return this.createNotification(
      {
        customerId: params.customerId,
        title: params.title ?? content.title,
        message: params.message ?? content.message,
        type: params.type,
        relatedRecordType: NotificationRelatedType.BOOKING,
        relatedRecordId: params.bookingId,
        deduplicate: true,
      },
      tx,
    );
  }

  async notifyPurchaseEvent(
    params: {
      customerId: string;
      purchaseId: string;
      reference: string;
      type:
        | typeof NotificationType.PURCHASE_SUBMITTED
        | typeof NotificationType.PURCHASE_CONFIRMED
        | typeof NotificationType.PURCHASE_DECLINED
        | typeof NotificationType.PURCHASE_OUT_FOR_DELIVERY
        | typeof NotificationType.PURCHASE_DELIVERED
        | typeof NotificationType.PURCHASE_CANCELLED;
      title?: string;
      message?: string;
    },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<NotificationDto | null> {
    const defaults: Record<typeof params.type, { title: string; message: string }> = {
      [NotificationType.PURCHASE_SUBMITTED]: {
        title: "Purchase Submitted",
        message: `Your product order ${params.reference} has been submitted and is pending confirmation.`,
      },
      [NotificationType.PURCHASE_CONFIRMED]: {
        title: "Purchase Confirmed",
        message: `Your product order ${params.reference} has been confirmed.`,
      },
      [NotificationType.PURCHASE_DECLINED]: {
        title: "Purchase Declined",
        message: `Your product order ${params.reference} could not be confirmed.`,
      },
      [NotificationType.PURCHASE_OUT_FOR_DELIVERY]: {
        title: "Out for Delivery",
        message: `Your product order ${params.reference} is out for delivery.`,
      },
      [NotificationType.PURCHASE_DELIVERED]: {
        title: "Order Delivered",
        message: `Your product order ${params.reference} has been delivered.`,
      },
      [NotificationType.PURCHASE_CANCELLED]: {
        title: "Order Cancelled",
        message: `Your product order ${params.reference} has been cancelled.`,
      },
    };

    const content = defaults[params.type];
    return this.createNotification(
      {
        customerId: params.customerId,
        title: params.title ?? content.title,
        message: params.message ?? content.message,
        type: params.type,
        relatedRecordType: NotificationRelatedType.PURCHASE,
        relatedRecordId: params.purchaseId,
        deduplicate: true,
      },
      tx,
    );
  }

  async notifyRecurringOrderEvent(
    params: {
      customerId: string;
      recurringOrderId: string;
      reference: string;
      type:
        | typeof NotificationType.RECURRING_SCHEDULE_CREATED
        | typeof NotificationType.RECURRING_UPCOMING_DELIVERY
        | typeof NotificationType.RECURRING_DELIVERY_STATUS_CHANGED
        | typeof NotificationType.RECURRING_SCHEDULE_PAUSED
        | typeof NotificationType.RECURRING_SCHEDULE_RESUMED
        | typeof NotificationType.RECURRING_SCHEDULE_CANCELLED;
      title?: string;
      message?: string;
      deduplicate?: boolean;
    },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<NotificationDto | null> {
    const defaults: Record<typeof params.type, { title: string; message: string }> = {
      [NotificationType.RECURRING_SCHEDULE_CREATED]: {
        title: "Recurring Schedule Created",
        message: `Your recurring order schedule ${params.reference} is now active.`,
      },
      [NotificationType.RECURRING_UPCOMING_DELIVERY]: {
        title: "Upcoming Scheduled Delivery",
        message: `You have an upcoming delivery for recurring order ${params.reference}.`,
      },
      [NotificationType.RECURRING_DELIVERY_STATUS_CHANGED]: {
        title: "Recurring Schedule Updated",
        message: `Your recurring order ${params.reference} has a status update.`,
      },
      [NotificationType.RECURRING_SCHEDULE_PAUSED]: {
        title: "Recurring Schedule Paused",
        message: `Your recurring order ${params.reference} has been paused.`,
      },
      [NotificationType.RECURRING_SCHEDULE_RESUMED]: {
        title: "Recurring Schedule Resumed",
        message: `Your recurring order ${params.reference} has been resumed.`,
      },
      [NotificationType.RECURRING_SCHEDULE_CANCELLED]: {
        title: "Recurring Schedule Cancelled",
        message: `Your recurring order ${params.reference} has been cancelled.`,
      },
    };

    const content = defaults[params.type];
    return this.createNotification(
      {
        customerId: params.customerId,
        title: params.title ?? content.title,
        message: params.message ?? content.message,
        type: params.type,
        relatedRecordType: NotificationRelatedType.RECURRING_ORDER,
        relatedRecordId: params.recurringOrderId,
        deduplicate: params.deduplicate ?? false,
      },
      tx,
    );
  }

  async notifyCustomRequestEvent(
    params: {
      customerId: string;
      customRequestId: string;
      reference: string;
      type:
        | typeof NotificationType.CUSTOM_REQUEST_SUBMITTED
        | typeof NotificationType.CUSTOM_REQUEST_CONFIRMED
        | typeof NotificationType.CUSTOM_REQUEST_IN_PROGRESS
        | typeof NotificationType.CUSTOM_REQUEST_COMPLETED
        | typeof NotificationType.CUSTOM_REQUEST_DECLINED
        | typeof NotificationType.CUSTOM_REQUEST_CANCELLED
        | typeof NotificationType.CUSTOM_REQUEST_CANCELLATION_APPROVED
        | typeof NotificationType.CUSTOM_REQUEST_CANCELLATION_DECLINED;
      title?: string;
      message?: string;
    },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<NotificationDto | null> {
    const defaults: Record<typeof params.type, { title: string; message: string }> = {
      [NotificationType.CUSTOM_REQUEST_SUBMITTED]: {
        title: "Custom Request Submitted",
        message: `Your request ${params.reference} has been submitted and is pending confirmation.`,
      },
      [NotificationType.CUSTOM_REQUEST_CONFIRMED]: {
        title: "Custom Request Confirmed",
        message: `Your custom request ${params.reference} has been confirmed.`,
      },
      [NotificationType.CUSTOM_REQUEST_IN_PROGRESS]: {
        title: "Custom Request In Progress",
        message: `Your custom request ${params.reference} is now in progress.`,
      },
      [NotificationType.CUSTOM_REQUEST_COMPLETED]: {
        title: "Custom Request Completed",
        message: `Your custom request ${params.reference} has been completed.`,
      },
      [NotificationType.CUSTOM_REQUEST_DECLINED]: {
        title: "Custom Request Declined",
        message: `Your custom request ${params.reference} could not be fulfilled.`,
      },
      [NotificationType.CUSTOM_REQUEST_CANCELLED]: {
        title: "Custom Request Cancelled",
        message: `Your custom request ${params.reference} has been cancelled.`,
      },
      [NotificationType.CUSTOM_REQUEST_CANCELLATION_APPROVED]: {
        title: "Cancellation Approved",
        message: `Your cancellation request for ${params.reference} was approved.`,
      },
      [NotificationType.CUSTOM_REQUEST_CANCELLATION_DECLINED]: {
        title: "Cancellation Declined",
        message: `Your cancellation request for ${params.reference} was declined.`,
      },
    };

    const content = defaults[params.type];
    return this.createNotification(
      {
        customerId: params.customerId,
        title: params.title ?? content.title,
        message: params.message ?? content.message,
        type: params.type,
        relatedRecordType: NotificationRelatedType.CUSTOM_REQUEST,
        relatedRecordId: params.customRequestId,
        deduplicate: true,
      },
      tx,
    );
  }

  async notifyPromotionalOffer(
    params: { customerId: string; offerId: string; title: string; message: string },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<NotificationDto | null> {
    return this.createNotification(
      {
        customerId: params.customerId,
        title: params.title,
        message: params.message,
        type: NotificationType.PROMOTIONAL_OFFER,
        relatedRecordType: NotificationRelatedType.OFFER,
        relatedRecordId: params.offerId,
        deduplicate: true,
      },
      tx,
    );
  }

  async notifyGeneralAnnouncement(
    params: { customerId: string; title: string; message: string },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<NotificationDto | null> {
    return this.createNotification(
      {
        customerId: params.customerId,
        title: params.title,
        message: params.message,
        type: NotificationType.GENERAL_ANNOUNCEMENT,
        relatedRecordType: NotificationRelatedType.GENERAL,
        relatedRecordId: null,
      },
      tx,
    );
  }

  async listNotifications(customerId: string, query: ListNotificationsQuery) {
    const skip = (query.page - 1) * query.limit;
    const { items, total } = await notificationRepository.listByCustomer({
      customerId,
      isRead: query.read,
      skip,
      take: query.limit,
    });

    return {
      items: items.map(toNotificationDto),
      pagination: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async getUnreadCount(customerId: string): Promise<{ unreadCount: number }> {
    const unreadCount = await notificationRepository.countUnread(customerId);
    return { unreadCount };
  }

  async markAsRead(customerId: string, notificationId: string): Promise<NotificationDto> {
    const existing = await notificationRepository.findByIdAndCustomer(notificationId, customerId);
    if (!existing) {
      throw new NotFoundError("Notification not found");
    }

    if (!existing.isRead) {
      await notificationRepository.markAsRead(notificationId, customerId);
    }

    const updated = await notificationRepository.findByIdAndCustomer(notificationId, customerId);
    return toNotificationDto(updated!);
  }

  async markAllAsRead(customerId: string): Promise<{ updatedCount: number }> {
    const updatedCount = await notificationRepository.markAllAsRead(customerId);
    return { updatedCount };
  }

  async deleteNotification(customerId: string, notificationId: string): Promise<void> {
    const deletedCount = await notificationRepository.deleteOne(notificationId, customerId);
    if (deletedCount === 0) {
      throw new NotFoundError("Notification not found");
    }
  }

  async clearAllNotifications(customerId: string): Promise<{ deletedCount: number }> {
    const deletedCount = await notificationRepository.deleteAll(customerId);
    return { deletedCount };
  }

  async getSettings(customerId: string): Promise<NotificationSettingsDto> {
    const settings = await notificationRepository.getOrCreateSettings(customerId);
    return toSettingsDto(settings);
  }

  async updateSettings(
    customerId: string,
    input: UpdateNotificationSettingsInput,
  ): Promise<NotificationSettingsDto> {
    const updated = await notificationRepository.updateSettings(customerId, input);
    return toSettingsDto(updated);
  }
}

export const notificationService = new NotificationService();
