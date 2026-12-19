import {
  CancellationRequestStatus,
  type DayOfWeek,
  type DeliverySlot,
  FileVisibility,
  type Prisma,
  type PurchaseStatus,
  type RecurrenceFrequency,
  RecurringOrderStatus,
} from "@/generated/prisma/client";
import { type PrismaTransactionClient, prisma } from "@/repositories/prisma";

const recurringOrderInclude = {
  product: {
    select: {
      id: true,
      name: true,
      isPerishable: true,
      isActive: true,
      isAvailable: true,
      price: true,
      mrp: true,
      unit: true,
      quantityModel: true,
      quantityIncrement: true,
      minimumQuantity: true,
      maximumQuantity: true,
      images: {
        where: { fileAsset: { visibility: FileVisibility.PUBLIC } },
        orderBy: { displayOrder: "asc" as const },
        take: 1,
        include: {
          fileAsset: {
            select: {
              id: true,
              storageKey: true,
              visibility: true,
              width: true,
              height: true,
            },
          },
        },
      },
    },
  },
  deliveries: {
    orderBy: [{ deliveryDate: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      reference: true,
      deliveryDate: true,
      deliverySlot: true,
      unitPriceSnapshot: true,
      totalPriceSnapshot: true,
      storeId: true,
      storeNameSnapshot: true,
      storeBranchSnapshot: true,
      status: true,
    },
  },
  cancellationRequests: {
    orderBy: { createdAt: "desc" },
    take: 1,
  },
} satisfies Prisma.RecurringOrderInclude;

export class RecurringOrderRepository {
  async lockByIdForUpdate(
    recurringOrderId: string,
    tx: PrismaTransactionClient | typeof prisma,
  ): Promise<void> {
    await tx.$queryRaw`SELECT id FROM recurring_orders WHERE id = ${recurringOrderId}::uuid FOR UPDATE`;
  }

  async create(
    data: {
      reference: string;
      customerId: string;
      productId: string;
      addressId: string;
      preferredStoreId?: string | null;
      preferredStoreProductOfferingId?: string | null;
      preferredStoreNameSnapshot?: string | null;
      unitSnapshot: string;
      quantity: Prisma.Decimal | string | number;
      frequency: RecurrenceFrequency;
      startDate: Date;
      endDate: Date;
      deliveryDays: DayOfWeek[];
      deliveryDates: number[];
      deliverySlot: DeliverySlot | null;
      addressSnapshot: Prisma.InputJsonValue;
      latitude: Prisma.Decimal | string | number;
      longitude: Prisma.Decimal | string | number;
    },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.recurringOrder.create({
      data: {
        ...data,
        status: RecurringOrderStatus.ACTIVE,
      },
      include: recurringOrderInclude,
    });
  }

  async findByIdAndCustomer(
    recurringOrderId: string,
    customerId: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.recurringOrder.findFirst({
      where: {
        id: recurringOrderId,
        customerId,
      },
      include: recurringOrderInclude,
    });
  }

  async findById(
    recurringOrderId: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.recurringOrder.findUnique({
      where: { id: recurringOrderId },
      include: recurringOrderInclude,
    });
  }

  async listByCustomer(params: {
    customerId: string;
    status?: RecurringOrderStatus;
    skip: number;
    take: number;
  }) {
    const where: Prisma.RecurringOrderWhereInput = {
      customerId: params.customerId,
      ...(params.status ? { status: params.status } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.recurringOrder.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: params.skip,
        take: params.take,
        include: recurringOrderInclude,
      }),
      prisma.recurringOrder.count({ where }),
    ]);

    return { items, total };
  }

  async updateStatus(
    recurringOrderId: string,
    status: RecurringOrderStatus,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.recurringOrder.update({
      where: { id: recurringOrderId },
      data: { status },
      include: recurringOrderInclude,
    });
  }

  async listExistingDeliveryDateIsos(
    recurringOrderId: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ): Promise<Set<string>> {
    const rows = await tx.purchase.findMany({
      where: { recurringOrderId },
      select: { deliveryDate: true },
    });
    return new Set(rows.map((r) => r.deliveryDate.toISOString().slice(0, 10)));
  }

  async listDeliveries(params: {
    recurringOrderId: string;
    customerId: string;
    status?: PurchaseStatus;
    fromDate?: Date;
    toDate?: Date;
    skip: number;
    take: number;
  }) {
    const where: Prisma.PurchaseWhereInput = {
      recurringOrderId: params.recurringOrderId,
      customerId: params.customerId,
      ...(params.status ? { status: params.status } : {}),
      ...(params.fromDate || params.toDate
        ? {
            deliveryDate: {
              ...(params.fromDate ? { gte: params.fromDate } : {}),
              ...(params.toDate ? { lte: params.toDate } : {}),
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.purchase.findMany({
        where,
        orderBy: [{ deliveryDate: "asc" }, { createdAt: "asc" }],
        skip: params.skip,
        take: params.take,
      }),
      prisma.purchase.count({ where }),
    ]);

    return { items, total };
  }

  async findPendingCancellationRequest(
    recurringOrderId: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.recurringOrderCancellationRequest.findFirst({
      where: {
        recurringOrderId,
        status: CancellationRequestStatus.PENDING,
      },
    });
  }

  async createCancellationRequest(
    data: {
      recurringOrderId: string;
      reason: string | null;
    },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.recurringOrderCancellationRequest.create({
      data: {
        recurringOrderId: data.recurringOrderId,
        reason: data.reason,
        status: CancellationRequestStatus.PENDING,
      },
    });
  }
}

export const recurringOrderRepository = new RecurringOrderRepository();
