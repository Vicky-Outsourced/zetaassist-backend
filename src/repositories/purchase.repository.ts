import {
  CancellationRequestStatus,
  type DeliverySlot,
  FileVisibility,
  type Prisma,
  PurchaseStatus,
} from "@/generated/prisma/client";
import { type PrismaTransactionClient, prisma } from "@/repositories/prisma";

const purchaseInclude = {
  product: {
    select: {
      id: true,
      isPerishable: true,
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
  cancellationRequests: {
    orderBy: { createdAt: "desc" as const },
    take: 1,
  },
} as const;

export class PurchaseRepository {
  async create(
    data: {
      reference: string;
      customerId: string;
      productId: string;
      addressId: string;
      recurringOrderId?: string | null;
      storeId?: string | null;
      storeProductOfferingId?: string | null;
      storeNameSnapshot?: string | null;
      storeBranchSnapshot?: string | null;
      productNameSnapshot: string;
      unitSnapshot: string;
      quantity: Prisma.Decimal | string | number;
      unitPriceSnapshot: Prisma.Decimal | string | number;
      totalPriceSnapshot: Prisma.Decimal | string | number;
      addressSnapshot: Prisma.InputJsonValue;
      latitude: Prisma.Decimal | string | number;
      longitude: Prisma.Decimal | string | number;
      deliveryDate: Date;
      deliverySlot: DeliverySlot | null;
    },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.purchase.create({
      data: {
        ...data,
        status: PurchaseStatus.SUBMITTED,
      },
      include: purchaseInclude,
    });
  }

  async listByCustomer(params: {
    customerId: string;
    status?: PurchaseStatus;
    skip: number;
    take: number;
  }) {
    const where: Prisma.PurchaseWhereInput = {
      customerId: params.customerId,
      ...(params.status ? { status: params.status } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.purchase.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: params.skip,
        take: params.take,
        include: purchaseInclude,
      }),
      prisma.purchase.count({ where }),
    ]);

    return { items, total };
  }

  async findByIdAndCustomer(
    purchaseId: string,
    customerId: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.purchase.findFirst({
      where: {
        id: purchaseId,
        customerId,
      },
      include: purchaseInclude,
    });
  }

  async findPendingCancellationRequest(
    purchaseId: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.purchaseCancellationRequest.findFirst({
      where: {
        purchaseId,
        status: CancellationRequestStatus.PENDING,
      },
    });
  }

  async createCancellationRequest(
    data: {
      purchaseId: string;
      reason: string | null;
    },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.purchaseCancellationRequest.create({
      data: {
        purchaseId: data.purchaseId,
        reason: data.reason,
        status: CancellationRequestStatus.PENDING,
      },
    });
  }

  async listCancellationRequestsForPurchase(purchaseId: string) {
    return prisma.purchaseCancellationRequest.findMany({
      where: { purchaseId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
  }
}

export const purchaseRepository = new PurchaseRepository();
