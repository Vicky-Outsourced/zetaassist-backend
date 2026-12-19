import { calculateExactInrTotal, validateProductQuantity } from "@/domain/quantity-and-pricing";
import {
  evaluateProductOffering,
  evaluateServiceOffering,
  getEffectiveConnectedStoreIds,
  toPaise,
} from "@/domain/store-pricing";
import {
  ApprovalStaleError,
  ConflictError,
  NotFoundError,
} from "@/errors/app-error";
import {
  NotificationRelatedType,
  NotificationType,
  StorePriceApprovalStatus,
  StoreSourceChangeType,
} from "@/generated/prisma/client";
import { prisma } from "@/repositories/prisma";
import { storeMembershipRepository } from "@/repositories/store-membership.repository";
import { storePriceApprovalRepository } from "@/repositories/store-price-approval.repository";
import { storeRepository } from "@/repositories/store.repository";
import { buildPaginationMeta } from "@/utils/pagination";
import type {
  ListPriceApprovalsQuery,
  PriceApprovalDecisionInput,
} from "@/validations/store.schema";

export class StorePriceApprovalService {
  async listApprovals(customerId: string, query: ListPriceApprovalsQuery) {
    const skip = (query.page - 1) * query.limit;
    const { items, total } = await storePriceApprovalRepository.listByCustomer({
      customerId,
      status: query.status,
      skip,
      take: query.limit,
    });
    return {
      items: items.map((a) => this.toApprovalDto(a)),
      pagination: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async getApproval(customerId: string, approvalId: string) {
    const approval = await storePriceApprovalRepository.findByIdAndCustomer(
      approvalId,
      customerId,
    );
    if (!approval) {
      throw new NotFoundError("Price approval not found");
    }
    return this.toApprovalDto(approval);
  }

  /**
   * Submits customer Approve or Reject decision with dual stale-state checks:
   * 1. Proposed offering must still be eligible & match `proposedPrice`.
   * 2. Target order's current source & accepted price must still match
   *    `originalStoreId` & `originalPrice`.
   */
  async decideApproval(
    customerId: string,
    approvalId: string,
    input: PriceApprovalDecisionInput,
  ) {
    const result = await prisma.$transaction(async (tx) => {
      await storePriceApprovalRepository.lockApprovalForUpdate(approvalId, tx);
      const approval = await storePriceApprovalRepository.findByIdAndCustomer(
        approvalId,
        customerId,
        tx,
      );
      if (!approval) {
        throw new NotFoundError("Price approval not found");
      }
      if (approval.status !== StorePriceApprovalStatus.PENDING) {
        throw new ConflictError(
          `This price approval has already been ${approval.status.toLowerCase()}`,
        );
      }

      const now = new Date();

      if (approval.purchaseId) {
        const purchase = await tx.purchase.findUnique({
          where: { id: approval.purchaseId },
          include: { product: true },
        });
        if (!purchase) {
          throw new NotFoundError("Associated purchase not found");
        }

        // Check (2): original transaction source & accepted price still match
        const originalMatches =
          purchase.storeId === approval.originalStoreId &&
          toPaise(purchase.unitPriceSnapshot.toString()) ===
            toPaise(approval.originalPrice.toString());

        if (!originalMatches) {
          await tx.storePriceApproval.update({
            where: { id: approval.id },
            data: { status: StorePriceApprovalStatus.SUPERSEDED, decidedAt: now },
          });
          throw new ApprovalStaleError();
        }

        if (input.decision === "REJECTED") {
          const rejected = await tx.storePriceApproval.update({
            where: { id: approval.id },
            data: {
              status: StorePriceApprovalStatus.REJECTED,
              customerNote: input.note ?? null,
              decidedAt: now,
            },
            include: {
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
            },
          });

          await tx.notification.create({
            data: {
              customerId,
              title: "Price Change Rejected",
              message: `You declined the higher price proposal for ${purchase.productNameSnapshot}. Your accepted price remains unchanged.`,
              type: NotificationType.STORE_PRICE_APPROVAL_RESOLVED,
              relatedRecordType: NotificationRelatedType.PURCHASE,
              relatedRecordId: purchase.id,
            },
          });

          return { approval: this.toApprovalDto(rejected) };
        }

        // Check (1) for APPROVED: proposed offering still valid & matches proposedPrice
        const offering = approval.proposedStoreProductOfferingId
          ? await storeRepository.findProductOfferingById(
              approval.proposedStoreProductOfferingId,
              tx,
            )
          : null;

        const activeStoreIds = await storeMembershipRepository.findActiveStoreIdsForCustomer(
          customerId,
          tx,
        );
        const excludedStoreIds = purchase.recurringOrderId
          ? await storeMembershipRepository.findExcludedStoreIdsForSchedule(
              purchase.recurringOrderId,
              tx,
            )
          : undefined;
        const effectiveConnectedIds = getEffectiveConnectedStoreIds(
          activeStoreIds,
          excludedStoreIds,
        );

        const evaluated = offering
          ? evaluateProductOffering({
              candidate: {
                offeringId: offering.id,
                storeId: offering.storeId,
                storeCode: offering.store.code,
                storeName: offering.store.name,
                branchArea: offering.store.branchArea,
                storeStatus: offering.store.status,
                basePrice: offering.basePrice.toString(),
                isAvailable: offering.isAvailable,
                isActive: offering.isActive,
              },
              productMrp:
                purchase.product.mrp !== null ? purchase.product.mrp.toString() : null,
              connectedStoreIds: effectiveConnectedIds,
              productActive: purchase.product.isActive,
              productAvailable: purchase.product.isAvailable,
            })
          : null;

        if (
          !evaluated ||
          evaluated.customerPricePaise !== toPaise(approval.proposedPrice.toString())
        ) {
          await tx.storePriceApproval.update({
            where: { id: approval.id },
            data: { status: StorePriceApprovalStatus.SUPERSEDED, decidedAt: now },
          });
          throw new ApprovalStaleError();
        }

        const { quantityMilli } = validateProductQuantity({
          quantity: Number(purchase.quantity),
          quantityModel: purchase.product.quantityModel,
          minimumQuantity: Number(purchase.product.minimumQuantity),
          maximumQuantity:
            purchase.product.maximumQuantity !== null
              ? Number(purchase.product.maximumQuantity)
              : null,
          quantityIncrement: Number(purchase.product.quantityIncrement),
        });
        const { unitPriceFormatted, totalPriceFormatted } = calculateExactInrTotal({
          quantityMilli,
          unitPrice: evaluated.customerPriceFormatted,
        });

        await tx.purchase.update({
          where: { id: purchase.id },
          data: {
            storeId: evaluated.storeId,
            storeProductOfferingId: evaluated.offeringId,
            storeNameSnapshot: evaluated.storeName,
            storeBranchSnapshot: evaluated.branchArea,
            unitPriceSnapshot: unitPriceFormatted,
            totalPriceSnapshot: totalPriceFormatted,
          },
        });

        await tx.storeSourceChange.create({
          data: {
            purchaseId: purchase.id,
            changeType: StoreSourceChangeType.HIGHER_APPROVED,
            previousStoreId: approval.originalStoreId,
            previousStoreNameSnapshot: approval.originalStoreNameSnapshot,
            newStoreId: evaluated.storeId,
            newStoreNameSnapshot: evaluated.storeName,
            previousStoreProductOfferingId: purchase.storeProductOfferingId,
            newStoreProductOfferingId: evaluated.offeringId,
            previousPrice: approval.originalPrice,
            newPrice: unitPriceFormatted,
            reason: approval.reason,
          },
        });

        const approved = await tx.storePriceApproval.update({
          where: { id: approval.id },
          data: {
            status: StorePriceApprovalStatus.APPROVED,
            customerNote: input.note ?? null,
            decidedAt: now,
          },
          include: {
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
          },
        });

        await tx.notification.create({
          data: {
            customerId,
            title: "Price Change Approved",
            message: `Updated ${purchase.productNameSnapshot} source to ${evaluated.storeName} at ₹${unitPriceFormatted}.`,
            type: NotificationType.STORE_PRICE_APPROVAL_RESOLVED,
            relatedRecordType: NotificationRelatedType.PURCHASE,
            relatedRecordId: purchase.id,
          },
        });

        return { approval: this.toApprovalDto(approved) };
      }

      // Booking target
      const booking = await tx.booking.findUnique({
        where: { id: approval.bookingId! },
        include: { service: true },
      });
      if (!booking) {
        throw new NotFoundError("Associated booking not found");
      }

      const originalBookingMatches =
        booking.storeId === approval.originalStoreId &&
        toPaise(booking.serviceChargeSnapshot.toString()) ===
          toPaise(approval.originalPrice.toString());

      if (!originalBookingMatches) {
        await tx.storePriceApproval.update({
          where: { id: approval.id },
          data: { status: StorePriceApprovalStatus.SUPERSEDED, decidedAt: now },
        });
        throw new ApprovalStaleError();
      }

      if (input.decision === "REJECTED") {
        const rejected = await tx.storePriceApproval.update({
          where: { id: approval.id },
          data: {
            status: StorePriceApprovalStatus.REJECTED,
            customerNote: input.note ?? null,
            decidedAt: now,
          },
          include: {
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
          },
        });

        await tx.notification.create({
          data: {
            customerId,
            title: "Service Price Change Rejected",
            message: `You declined the higher price proposal for ${booking.serviceNameSnapshot}. Your accepted charge remains unchanged.`,
            type: NotificationType.STORE_PRICE_APPROVAL_RESOLVED,
            relatedRecordType: NotificationRelatedType.BOOKING,
            relatedRecordId: booking.id,
          },
        });

        return { approval: this.toApprovalDto(rejected) };
      }

      const serviceOffering = approval.proposedStoreServiceOfferingId
        ? await storeRepository.findServiceOfferingById(
            approval.proposedStoreServiceOfferingId,
            tx,
          )
        : null;
      const evaluatedService = serviceOffering
        ? evaluateServiceOffering({
            candidate: {
              offeringId: serviceOffering.id,
              storeId: serviceOffering.storeId,
              storeCode: serviceOffering.store.code,
              storeName: serviceOffering.store.name,
              branchArea: serviceOffering.store.branchArea,
              storeStatus: serviceOffering.store.status,
              storePrice: serviceOffering.storePrice.toString(),
              isAvailable: serviceOffering.isAvailable,
              isActive: serviceOffering.isActive,
            },
            serviceActive: booking.service.isActive,
          })
        : null;

      if (
        !evaluatedService ||
        evaluatedService.storePricePaise !== toPaise(approval.proposedPrice.toString())
      ) {
        await tx.storePriceApproval.update({
          where: { id: approval.id },
          data: { status: StorePriceApprovalStatus.SUPERSEDED, decidedAt: now },
        });
        throw new ApprovalStaleError();
      }

      await tx.booking.update({
        where: { id: booking.id },
        data: {
          storeId: evaluatedService.storeId,
          storeServiceOfferingId: evaluatedService.offeringId,
          storeNameSnapshot: evaluatedService.storeName,
          storeBranchSnapshot: evaluatedService.branchArea,
          serviceChargeSnapshot: evaluatedService.storePriceFormatted,
        },
      });

      await tx.storeSourceChange.create({
        data: {
          bookingId: booking.id,
          changeType: StoreSourceChangeType.HIGHER_APPROVED,
          previousStoreId: approval.originalStoreId,
          previousStoreNameSnapshot: approval.originalStoreNameSnapshot,
          newStoreId: evaluatedService.storeId,
          newStoreNameSnapshot: evaluatedService.storeName,
          previousStoreServiceOfferingId: booking.storeServiceOfferingId,
          newStoreServiceOfferingId: evaluatedService.offeringId,
          previousPrice: approval.originalPrice,
          newPrice: evaluatedService.storePriceFormatted,
          reason: approval.reason,
        },
      });

      const approved = await tx.storePriceApproval.update({
        where: { id: approval.id },
        data: {
          status: StorePriceApprovalStatus.APPROVED,
          customerNote: input.note ?? null,
          decidedAt: now,
        },
        include: {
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
        },
      });

      await tx.notification.create({
        data: {
          customerId,
          title: "Service Price Change Approved",
          message: `Updated ${booking.serviceNameSnapshot} source to ${evaluatedService.storeName} at ₹${evaluatedService.storePriceFormatted}.`,
          type: NotificationType.STORE_PRICE_APPROVAL_RESOLVED,
          relatedRecordType: NotificationRelatedType.BOOKING,
          relatedRecordId: booking.id,
        },
      });

      return { approval: this.toApprovalDto(approved) };
    });

    return result;
  }

  private toApprovalDto(
    a: NonNullable<Awaited<ReturnType<typeof storePriceApprovalRepository.findByIdAndCustomer>>>,
  ) {
    return {
      id: a.id,
      scope: a.scope,
      status: a.status,
      purchaseId: a.purchaseId,
      bookingId: a.bookingId,
      recurringOrderId: a.purchase?.recurringOrderId ?? null,
      orderReference: a.purchase?.reference ?? a.booking?.reference ?? "",
      itemName: a.purchase?.productNameSnapshot ?? a.booking?.serviceNameSnapshot ?? "",
      unit: a.purchase?.unitSnapshot ?? null,
      quantity: a.quantity !== null ? Number(a.quantity) : null,
      originalStoreName: a.originalStoreNameSnapshot,
      proposedStoreId: a.proposedStoreId,
      proposedStoreName: a.proposedStoreNameSnapshot,
      originalPrice: Number(a.originalPrice),
      proposedPrice: Number(a.proposedPrice),
      priceDifference: Number(a.priceDifference),
      reason: a.reason,
      customerNote: a.customerNote,
      decidedAt: a.decidedAt ? a.decidedAt.toISOString() : null,
      createdAt: a.createdAt.toISOString(),
    };
  }
}

export const storePriceApprovalService = new StorePriceApprovalService();
