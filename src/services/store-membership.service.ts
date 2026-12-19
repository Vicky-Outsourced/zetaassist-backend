import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
  StoreQrInactiveError,
  StoreQrInvalidError,
} from "@/errors/app-error";
import {
  StoreLeaveScheduleAction,
  StoreMembershipStatus,
  StoreRemovalRequestStatus,
  StoreStatus,
} from "@/generated/prisma/client";
import { prisma } from "@/repositories/prisma";
import { storeMembershipRepository } from "@/repositories/store-membership.repository";
import { storeRepository } from "@/repositories/store.repository";
import type { LeaveStoreInput } from "@/validations/store.schema";

export class StoreMembershipService {
  /**
   * Idempotently associates an authenticated customer with a Store via QR.
   * - Supports ACTIVE and TEMPORARILY_CLOSED Stores.
   * - Safely reactivates a previously REMOVED membership without duplicating rows.
   * - Preserves REMOVAL_PENDING without bypassing pending cancellation requests.
   */
  async joinStoreByQr(customerId: string, qrIdentifier: string) {
    const store = await storeRepository.findByQrIdentifier(qrIdentifier);
    if (!store) {
      throw new StoreQrInvalidError();
    }
    if (store.status === StoreStatus.DRAFT || store.status === StoreStatus.INACTIVE) {
      throw new StoreQrInactiveError();
    }

    return prisma.$transaction(async (tx) => {
      await storeMembershipRepository.lockCustomerStoreScope(customerId, store.id, tx);
      const existing = await storeMembershipRepository.findByCustomerAndStore(
        customerId,
        store.id,
        tx,
      );

      if (!existing) {
        const created = await tx.customerStoreMembership.create({
          data: {
            customerId,
            storeId: store.id,
            status: StoreMembershipStatus.ACTIVE,
          },
          include: { store: true },
        });
        return {
          membership: this.toMembershipDto(created, 0),
          alreadyMember: false,
          removalPending: false,
        };
      }

      if (existing.status === StoreMembershipStatus.REMOVAL_PENDING) {
        return {
          membership: this.toMembershipDto(existing, 0),
          alreadyMember: true,
          removalPending: true,
        };
      }

      if (existing.status === StoreMembershipStatus.REMOVED) {
        const reactivated = await tx.customerStoreMembership.update({
          where: { id: existing.id },
          data: {
            status: StoreMembershipStatus.ACTIVE,
            joinedAt: new Date(),
            removedAt: null,
          },
          include: { store: true },
        });
        return {
          membership: this.toMembershipDto(reactivated, 0),
          alreadyMember: false,
          removalPending: false,
        };
      }

      return {
        membership: this.toMembershipDto(existing, 0),
        alreadyMember: true,
        removalPending: false,
      };
    });
  }

  async listMemberships(customerId: string) {
    const memberships = await storeMembershipRepository.listCustomerMemberships(customerId);
    const results = [];
    for (const m of memberships) {
      const affected = await storeMembershipRepository.findAffectedRecurringOrders(
        customerId,
        m.storeId,
      );
      results.push(this.toMembershipDto(m, affected.length));
    }
    return results;
  }

  async getRemovalImpact(customerId: string, storeId: string) {
    const membership = await storeMembershipRepository.findByCustomerAndStore(customerId, storeId);
    if (!membership || membership.status === StoreMembershipStatus.REMOVED) {
      throw new NotFoundError("Store membership not found");
    }

    const affected = await storeMembershipRepository.findAffectedRecurringOrders(
      customerId,
      storeId,
    );

    return {
      storeId: membership.storeId,
      storeName: membership.store.name,
      branchArea: membership.store.branchArea,
      membershipStatus: membership.status,
      affectedSchedules: affected.map((order) => ({
        recurringOrderId: order.id,
        reference: order.reference,
        productName: order.product.name,
        quantity: Number(order.quantity),
        unit: order.unitSnapshot,
        frequency: order.frequency,
        status: order.status,
        hasPendingCancellation: order.cancellationRequests[0]?.status === "PENDING",
      })),
    };
  }

  /**
   * Coordinates Store membership removal with active recurring schedules inside
   * a locked transaction.
   * - Recalculates affected schedules atomically (rejects stale client lists with 409).
   * - Immediately detaches CONTINUE schedules & adds per-schedule pricing exclusions.
   * - Creates a StoreMembershipRemovalRequest for REQUEST_CANCELLATION choices.
   */
  async leaveStore(customerId: string, storeId: string, input: LeaveStoreInput) {
    return prisma.$transaction(async (tx) => {
      await storeMembershipRepository.lockCustomerStoreScope(customerId, storeId, tx);

      const membership = await storeMembershipRepository.findByCustomerAndStore(
        customerId,
        storeId,
        tx,
      );
      if (!membership || membership.status === StoreMembershipStatus.REMOVED) {
        throw new NotFoundError("Store membership not found");
      }

      if (membership.status === StoreMembershipStatus.REMOVAL_PENDING) {
        return {
          status: "PENDING_REMOVAL" as const,
          membership: this.toMembershipDto(membership, 0),
        };
      }

      const affected = await storeMembershipRepository.findAffectedRecurringOrders(
        customerId,
        storeId,
        tx,
      );

      const decisionMap = new Map(input.decisions.map((d) => [d.recurringOrderId, d]));
      const affectedIds = new Set(affected.map((a) => a.id));

      for (const order of affected) {
        if (!decisionMap.has(order.id)) {
          throw new ConflictError(
            "Affected recurring schedules have changed. Please review and decide for all active schedules.",
          );
        }
      }
      for (const d of input.decisions) {
        if (!affectedIds.has(d.recurringOrderId)) {
          throw new BusinessRuleError(
            `Recurring schedule ${d.recurringOrderId} is not affected by this Store`,
          );
        }
      }

      const choices: Array<{
        recurringOrderId: string;
        cancellationRequestId: string | null;
        action: StoreLeaveScheduleAction;
      }> = [];

      let hasCancellationRequests = false;

      for (const order of affected) {
        const decision = decisionMap.get(order.id)!;
        if (decision.action === StoreLeaveScheduleAction.CONTINUE) {
          // Independent CONTINUE detachment + permanent per-schedule pricing exclusion
          await tx.recurringOrder.update({
            where: { id: order.id },
            data: {
              preferredStoreId: null,
              preferredStoreProductOfferingId: null,
              preferredStoreNameSnapshot: null,
            },
          });
          await storeMembershipRepository.upsertSchedulePricingExclusion(order.id, storeId, tx);
          choices.push({
            recurringOrderId: order.id,
            cancellationRequestId: null,
            action: StoreLeaveScheduleAction.CONTINUE,
          });
        } else {
          hasCancellationRequests = true;
          const existingPending = order.cancellationRequests[0];
          const cancellationReq =
            existingPending && existingPending.status === "PENDING"
              ? existingPending
              : await tx.recurringOrderCancellationRequest.create({
                  data: {
                    recurringOrderId: order.id,
                    reason: decision.reason ?? "Customer requested cancellation during Store removal",
                  },
                });
          choices.push({
            recurringOrderId: order.id,
            cancellationRequestId: cancellationReq.id,
            action: StoreLeaveScheduleAction.REQUEST_CANCELLATION,
          });
        }
      }

      const now = new Date();
      if (!hasCancellationRequests) {
        const updated = await tx.customerStoreMembership.update({
          where: { id: membership.id },
          data: {
            status: StoreMembershipStatus.REMOVED,
            removedAt: now,
          },
          include: { store: true },
        });
        await storeMembershipRepository.createRemovalRequestWithChoices(
          {
            membershipId: membership.id,
            status: StoreRemovalRequestStatus.COMPLETED,
            resolvedAt: now,
            choices,
          },
          tx,
        );
        return {
          status: "REMOVED" as const,
          membership: this.toMembershipDto(updated, 0),
        };
      }

      const pendingMembership = await tx.customerStoreMembership.update({
        where: { id: membership.id },
        data: {
          status: StoreMembershipStatus.REMOVAL_PENDING,
        },
        include: { store: true },
      });

      await storeMembershipRepository.createRemovalRequestWithChoices(
        {
          membershipId: membership.id,
          status: StoreRemovalRequestStatus.PENDING,
          choices,
        },
        tx,
      );

      return {
        status: "PENDING_REMOVAL" as const,
        membership: this.toMembershipDto(pendingMembership, affected.length),
      };
    });
  }

  private toMembershipDto(
    m: NonNullable<Awaited<ReturnType<typeof storeMembershipRepository.findByCustomerAndStore>>>,
    activeRecurringCount: number,
  ) {
    return {
      id: m.id,
      storeId: m.storeId,
      storeCode: m.store.code,
      storeName: m.store.name,
      branchArea: m.store.branchArea,
      qrIdentifier: m.store.qrIdentifier,
      storeStatus: m.store.status,
      membershipStatus: m.status,
      removalPending: m.status === StoreMembershipStatus.REMOVAL_PENDING,
      joinedAt: m.joinedAt.toISOString(),
      activeRecurringCount,
    };
  }
}

export const storeMembershipService = new StoreMembershipService();
