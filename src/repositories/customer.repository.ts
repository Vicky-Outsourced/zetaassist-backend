import type { Customer } from "@/generated/prisma/client";
import { type PrismaTransactionClient, prisma } from "@/repositories/prisma";

export class CustomerRepository {
  async findByGoogleSubjectId(
    googleSubjectId: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<Customer | null> {
    return tx.customer.findUnique({
      where: { googleSubjectId },
    });
  }

  async findActiveById(
    id: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<Customer | null> {
    return tx.customer.findFirst({
      where: { id, deletedAt: null },
    });
  }

  async createWithDefaultNotificationSettings(
    data: {
      name: string;
      email: string;
      googleSubjectId: string;
    },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<Customer> {
    return tx.customer.create({
      data: {
        name: data.name,
        email: data.email,
        googleSubjectId: data.googleSubjectId,
        notificationSettings: {
          create: {
            bookingUpdates: true,
            purchaseUpdates: true,
            recurringOrderUpdates: true,
            customRequestUpdates: true,
            promotionalNotifications: true,
            generalAnnouncements: true,
          },
        },
      },
    });
  }

  async updateProfile(
    id: string,
    data: { name?: string; mobile?: string | null },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<Customer> {
    return tx.customer.update({
      where: { id },
      data,
    });
  }

  async anonymizeAndSoftDelete(
    id: string,
    deletedAt: Date,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<Customer> {
    return tx.customer.update({
      where: { id },
      data: {
        deletedAt,
        name: "Deleted Customer",
        mobile: null,
        email: `deleted+${id}@anonymized.local`,
        googleSubjectId: `deleted:${id}`,
      },
    });
  }
}

export const customerRepository = new CustomerRepository();
