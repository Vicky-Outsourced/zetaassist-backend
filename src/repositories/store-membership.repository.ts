import {
  Prisma,
  PurchaseStatus,
  RecurringOrderStatus,
  StoreLeaveScheduleAction,
  StoreMembershipStatus,
  StoreRemovalRequestStatus,
} from "@/generated/prisma/client";
import { type PrismaTransactionClient, prisma } from "@/repositories/prisma";

export class StoreMembershipRepository {
  async findActiveStoreIdsForCustomer(
    customerId: string,
    tx: PrismaTransactionClient = prisma,
  ): Promise<Set<string>> {
    const rows = await tx.customerStoreMembership.findMany({
      where: {
        customerId,
        status: StoreMembershipStatus.ACTIVE,
      },
      select: { storeId: true },
    });
    return new Set(rows.map((r) => r.storeId));
  }

  async findByCustomerAndStore(
    customerId: string,
    storeId: string,
    tx: PrismaTransactionClient = prisma,
  ) {
    return tx.customerStoreMembership.findUnique({
      where: {
        customerId_storeId: { customerId, storeId },
      },
      include: { store: true },
    });
  }

  /**
   * Acquires a row-level lock on the customer's membership for `storeId`
   * (or falls back to locking the Customer row if no membership exists yet)
   * to serialize concurrent `leaveStore` and `createRecurringOrder` calls.
   */
  async lockCustomerStoreScope(
    customerId: string,
    storeId: string,
    tx: PrismaTransactionClient,
  ): Promise<void> {
    const lockedMembership = await tx.$queryRaw<Array<{ id: string }>>(
      Prisma.sql`
        SELECT id FROM "customer_store_memberships"
        WHERE "customer_id" = ${customerId}::uuid AND "store_id" = ${storeId}::uuid
        FOR UPDATE
      `,
    );
    if (lockedMembership.length === 0) {
      await tx.$queryRaw`
        SELECT id FROM "customers"
        WHERE id = ${customerId}::uuid
        FOR UPDATE
      `;
    }
  }

  async listCustomerMemberships(customerId: string, tx: PrismaTransactionClient = prisma) {
    return tx.customerStoreMembership.findMany({
      where: {
        customerId,
        status: {
          in: [StoreMembershipStatus.ACTIVE, StoreMembershipStatus.REMOVAL_PENDING],
        },
      },
      include: { store: true },
      orderBy: [{ joinedAt: "desc" }],
    });
  }

  /**
   * Finds all ACTIVE or PAUSED recurring orders for `customerId` that are
   * associated with `storeId` (either as preferredStoreId or via upcoming
   * unfulfilled Purchase deliveries).
   */
  async findAffectedRecurringOrders(
    customerId: string,
    storeId: string,
    tx: PrismaTransactionClient = prisma,
  ) {
    return tx.recurringOrder.findMany({
      where: {
        customerId,
        status: { in: [RecurringOrderStatus.ACTIVE, RecurringOrderStatus.PAUSED] },
        OR: [
          { preferredStoreId: storeId },
          {
            deliveries: {
              some: {
                storeId,
                status: {
                  in: [
                    PurchaseStatus.SUBMITTED,
                    PurchaseStatus.PENDING_CONFIRMATION,
                    PurchaseStatus.CONFIRMED,
                  ],
                },
              },
            },
          },
        ],
      },
      include: {
        product: {
          include: {
            images: {
              orderBy: { displayOrder: "asc" },
              take: 1,
              include: { fileAsset: true },
            },
          },
        },
        cancellationRequests: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async upsertSchedulePricingExclusion(
    recurringOrderId: string,
    storeId: string,
    tx: PrismaTransactionClient,
  ) {
    return tx.recurringOrderStorePricingExclusion.upsert({
      where: {
        recurringOrderId_storeId: { recurringOrderId, storeId },
      },
      create: { recurringOrderId, storeId },
      update: {},
    });
  }

  async findExcludedStoreIdsForSchedule(
    recurringOrderId: string,
    tx: PrismaTransactionClient = prisma,
  ): Promise<Set<string>> {
    const rows = await tx.recurringOrderStorePricingExclusion.findMany({
      where: { recurringOrderId },
      select: { storeId: true },
    });
    return new Set(rows.map((r) => r.storeId));
  }

  async findPendingRemovalRequestByMembership(
    membershipId: string,
    tx: PrismaTransactionClient,
  ) {
    return tx.storeMembershipRemovalRequest.findFirst({
      where: {
        membershipId,
        status: StoreRemovalRequestStatus.PENDING,
      },
      include: {
        scheduleChoices: {
          include: {
            cancellationRequest: true,
          },
        },
      },
    });
  }

  async findRemovalRequestByCancellationRequestId(
    cancellationRequestId: string,
    tx: PrismaTransactionClient,
  ) {
    const choice = await tx.storeMembershipLeaveScheduleChoice.findFirst({
      where: { cancellationRequestId },
      include: {
        removalRequest: {
          include: {
            membership: { include: { store: true } },
            scheduleChoices: {
              include: { cancellationRequest: true },
            },
          },
        },
      },
    });
    return choice?.removalRequest ?? null;
  }

  async createRemovalRequestWithChoices(
    data: {
      membershipId: string;
      status: StoreRemovalRequestStatus;
      resolvedAt?: Date;
      choices: Array<{
        recurringOrderId: string;
        cancellationRequestId: string | null;
        action: StoreLeaveScheduleAction;
      }>;
    },
    tx: PrismaTransactionClient,
  ) {
    return tx.storeMembershipRemovalRequest.create({
      data: {
        membershipId: data.membershipId,
        status: data.status,
        resolvedAt: data.resolvedAt ?? null,
        scheduleChoices: {
          create: data.choices,
        },
      },
    });
  }
}

export const storeMembershipRepository = new StoreMembershipRepository();
