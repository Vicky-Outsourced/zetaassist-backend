import type {
  NotificationRelatedType,
  NotificationType,
  Prisma,
} from "@/generated/prisma/client";
import { type PrismaTransactionClient, prisma } from "@/repositories/prisma";

export class NotificationRepository {
  async getOrCreateSettings(
    customerId: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.notificationSettings.upsert({
      where: { customerId },
      update: {},
      create: {
        customerId,
        bookingUpdates: true,
        purchaseUpdates: true,
        recurringOrderUpdates: true,
        customRequestUpdates: true,
        promotionalNotifications: true,
        generalAnnouncements: true,
      },
    });
  }

  async updateSettings(
    customerId: string,
    data: {
      bookingUpdates?: boolean;
      purchaseUpdates?: boolean;
      recurringOrderUpdates?: boolean;
      customRequestUpdates?: boolean;
      promotionalNotifications?: boolean;
      generalAnnouncements?: boolean;
    },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.notificationSettings.upsert({
      where: { customerId },
      update: data,
      create: {
        customerId,
        bookingUpdates: data.bookingUpdates ?? true,
        purchaseUpdates: data.purchaseUpdates ?? true,
        recurringOrderUpdates: data.recurringOrderUpdates ?? true,
        customRequestUpdates: data.customRequestUpdates ?? true,
        promotionalNotifications: data.promotionalNotifications ?? true,
        generalAnnouncements: data.generalAnnouncements ?? true,
      },
    });
  }

  async findDuplicateNotification(
    params: {
      customerId: string;
      type: NotificationType;
      relatedRecordType: NotificationRelatedType | null;
      relatedRecordId: string | null;
    },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.notification.findFirst({
      where: {
        customerId: params.customerId,
        type: params.type,
        relatedRecordType: params.relatedRecordType,
        relatedRecordId: params.relatedRecordId,
      },
    });
  }

  async create(
    data: {
      customerId: string;
      title: string;
      message: string;
      type: NotificationType;
      relatedRecordType: NotificationRelatedType | null;
      relatedRecordId: string | null;
    },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.notification.create({
      data,
    });
  }

  async listByCustomer(params: {
    customerId: string;
    isRead?: boolean;
    skip: number;
    take: number;
  }) {
    const where: Prisma.NotificationWhereInput = {
      customerId: params.customerId,
      ...(params.isRead !== undefined ? { isRead: params.isRead } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: params.skip,
        take: params.take,
      }),
      prisma.notification.count({ where }),
    ]);

    return { items, total };
  }

  async countUnread(customerId: string): Promise<number> {
    return prisma.notification.count({
      where: {
        customerId,
        isRead: false,
      },
    });
  }

  async findByIdAndCustomer(notificationId: string, customerId: string) {
    return prisma.notification.findFirst({
      where: {
        id: notificationId,
        customerId,
      },
    });
  }

  async markAsRead(notificationId: string, customerId: string) {
    const result = await prisma.notification.updateMany({
      where: {
        id: notificationId,
        customerId,
      },
      data: { isRead: true },
    });
    return result.count;
  }

  async markAllAsRead(customerId: string): Promise<number> {
    const result = await prisma.notification.updateMany({
      where: {
        customerId,
        isRead: false,
      },
      data: { isRead: true },
    });
    return result.count;
  }

  async deleteOne(notificationId: string, customerId: string): Promise<number> {
    const result = await prisma.notification.deleteMany({
      where: {
        id: notificationId,
        customerId,
      },
    });
    return result.count;
  }

  async deleteAll(customerId: string): Promise<number> {
    const result = await prisma.notification.deleteMany({
      where: { customerId },
    });
    return result.count;
  }
}

export const notificationRepository = new NotificationRepository();
