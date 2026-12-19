import {
  Prisma,
  StorePriceApprovalStatus,
} from "@/generated/prisma/client";
import { type PrismaTransactionClient, prisma } from "@/repositories/prisma";

const approvalInclude = {
  purchase: {
    select: {
      id: true,
      reference: true,
      productId: true,
      productNameSnapshot: true,
      unitSnapshot: true,
      recurringOrderId: true,
      storeId: true,
      unitPriceSnapshot: true,
    },
  },
  booking: {
    select: {
      id: true,
      reference: true,
      serviceId: true,
      serviceNameSnapshot: true,
      storeId: true,
      serviceChargeSnapshot: true,
    },
  },
} satisfies Prisma.StorePriceApprovalInclude;

export class StorePriceApprovalRepository {
  async listByCustomer(
    params: {
      customerId: string;
      status?: StorePriceApprovalStatus;
      skip: number;
      take: number;
    },
    tx: PrismaTransactionClient = prisma,
  ) {
    const where: Prisma.StorePriceApprovalWhereInput = {
      customerId: params.customerId,
      ...(params.status ? { status: params.status } : {}),
    };
    const [items, total] = await Promise.all([
      tx.storePriceApproval.findMany({
        where,
        include: approvalInclude,
        orderBy: [{ createdAt: "desc" }],
        skip: params.skip,
        take: params.take,
      }),
      tx.storePriceApproval.count({ where }),
    ]);
    return { items, total };
  }

  async findByIdAndCustomer(
    approvalId: string,
    customerId: string,
    tx: PrismaTransactionClient = prisma,
  ) {
    return tx.storePriceApproval.findFirst({
      where: { id: approvalId, customerId },
      include: approvalInclude,
    });
  }

  async lockApprovalForUpdate(approvalId: string, tx: PrismaTransactionClient) {
    await tx.$queryRaw`
      SELECT id FROM "store_price_approvals"
      WHERE id = ${approvalId}::uuid
      FOR UPDATE
    `;
  }

  async supersedePendingForPurchase(purchaseId: string, tx: PrismaTransactionClient) {
    return tx.storePriceApproval.updateMany({
      where: {
        purchaseId,
        status: StorePriceApprovalStatus.PENDING,
      },
      data: {
        status: StorePriceApprovalStatus.SUPERSEDED,
        decidedAt: new Date(),
      },
    });
  }

  async supersedePendingForBooking(bookingId: string, tx: PrismaTransactionClient) {
    return tx.storePriceApproval.updateMany({
      where: {
        bookingId,
        status: StorePriceApprovalStatus.PENDING,
      },
      data: {
        status: StorePriceApprovalStatus.SUPERSEDED,
        decidedAt: new Date(),
      },
    });
  }
}

export const storePriceApprovalRepository = new StorePriceApprovalRepository();
