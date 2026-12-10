import {
  type AddressLabel,
  BookingStatus,
  type CustomerAddress,
  CustomRequestStatus,
  PurchaseStatus,
  RecurringOrderStatus,
} from "@/generated/prisma/client";
import { type PrismaTransactionClient, prisma } from "@/repositories/prisma";

const ACTIVE_BOOKING_STATUSES = [
  BookingStatus.PENDING_CONFIRMATION,
  BookingStatus.CONFIRMED,
  BookingStatus.IN_PROGRESS,
];

const ACTIVE_PURCHASE_STATUSES = [
  PurchaseStatus.SUBMITTED,
  PurchaseStatus.PENDING_CONFIRMATION,
  PurchaseStatus.CONFIRMED,
  PurchaseStatus.OUT_FOR_DELIVERY,
];

const ACTIVE_RECURRING_STATUSES = [RecurringOrderStatus.ACTIVE, RecurringOrderStatus.PAUSED];

const ACTIVE_CUSTOM_REQUEST_STATUSES = [
  CustomRequestStatus.PENDING_CONFIRMATION,
  CustomRequestStatus.CONFIRMED,
  CustomRequestStatus.IN_PROGRESS,
];

export class AddressRepository {
  async listByCustomer(
    customerId: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<CustomerAddress[]> {
    return tx.customerAddress.findMany({
      where: { customerId },
      orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }, { createdAt: "desc" }],
    });
  }

  async countByCustomer(
    customerId: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<number> {
    return tx.customerAddress.count({
      where: { customerId },
    });
  }

  async findByIdAndCustomer(
    id: string,
    customerId: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<CustomerAddress | null> {
    return tx.customerAddress.findFirst({
      where: { id, customerId },
    });
  }

  async unsetDefaultForCustomer(
    customerId: string,
    excludeAddressId?: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<void> {
    await tx.customerAddress.updateMany({
      where: {
        customerId,
        isDefault: true,
        ...(excludeAddressId ? { id: { not: excludeAddressId } } : {}),
      },
      data: { isDefault: false },
    });
  }

  async create(
    data: {
      customerId: string;
      label: AddressLabel;
      recipientName: string;
      mobile: string;
      fullAddress: string;
      latitude: number;
      longitude: number;
      isDefault: boolean;
    },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<CustomerAddress> {
    return tx.customerAddress.create({
      data,
    });
  }

  async updateById(
    id: string,
    data: {
      label?: AddressLabel;
      recipientName?: string;
      mobile?: string;
      fullAddress?: string;
      latitude?: number;
      longitude?: number;
      isDefault?: boolean;
    },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<CustomerAddress> {
    return tx.customerAddress.update({
      where: { id },
      data,
    });
  }

  async hasActiveTransactionReferences(
    addressId: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<boolean> {
    const [bookingCount, purchaseCount, recurringCount, customRequestCount] = await Promise.all([
      tx.booking.count({
        where: { addressId, status: { in: ACTIVE_BOOKING_STATUSES } },
      }),
      tx.purchase.count({
        where: { addressId, status: { in: ACTIVE_PURCHASE_STATUSES } },
      }),
      tx.recurringOrder.count({
        where: { addressId, status: { in: ACTIVE_RECURRING_STATUSES } },
      }),
      tx.customRequest.count({
        where: { addressId, status: { in: ACTIVE_CUSTOM_REQUEST_STATUSES } },
      }),
    ]);

    return bookingCount > 0 || purchaseCount > 0 || recurringCount > 0 || customRequestCount > 0;
  }

  async deleteById(
    id: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<void> {
    await tx.customerAddress.delete({
      where: { id },
    });
  }

  async findMostRecentOtherAddress(
    customerId: string,
    excludeAddressId: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<CustomerAddress | null> {
    return tx.customerAddress.findFirst({
      where: {
        customerId,
        id: { not: excludeAddressId },
      },
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
    });
  }
}

export const addressRepository = new AddressRepository();
