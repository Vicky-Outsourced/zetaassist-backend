import { calculateExactInrTotal, validateProductQuantity } from "@/domain/quantity-and-pricing";
import {
  evaluateProductOffering,
  evaluateServiceOffering,
  formatPaise,
  getEffectiveConnectedStoreIds,
  selectBestAndSortedProductOffers,
  toPaise,
} from "@/domain/store-pricing";
import { BusinessRuleError, ConflictError, NotFoundError } from "@/errors/app-error";
import {
  BookingStatus,
  CancellationRequestStatus,
  NotificationRelatedType,
  NotificationType,
  PurchaseStatus,
  RecurringOrderStatus,
  type Store,
  StoreLeaveScheduleAction,
  StoreMembershipStatus,
  StorePriceApprovalScope,
  StorePriceApprovalStatus,
  StoreRemovalRequestStatus,
  StoreSourceChangeType,
  StoreStatus,
} from "@/generated/prisma/client";
import { internalAuditRepository } from "@/repositories/internal-audit.repository";
import { prisma } from "@/repositories/prisma";
import { storeMembershipRepository } from "@/repositories/store-membership.repository";
import { storePriceApprovalRepository } from "@/repositories/store-price-approval.repository";
import { storeRepository } from "@/repositories/store.repository";
import type {
  CreateInternalStoreInput,
  InternalSourceChangeInput,
  UpdateInternalStoreInput,
  UpsertStoreProductOfferingInput,
  UpsertStoreServiceOfferingInput,
} from "@/validations/internal-store.schema";

export interface InternalStoreDto {
  id: string;
  code: string;
  name: string;
  branchArea: string;
  qrIdentifier: string | null;
  status: StoreStatus;
  createdAt: string;
  updatedAt: string;
}

function toStoreDto(store: Store): InternalStoreDto {
  return {
    id: store.id,
    code: store.code,
    name: store.name,
    branchArea: store.branchArea,
    qrIdentifier: store.qrIdentifier,
    status: store.status,
    createdAt: store.createdAt.toISOString(),
    updatedAt: store.updatedAt.toISOString(),
  };
}

export class InternalStoreOpsService {
  async listStores(): Promise<InternalStoreDto[]> {
    const stores = await storeRepository.listAll();
    return stores.map(toStoreDto);
  }

  async getStore(storeId: string): Promise<InternalStoreDto> {
    const store = await storeRepository.findById(storeId);
    if (!store) {
      throw new NotFoundError("Store not found");
    }
    return toStoreDto(store);
  }

  async createStore(actor: string, input: CreateInternalStoreInput): Promise<InternalStoreDto> {
    if (!input.qrIdentifier || !input.qrIdentifier.trim()) {
      throw new BusinessRuleError(
        "A valid non-empty qrIdentifier is required for every Store",
      );
    }
    const qrIdentifier = input.qrIdentifier.trim();

    return prisma.$transaction(async (tx) => {
      const [existingCode, existingQr] = await Promise.all([
        storeRepository.findByCode(input.code, tx),
        storeRepository.findByQrIdentifier(qrIdentifier, tx),
      ]);
      if (existingCode) {
        throw new ConflictError(`Store code "${input.code}" is already in use`);
      }
      if (existingQr) {
        throw new ConflictError("Store QR identifier is already assigned to another Store");
      }

      const created = await storeRepository.create(
        {
          code: input.code,
          name: input.name,
          branchArea: input.branchArea,
          qrIdentifier,
          status: input.status,
        },
        tx,
      );
      await internalAuditRepository.record(
        {
          actor,
          action: "STORE_CREATED",
          targetType: "STORE",
          targetId: created.id,
          metadata: {
            code: created.code,
            status: created.status,
            qrIdentifier: created.qrIdentifier,
          },
        },
        tx,
      );

      return toStoreDto(created);
    });
  }

  async updateStore(
    actor: string,
    storeId: string,
    input: UpdateInternalStoreInput,
  ): Promise<InternalStoreDto> {
    return prisma.$transaction(async (tx) => {
      const existing = await storeRepository.findById(storeId, tx);
      if (!existing) {
        throw new NotFoundError("Store not found");
      }

      const nextStatus = input.status ?? existing.status;
      const nextQrIdentifier =
        input.qrIdentifier !== undefined ? input.qrIdentifier : existing.qrIdentifier;
      if (
        (nextStatus === StoreStatus.ACTIVE || nextStatus === StoreStatus.TEMPORARILY_CLOSED) &&
        !nextQrIdentifier
      ) {
        throw new BusinessRuleError(
          "A valid qrIdentifier is required before a Store can become active or customer-discoverable",
        );
      }

      if (input.qrIdentifier && input.qrIdentifier !== existing.qrIdentifier) {
        const qrOwner = await storeRepository.findByQrIdentifier(input.qrIdentifier, tx);
        if (qrOwner && qrOwner.id !== storeId) {
          throw new ConflictError("Store QR identifier is already assigned to another Store");
        }
      }

      if (input.qrIdentifier === null) {
        throw new BusinessRuleError(
          "qrIdentifier cannot be cleared; every Store must retain a single non-empty QR identifier",
        );
      }

      const updated = await storeRepository.update(
        storeId,
        {
          name: input.name,
          branchArea: input.branchArea,
          qrIdentifier: input.qrIdentifier ?? undefined,
          status: input.status,
        },
        tx,
      );
      await internalAuditRepository.record(
        {
          actor,
          action: "STORE_UPDATED",
          targetType: "STORE",
          targetId: updated.id,
          metadata: {
            previousStatus: existing.status,
            newStatus: updated.status,
            changedFields: Object.keys(input),
          },
        },
        tx,
      );

      return toStoreDto(updated);
    });
  }

  async upsertProductOffering(
    actor: string,
    storeId: string,
    productId: string,
    input: UpsertStoreProductOfferingInput,
  ) {
    return prisma.$transaction(async (tx) => {
      const [store, product] = await Promise.all([
        storeRepository.findById(storeId, tx),
        tx.product.findUnique({ where: { id: productId } }),
      ]);
      if (!store) throw new NotFoundError("Store not found");
      if (!product) throw new NotFoundError("Product not found");

      if (product.mrp !== null && input.basePrice > Number(product.mrp)) {
        throw new BusinessRuleError("Offering basePrice cannot exceed product MRP");
      }

      const offering = await storeRepository.upsertProductOffering(
        {
          storeId,
          productId,
          basePrice: input.basePrice.toFixed(2),
          isAvailable: input.isAvailable,
          isActive: input.isActive,
        },
        tx,
      );

      await internalAuditRepository.record(
        {
          actor,
          action: "STORE_PRODUCT_OFFERING_UPSERTED",
          targetType: "STORE_PRODUCT_OFFERING",
          targetId: offering.id,
          metadata: {
            storeId,
            productId,
            basePrice: Number(offering.basePrice),
            isAvailable: offering.isAvailable,
            isActive: offering.isActive,
          },
        },
        tx,
      );

      return {
        id: offering.id,
        storeId: offering.storeId,
        productId: offering.productId,
        basePrice: Number(offering.basePrice),
        isAvailable: offering.isAvailable,
        isActive: offering.isActive,
        updatedAt: offering.updatedAt.toISOString(),
      };
    });
  }

  async upsertServiceOffering(
    actor: string,
    storeId: string,
    serviceId: string,
    input: UpsertStoreServiceOfferingInput,
  ) {
    return prisma.$transaction(async (tx) => {
      const [store, service] = await Promise.all([
        storeRepository.findById(storeId, tx),
        tx.service.findUnique({ where: { id: serviceId } }),
      ]);
      if (!store) throw new NotFoundError("Store not found");
      if (!service) throw new NotFoundError("Service not found");

      const offering = await storeRepository.upsertServiceOffering(
        {
          storeId,
          serviceId,
          storePrice: input.storePrice.toFixed(2),
          isAvailable: input.isAvailable,
          isActive: input.isActive,
        },
        tx,
      );

      await internalAuditRepository.record(
        {
          actor,
          action: "STORE_SERVICE_OFFERING_UPSERTED",
          targetType: "STORE_SERVICE_OFFERING",
          targetId: offering.id,
          metadata: {
            storeId,
            serviceId,
            storePrice: Number(offering.storePrice),
            isAvailable: offering.isAvailable,
            isActive: offering.isActive,
          },
        },
        tx,
      );

      return {
        id: offering.id,
        storeId: offering.storeId,
        serviceId: offering.serviceId,
        storePrice: Number(offering.storePrice),
        isAvailable: offering.isAvailable,
        isActive: offering.isActive,
        updatedAt: offering.updatedAt.toISOString(),
      };
    });
  }

  /**
   * Initiates an alternative-source change on a Purchase (including recurring
   * delivery) or Booking.
   * - Same/lower price: atomically supersedes any PENDING approval, updates
   *   snapshots (D4 Option A), records StoreSourceChange, and notifies customer.
   * - Higher price: atomically supersedes any earlier PENDING approval, creates
   *   new StorePriceApproval(PENDING) without mutating accepted Store/price, and
   *   notifies customer.
   */
  async initiateSourceChange(actor: string, input: InternalSourceChangeInput) {
    return prisma.$transaction(async (tx) => {
      if (input.purchaseId) {
        await tx.$queryRaw`SELECT id FROM "purchases" WHERE id = ${input.purchaseId}::uuid FOR UPDATE`;
        const purchase = await tx.purchase.findUnique({
          where: { id: input.purchaseId },
          include: { product: true },
        });
        if (!purchase) throw new NotFoundError("Purchase not found");

        if (
          purchase.status === PurchaseStatus.OUT_FOR_DELIVERY ||
          purchase.status === PurchaseStatus.DELIVERED ||
          purchase.status === PurchaseStatus.CANCELLED ||
          purchase.status === PurchaseStatus.DECLINED
        ) {
          throw new BusinessRuleError(
            `Cannot change source for purchase in status ${purchase.status}`,
          );
        }

        const offering = await storeRepository.findProductOfferingById(input.newOfferingId, tx);
        if (!offering || offering.productId !== purchase.productId) {
          throw new BusinessRuleError("Selected offering does not belong to this purchase product");
        }

        const activeStoreIds = await storeMembershipRepository.findActiveStoreIdsForCustomer(
          purchase.customerId,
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

        const evaluated = evaluateProductOffering({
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
          productMrp: purchase.product.mrp !== null ? purchase.product.mrp.toString() : null,
          connectedStoreIds: effectiveConnectedIds,
          productActive: purchase.product.isActive,
          productAvailable: purchase.product.isAvailable,
        });
        if (!evaluated) {
          throw new BusinessRuleError("Alternative Store offering is not eligible or available");
        }

        const acceptedPaise = toPaise(purchase.unitPriceSnapshot.toString());
        await storePriceApprovalRepository.supersedePendingForPurchase(purchase.id, tx);

        if (evaluated.customerPricePaise <= acceptedPaise) {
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

          const change = await tx.storeSourceChange.create({
            data: {
              purchaseId: purchase.id,
              changeType: StoreSourceChangeType.SAME_OR_LOWER_AUTO,
              previousStoreId: purchase.storeId,
              previousStoreNameSnapshot: purchase.storeNameSnapshot,
              newStoreId: evaluated.storeId,
              newStoreNameSnapshot: evaluated.storeName,
              previousStoreProductOfferingId: purchase.storeProductOfferingId,
              newStoreProductOfferingId: evaluated.offeringId,
              previousPrice: purchase.unitPriceSnapshot,
              newPrice: unitPriceFormatted,
              reason: input.reason,
            },
          });

          await tx.notification.create({
            data: {
              customerId: purchase.customerId,
              title: "Order Source Updated",
              message: `${purchase.productNameSnapshot} is now sourced from ${evaluated.storeName} at ₹${unitPriceFormatted}.`,
              type: NotificationType.STORE_SOURCE_CHANGED,
              relatedRecordType: NotificationRelatedType.PURCHASE,
              relatedRecordId: purchase.id,
            },
          });

          await internalAuditRepository.record(
            {
              actor,
              action: "PURCHASE_SOURCE_CHANGED_AUTO",
              targetType: "PURCHASE",
              targetId: purchase.id,
              metadata: {
                changeId: change.id,
                newStoreId: evaluated.storeId,
                newPrice: unitPriceFormatted,
              },
            },
            tx,
          );

          return { outcome: "APPLIED_AUTOMATICALLY" as const, sourceChangeId: change.id };
        }

        // Higher price -> require customer approval
        const diffPaise = evaluated.customerPricePaise - acceptedPaise;
        const scope = purchase.recurringOrderId
          ? StorePriceApprovalScope.RECURRING_DELIVERY
          : StorePriceApprovalScope.PURCHASE;

        const approval = await tx.storePriceApproval.create({
          data: {
            customerId: purchase.customerId,
            scope,
            purchaseId: purchase.id,
            originalStoreId: purchase.storeId,
            originalStoreNameSnapshot: purchase.storeNameSnapshot,
            proposedStoreId: evaluated.storeId,
            proposedStoreNameSnapshot: evaluated.storeName,
            proposedStoreProductOfferingId: evaluated.offeringId,
            originalPrice: purchase.unitPriceSnapshot,
            proposedPrice: evaluated.customerPriceFormatted,
            priceDifference: formatPaise(diffPaise),
            quantity: purchase.quantity,
            reason: input.reason,
          },
        });

        await tx.notification.create({
          data: {
            customerId: purchase.customerId,
            title: "Price Approval Required",
            message: `${purchase.productNameSnapshot} is available from ${evaluated.storeName} at ₹${evaluated.customerPriceFormatted} (+₹${formatPaise(diffPaise)}). Tap to review.`,
            type: NotificationType.STORE_PRICE_APPROVAL_REQUIRED,
            relatedRecordType: NotificationRelatedType.PRICE_APPROVAL,
            relatedRecordId: approval.id,
          },
        });

        await internalAuditRepository.record(
          {
            actor,
            action: "PURCHASE_PRICE_APPROVAL_PROPOSED",
            targetType: "STORE_PRICE_APPROVAL",
            targetId: approval.id,
            metadata: {
              purchaseId: purchase.id,
              scope,
              proposedStoreId: evaluated.storeId,
              proposedPrice: evaluated.customerPriceFormatted,
            },
          },
          tx,
        );

        return { outcome: "APPROVAL_REQUIRED" as const, approvalId: approval.id };
      }

      // Booking target
      await tx.$queryRaw`SELECT id FROM "bookings" WHERE id = ${input.bookingId!}::uuid FOR UPDATE`;
      const booking = await tx.booking.findUnique({
        where: { id: input.bookingId! },
        include: { service: true },
      });
      if (!booking) throw new NotFoundError("Booking not found");

      if (
        booking.status === BookingStatus.IN_PROGRESS ||
        booking.status === BookingStatus.COMPLETED ||
        booking.status === BookingStatus.CANCELLED ||
        booking.status === BookingStatus.DECLINED
      ) {
        throw new BusinessRuleError(`Cannot change source for booking in status ${booking.status}`);
      }

      const offering = await storeRepository.findServiceOfferingById(input.newOfferingId, tx);
      if (!offering || offering.serviceId !== booking.serviceId) {
        throw new BusinessRuleError("Selected offering does not belong to this booking service");
      }

      const evaluated = evaluateServiceOffering({
        candidate: {
          offeringId: offering.id,
          storeId: offering.storeId,
          storeCode: offering.store.code,
          storeName: offering.store.name,
          branchArea: offering.store.branchArea,
          storeStatus: offering.store.status,
          storePrice: offering.storePrice.toString(),
          isAvailable: offering.isAvailable,
          isActive: offering.isActive,
        },
        serviceActive: booking.service.isActive,
      });
      if (!evaluated) {
        throw new BusinessRuleError("Alternative Store service offering is not eligible or available");
      }

      const acceptedPaise = toPaise(booking.serviceChargeSnapshot.toString());
      await storePriceApprovalRepository.supersedePendingForBooking(booking.id, tx);

      if (evaluated.storePricePaise <= acceptedPaise) {
        await tx.booking.update({
          where: { id: booking.id },
          data: {
            storeId: evaluated.storeId,
            storeServiceOfferingId: evaluated.offeringId,
            storeNameSnapshot: evaluated.storeName,
            storeBranchSnapshot: evaluated.branchArea,
            serviceChargeSnapshot: evaluated.storePriceFormatted,
          },
        });

        const change = await tx.storeSourceChange.create({
          data: {
            bookingId: booking.id,
            changeType: StoreSourceChangeType.SAME_OR_LOWER_AUTO,
            previousStoreId: booking.storeId,
            previousStoreNameSnapshot: booking.storeNameSnapshot,
            newStoreId: evaluated.storeId,
            newStoreNameSnapshot: evaluated.storeName,
            previousStoreServiceOfferingId: booking.storeServiceOfferingId,
            newStoreServiceOfferingId: evaluated.offeringId,
            previousPrice: booking.serviceChargeSnapshot,
            newPrice: evaluated.storePriceFormatted,
            reason: input.reason,
          },
        });

        await tx.notification.create({
          data: {
            customerId: booking.customerId,
            title: "Booking Source Updated",
            message: `${booking.serviceNameSnapshot} is now assigned to ${evaluated.storeName} at ₹${evaluated.storePriceFormatted}.`,
            type: NotificationType.STORE_SOURCE_CHANGED,
            relatedRecordType: NotificationRelatedType.BOOKING,
            relatedRecordId: booking.id,
          },
        });

        await internalAuditRepository.record(
          {
            actor,
            action: "BOOKING_SOURCE_CHANGED_AUTO",
            targetType: "BOOKING",
            targetId: booking.id,
            metadata: {
              changeId: change.id,
              newStoreId: evaluated.storeId,
              newPrice: evaluated.storePriceFormatted,
            },
          },
          tx,
        );

        return { outcome: "APPLIED_AUTOMATICALLY" as const, sourceChangeId: change.id };
      }

      const diffPaise = evaluated.storePricePaise - acceptedPaise;
      const approval = await tx.storePriceApproval.create({
        data: {
          customerId: booking.customerId,
          scope: StorePriceApprovalScope.BOOKING,
          bookingId: booking.id,
          originalStoreId: booking.storeId,
          originalStoreNameSnapshot: booking.storeNameSnapshot,
          proposedStoreId: evaluated.storeId,
          proposedStoreNameSnapshot: evaluated.storeName,
          proposedStoreServiceOfferingId: evaluated.offeringId,
          originalPrice: booking.serviceChargeSnapshot,
          proposedPrice: evaluated.storePriceFormatted,
          priceDifference: formatPaise(diffPaise),
          reason: input.reason,
        },
      });

      await tx.notification.create({
        data: {
          customerId: booking.customerId,
          title: "Service Price Approval Required",
          message: `${booking.serviceNameSnapshot} is available from ${evaluated.storeName} at ₹${evaluated.storePriceFormatted} (+₹${formatPaise(diffPaise)}). Tap to review.`,
          type: NotificationType.STORE_PRICE_APPROVAL_REQUIRED,
          relatedRecordType: NotificationRelatedType.PRICE_APPROVAL,
          relatedRecordId: approval.id,
        },
      });

      await internalAuditRepository.record(
        {
          actor,
          action: "BOOKING_PRICE_APPROVAL_PROPOSED",
          targetType: "STORE_PRICE_APPROVAL",
          targetId: approval.id,
          metadata: {
            bookingId: booking.id,
            proposedStoreId: evaluated.storeId,
            proposedPrice: evaluated.storePriceFormatted,
          },
        },
        tx,
      );

      return { outcome: "APPROVAL_REQUIRED" as const, approvalId: approval.id };
    });
  }

  /**
   * Enforces Fulfilment Safety before transitioning Purchase -> OUT_FOR_DELIVERY
   * or Booking -> IN_PROGRESS.
   */
  async updateOrderStatus(
    actor: string,
    orderType: "purchase" | "booking",
    id: string,
    status: PurchaseStatus | BookingStatus,
  ) {
    return prisma.$transaction(async (tx) => {
      if (orderType === "purchase") {
        const purchase = await tx.purchase.findUnique({
          where: { id },
          include: { product: true },
        });
        if (!purchase) throw new NotFoundError("Purchase not found");

        if (status === PurchaseStatus.OUT_FOR_DELIVERY) {
          const pendingApproval = await tx.storePriceApproval.findFirst({
            where: { purchaseId: purchase.id, status: StorePriceApprovalStatus.PENDING },
          });
          if (pendingApproval) {
            throw new ConflictError(
              "Cannot dispatch purchase while a customer price approval is pending",
            );
          }

          const latestApproval = await tx.storePriceApproval.findFirst({
            where: { purchaseId: purchase.id },
            orderBy: { createdAt: "desc" },
          });
          if (latestApproval?.status === StorePriceApprovalStatus.REJECTED) {
            const laterChange = await tx.storeSourceChange.findFirst({
              where: {
                purchaseId: purchase.id,
                createdAt: { gt: latestApproval.decidedAt ?? latestApproval.createdAt },
              },
            });
            if (!laterChange) {
              throw new ConflictError(
                "Cannot dispatch purchase after a rejected price proposal without resolving an eligible source",
              );
            }
          }

          if (purchase.storeProductOfferingId) {
            const offering = await storeRepository.findProductOfferingById(
              purchase.storeProductOfferingId,
              tx,
            );
            const activeStoreIds = await storeMembershipRepository.findActiveStoreIdsForCustomer(
              purchase.customerId,
              tx,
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
                  connectedStoreIds: activeStoreIds,
                  productActive: purchase.product.isActive,
                  productAvailable: purchase.product.isAvailable,
                })
              : null;
            if (!evaluated) {
              throw new BusinessRuleError(
                "Cannot dispatch purchase: assigned Store offering is no longer eligible",
              );
            }
          }
        }

        const updated = await tx.purchase.update({
          where: { id },
          data: { status: status as PurchaseStatus },
        });
        await internalAuditRepository.record(
          {
            actor,
            action: "PURCHASE_STATUS_UPDATED",
            targetType: "PURCHASE",
            targetId: id,
            metadata: { previousStatus: purchase.status, newStatus: status },
          },
          tx,
        );
        return { id: updated.id, status: updated.status };
      }

      const booking = await tx.booking.findUnique({
        where: { id },
        include: { service: true },
      });
      if (!booking) throw new NotFoundError("Booking not found");

      if (status === BookingStatus.IN_PROGRESS) {
        const pendingApproval = await tx.storePriceApproval.findFirst({
          where: { bookingId: booking.id, status: StorePriceApprovalStatus.PENDING },
        });
        if (pendingApproval) {
          throw new ConflictError(
            "Cannot start booking while a customer price approval is pending",
          );
        }

        const latestApproval = await tx.storePriceApproval.findFirst({
          where: { bookingId: booking.id },
          orderBy: { createdAt: "desc" },
        });
        if (latestApproval?.status === StorePriceApprovalStatus.REJECTED) {
          const laterChange = await tx.storeSourceChange.findFirst({
            where: {
              bookingId: booking.id,
              createdAt: { gt: latestApproval.decidedAt ?? latestApproval.createdAt },
            },
          });
          if (!laterChange) {
            throw new ConflictError(
              "Cannot start booking after a rejected price proposal without resolving an eligible source",
            );
          }
        }

        if (booking.storeServiceOfferingId) {
          const offering = await storeRepository.findServiceOfferingById(
            booking.storeServiceOfferingId,
            tx,
          );
          const evaluated = offering
            ? evaluateServiceOffering({
                candidate: {
                  offeringId: offering.id,
                  storeId: offering.storeId,
                  storeCode: offering.store.code,
                  storeName: offering.store.name,
                  branchArea: offering.store.branchArea,
                  storeStatus: offering.store.status,
                  storePrice: offering.storePrice.toString(),
                  isAvailable: offering.isAvailable,
                  isActive: offering.isActive,
                },
                serviceActive: booking.service.isActive,
              })
            : null;
          if (!evaluated) {
            throw new BusinessRuleError(
              "Cannot start booking: assigned Store service offering is no longer eligible",
            );
          }
        }
      }

      const updated = await tx.booking.update({
        where: { id },
        data: { status: status as BookingStatus },
      });
      await internalAuditRepository.record(
        {
          actor,
          action: "BOOKING_STATUS_UPDATED",
          targetType: "BOOKING",
          targetId: id,
          metadata: { previousStatus: booking.status, newStatus: status },
        },
        tx,
      );
      return { id: updated.id, status: updated.status };
    });
  }

  /**
   * Reviews a RecurringOrderCancellationRequest and resolves any linked
   * StoreMembershipRemovalRequest ONLY once all cancellation requests in that
   * removal attempt have reached terminal states.
   */
  async reviewRecurringCancellationRequest(
    actor: string,
    cancellationRequestId: string,
    decision: CancellationRequestStatus,
  ) {
    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM "recurring_order_cancellation_requests"
        WHERE id = ${cancellationRequestId}::uuid
        FOR UPDATE
      `;
      const req = await tx.recurringOrderCancellationRequest.findUnique({
        where: { id: cancellationRequestId },
        include: { recurringOrder: true },
      });
      if (!req) throw new NotFoundError("Cancellation request not found");
      if (req.status !== CancellationRequestStatus.PENDING) {
        throw new ConflictError("Cancellation request has already been reviewed");
      }

      const now = new Date();
      await tx.recurringOrderCancellationRequest.update({
        where: { id: req.id },
        data: { status: decision, reviewedAt: now },
      });

      if (decision === CancellationRequestStatus.APPROVED) {
        await tx.recurringOrder.update({
          where: { id: req.recurringOrderId },
          data: { status: RecurringOrderStatus.CANCELLED },
        });
      }

      const removalRequest =
        await storeMembershipRepository.findRemovalRequestByCancellationRequestId(req.id, tx);

      let removalOutcome: StoreRemovalRequestStatus | null = null;
      if (removalRequest && removalRequest.status === StoreRemovalRequestStatus.PENDING) {
        await storeMembershipRepository.lockCustomerStoreScope(
          removalRequest.membership.customerId,
          removalRequest.membership.storeId,
          tx,
        );

        const cancellationChoices = removalRequest.scheduleChoices.filter(
          (c) => c.action === StoreLeaveScheduleAction.REQUEST_CANCELLATION,
        );

        const hasStillPending = cancellationChoices.some(
          (c) => c.cancellationRequest?.status === CancellationRequestStatus.PENDING,
        );

        if (!hasStillPending) {
          const hasDeclined = cancellationChoices.some(
            (c) => c.cancellationRequest?.status === CancellationRequestStatus.DECLINED,
          );

          if (hasDeclined) {
            removalOutcome = StoreRemovalRequestStatus.DECLINED_BLOCKED;
            await tx.storeMembershipRemovalRequest.update({
              where: { id: removalRequest.id },
              data: { status: StoreRemovalRequestStatus.DECLINED_BLOCKED, resolvedAt: now },
            });
            await tx.customerStoreMembership.update({
              where: { id: removalRequest.membershipId },
              data: { status: StoreMembershipStatus.ACTIVE },
            });
            await tx.notification.create({
              data: {
                customerId: removalRequest.membership.customerId,
                title: "Store Removal Unsuccessful",
                message: `One or more cancellation requests for ${removalRequest.membership.store.name} were declined, so your Store membership remains active.`,
                type: NotificationType.STORE_MEMBERSHIP_REMOVAL_BLOCKED,
                relatedRecordType: NotificationRelatedType.GENERAL,
              },
            });
          } else {
            removalOutcome = StoreRemovalRequestStatus.COMPLETED;
            await tx.storeMembershipRemovalRequest.update({
              where: { id: removalRequest.id },
              data: { status: StoreRemovalRequestStatus.COMPLETED, resolvedAt: now },
            });
            await tx.customerStoreMembership.update({
              where: { id: removalRequest.membershipId },
              data: { status: StoreMembershipStatus.REMOVED, removedAt: now },
            });
            await tx.notification.create({
              data: {
                customerId: removalRequest.membership.customerId,
                title: "Store Removed",
                message: `Your membership with ${removalRequest.membership.store.name} has been removed after cancellation approvals.`,
                type: NotificationType.STORE_MEMBERSHIP_REMOVAL_COMPLETED,
                relatedRecordType: NotificationRelatedType.GENERAL,
              },
            });
          }
        } else {
          removalOutcome = StoreRemovalRequestStatus.PENDING;
        }
      }

      await internalAuditRepository.record(
        {
          actor,
          action: "RECURRING_CANCELLATION_REVIEWED",
          targetType: "RECURRING_ORDER_CANCELLATION_REQUEST",
          targetId: cancellationRequestId,
          metadata: { decision, removalOutcome },
        },
        tx,
      );

      return { cancellationRequestId, decision, removalOutcome };
    });
  }

  /**
   * Pre-fulfilment revalidation of an upcoming recurring Purchase delivery.
   */
  async revalidateRecurringDelivery(actor: string, purchaseId: string) {
    const purchase = await prisma.purchase.findUnique({
      where: { id: purchaseId },
      include: { product: true },
    });
    if (!purchase || !purchase.recurringOrderId) {
      throw new NotFoundError("Recurring delivery purchase not found");
    }

    const [activeStoreIds, excludedStoreIds, offerings] = await Promise.all([
      storeMembershipRepository.findActiveStoreIdsForCustomer(purchase.customerId),
      storeMembershipRepository.findExcludedStoreIdsForSchedule(purchase.recurringOrderId),
      storeRepository.listProductOfferingsForProduct(purchase.productId),
    ]);

    const effectiveConnectedIds = getEffectiveConnectedStoreIds(activeStoreIds, excludedStoreIds);
    const { bestOffer } = selectBestAndSortedProductOffers({
      candidates: offerings.map((o) => ({
        offeringId: o.id,
        storeId: o.storeId,
        storeCode: o.store.code,
        storeName: o.store.name,
        branchArea: o.store.branchArea,
        storeStatus: o.store.status,
        basePrice: o.basePrice.toString(),
        isAvailable: o.isAvailable,
        isActive: o.isActive,
      })),
      productMrp: purchase.product.mrp !== null ? purchase.product.mrp.toString() : null,
      connectedStoreIds: effectiveConnectedIds,
      productActive: purchase.product.isActive,
      productAvailable: purchase.product.isAvailable,
    });

    if (!bestOffer) {
      throw new BusinessRuleError("No eligible Store offering is currently available for delivery");
    }

    if (
      purchase.storeProductOfferingId === bestOffer.offeringId &&
      toPaise(purchase.unitPriceSnapshot.toString()) === bestOffer.customerPricePaise
    ) {
      return { outcome: "UNCHANGED" as const, purchaseId };
    }

    return this.initiateSourceChange(actor, {
      purchaseId,
      newOfferingId: bestOffer.offeringId,
      reason: "Scheduled recurring delivery availability and price revalidation",
    });
  }
}

export const internalStoreOpsService = new InternalStoreOpsService();
