import { APP_CONSTANTS } from "@/config/constants";
import {
  DELIVERY_SLOT_DISPLAY_MAP,
  DISPLAY_TO_DELIVERY_SLOT,
  validatePurchaseDeliverySchedule,
} from "@/domain/delivery-rules";
import { calculateExactInrTotal, validateProductQuantity } from "@/domain/quantity-and-pricing";
import {
  evaluateProductOffering,
  getEffectiveConnectedStoreIds,
  selectBestAndSortedProductOffers,
} from "@/domain/store-pricing";
import {
  expandRecurrenceOccurrences,
  parseRecurrenceDateRangeIst,
  validateRecurrenceArrays,
} from "@/domain/recurrence-rules";
import { buildAddressSnapshot } from "@/domain/snapshots";
import { isRecurringOrderCancellable } from "@/domain/statuses";
import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/errors/app-error";
import {
  type CancellationRequestStatus,
  type DayOfWeek,
  type DeliverySlot,
  NotificationType,
  Prisma,
  type PurchaseStatus,
  type RecurrenceFrequency,
  type RecurringOrderCancellationRequest,
  RecurringOrderStatus,
  StoreMembershipStatus,
} from "@/generated/prisma/client";
import type { PublicImageDto } from "@/integrations/images/image-processor.interface";
import { getImageProcessor } from "@/integrations/images/imgproxy.adapter";
import { logger } from "@/logging/logger";
import { addressRepository } from "@/repositories/address.repository";
import { catalogueRepository } from "@/repositories/catalogue.repository";
import { customerRepository } from "@/repositories/customer.repository";
import { type PrismaTransactionClient, prisma } from "@/repositories/prisma";
import { purchaseRepository } from "@/repositories/purchase.repository";
import { recurringOrderRepository } from "@/repositories/recurring-order.repository";
import { storeMembershipRepository } from "@/repositories/store-membership.repository";
import { storeRepository } from "@/repositories/store.repository";
import { notificationService } from "@/services/notification.service";
import { buildPaginationMeta } from "@/utils/pagination";
import { generateUniqueReference } from "@/utils/reference-generator";
import { todayIsoDateInIst } from "@/utils/timezone";
import type { CreateCancellationRequestInput } from "@/validations/booking.schema";
import type {
  CreateRecurringOrderInput,
  ListRecurringDeliveriesQuery,
  ListRecurringOrdersQuery,
} from "@/validations/recurring-order.schema";

export interface RecurringDeliverySummaryDto {
  id: string;
  reference: string;
  deliveryDate: string;
  deliverySlot: string | null;
  unitPrice: number;
  totalAmount: number;
  storeId: string | null;
  storeName: string | null;
  storeBranch: string | null;
  status: PurchaseStatus;
}

export interface RecurringOrderCancellationRequestDto {
  id: string;
  recurringOrderId: string;
  reason: string | null;
  status: CancellationRequestStatus;
  createdAt: string;
  reviewedAt: string | null;
}

export interface RecurringOrderDto {
  id: string;
  reference: string;
  productId: string;
  productName: string;
  unit: string;
  quantity: number;
  frequency: RecurrenceFrequency;
  startDate: string;
  endDate: string;
  deliveryDays: DayOfWeek[];
  deliveryDates: number[];
  deliverySlot: string | null;
  isPerishable: boolean;
  preferredStoreId: string | null;
  preferredStoreName: string | null;
  productImage: PublicImageDto | null;
  addressSnapshot: unknown;
  latitude: number;
  longitude: number;
  status: RecurringOrderStatus;
  deliveries: RecurringDeliverySummaryDto[];
  cancellationRequest: RecurringOrderCancellationRequestDto | null;
  createdAt: string;
  updatedAt: string;
}

function toCancellationDto(
  req: RecurringOrderCancellationRequest,
): RecurringOrderCancellationRequestDto {
  return {
    id: req.id,
    recurringOrderId: req.recurringOrderId,
    reason: req.reason,
    status: req.status,
    createdAt: req.createdAt.toISOString(),
    reviewedAt: req.reviewedAt ? req.reviewedAt.toISOString() : null,
  };
}

function toRecurringOrderDto(
  order: NonNullable<Awaited<ReturnType<typeof recurringOrderRepository.findByIdAndCustomer>>>,
): RecurringOrderDto {
  const imageProcessor = getImageProcessor();
  const firstImage = order.product.images[0]?.fileAsset ?? null;
  const latestCancellation = order.cancellationRequests[0] ?? null;

  return {
    id: order.id,
    reference: order.reference,
    productId: order.productId,
    productName: order.product.name,
    unit: order.unitSnapshot,
    quantity: Number(order.quantity),
    frequency: order.frequency,
    startDate: order.startDate.toISOString().slice(0, 10),
    endDate: order.endDate.toISOString().slice(0, 10),
    deliveryDays: order.deliveryDays,
    deliveryDates: order.deliveryDates,
    deliverySlot: order.deliverySlot ? DELIVERY_SLOT_DISPLAY_MAP[order.deliverySlot] : null,
    isPerishable: order.product.isPerishable,
    preferredStoreId: order.preferredStoreId,
    preferredStoreName: order.preferredStoreNameSnapshot,
    productImage: imageProcessor.toPublicImageDto(firstImage),
    addressSnapshot: order.addressSnapshot,
    latitude: Number(order.latitude),
    longitude: Number(order.longitude),
    status: order.status,
    deliveries: order.deliveries.map((d) => ({
      id: d.id,
      reference: d.reference,
      deliveryDate: d.deliveryDate.toISOString().slice(0, 10),
      deliverySlot: d.deliverySlot ? DELIVERY_SLOT_DISPLAY_MAP[d.deliverySlot] : null,
      unitPrice: Number(d.unitPriceSnapshot),
      totalAmount: Number(d.totalPriceSnapshot),
      storeId: d.storeId,
      storeName: d.storeNameSnapshot,
      storeBranch: d.storeBranchSnapshot,
      status: d.status,
    })),
    cancellationRequest: latestCancellation ? toCancellationDto(latestCancellation) : null,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
  };
}

async function generateEligibleDeliveriesInTx(params: {
  order: NonNullable<Awaited<ReturnType<typeof recurringOrderRepository.findById>>>;
  occurrences: string[];
  now: Date;
  tx: PrismaTransactionClient;
}): Promise<{ generatedCount: number; skippedCount: number }> {
  const { order, occurrences, now, tx } = params;
  const product = order.product;

  if (!product.isActive || !product.isAvailable) {
    logger.warn(
      { recurringOrderId: order.id, productId: product.id },
      "Skipping recurring delivery generation: product is inactive or out of stock",
    );
    return { generatedCount: 0, skippedCount: occurrences.length };
  }

  let validatedQty;
  try {
    validatedQty = validateProductQuantity({
      quantity: Number(order.quantity),
      quantityModel: product.quantityModel,
      minimumQuantity: Number(product.minimumQuantity),
      maximumQuantity: product.maximumQuantity !== null ? Number(product.maximumQuantity) : null,
      quantityIncrement: Number(product.quantityIncrement),
    });
  } catch (error) {
    logger.warn(
      {
        recurringOrderId: order.id,
        productId: product.id,
        err: error instanceof Error ? error.message : String(error),
      },
      "Skipping recurring delivery generation: configured quantity no longer satisfies product rules",
    );
    return { generatedCount: 0, skippedCount: occurrences.length };
  }

  const [activeStoreIds, excludedStoreIds] = await Promise.all([
    storeMembershipRepository.findActiveStoreIdsForCustomer(order.customerId, tx),
    storeMembershipRepository.findExcludedStoreIdsForSchedule(order.id, tx),
  ]);
  const effectiveConnectedStoreIds = getEffectiveConnectedStoreIds(
    activeStoreIds,
    excludedStoreIds,
  );

  let resolvedStoreId: string | null = null;
  let resolvedOfferingId: string | null = null;
  let resolvedStoreName: string | null = null;
  let resolvedStoreBranch: string | null = null;
  let resolvedUnitPrice = product.price.toString();

  if (order.preferredStoreProductOfferingId) {
    const preferredOffering = await storeRepository.findProductOfferingById(
      order.preferredStoreProductOfferingId,
      tx,
    );
    if (preferredOffering && preferredOffering.productId === product.id) {
      const evaluated = evaluateProductOffering({
        candidate: {
          offeringId: preferredOffering.id,
          storeId: preferredOffering.storeId,
          storeCode: preferredOffering.store.code,
          storeName: preferredOffering.store.name,
          branchArea: preferredOffering.store.branchArea,
          storeStatus: preferredOffering.store.status,
          basePrice: preferredOffering.basePrice.toString(),
          isAvailable: preferredOffering.isAvailable,
          isActive: preferredOffering.isActive,
        },
        productMrp: product.mrp !== null ? product.mrp.toString() : null,
        connectedStoreIds: effectiveConnectedStoreIds,
        productActive: product.isActive,
        productAvailable: product.isAvailable,
      });
      if (evaluated) {
        resolvedStoreId = evaluated.storeId;
        resolvedOfferingId = evaluated.offeringId;
        resolvedStoreName = evaluated.storeName;
        resolvedStoreBranch = evaluated.branchArea;
        resolvedUnitPrice = evaluated.customerPriceFormatted;
      }
    }
  }

  if (!resolvedOfferingId) {
    const offerings = await storeRepository.listProductOfferingsForProduct(product.id, tx);
    if (offerings.length > 0) {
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
        productMrp: product.mrp !== null ? product.mrp.toString() : null,
        connectedStoreIds: effectiveConnectedStoreIds,
        productActive: product.isActive,
        productAvailable: product.isAvailable,
      });
      if (bestOffer) {
        resolvedStoreId = bestOffer.storeId;
        resolvedOfferingId = bestOffer.offeringId;
        resolvedStoreName = bestOffer.storeName;
        resolvedStoreBranch = bestOffer.branchArea;
        resolvedUnitPrice = bestOffer.customerPriceFormatted;
      }
    }
  }

  const { unitPriceFormatted, totalPriceFormatted } = calculateExactInrTotal({
    quantityMilli: validatedQty.quantityMilli,
    unitPrice: resolvedUnitPrice,
  });

  const existingDates = await recurringOrderRepository.listExistingDeliveryDateIsos(order.id, tx);
  const slotDisplay = order.deliverySlot ? DELIVERY_SLOT_DISPLAY_MAP[order.deliverySlot] : undefined;

  let generatedCount = 0;
  let skippedCount = 0;

  for (const occurrenceIso of occurrences) {
    if (existingDates.has(occurrenceIso)) {
      continue;
    }

    let schedule;
    try {
      schedule = validatePurchaseDeliverySchedule({
        isPerishable: product.isPerishable,
        deliveryDateStr: occurrenceIso,
        deliverySlotStr: slotDisplay,
        now,
      });
    } catch (error) {
      skippedCount += 1;
      logger.info(
        {
          recurringOrderId: order.id,
          occurrenceIso,
          reason: error instanceof Error ? error.message : String(error),
        },
        "Skipped recurring occurrence that does not satisfy delivery rules",
      );
      continue;
    }

    const purchaseRef = await generateUniqueReference("ZA-PU", tx, now);
    await purchaseRepository.create(
      {
        reference: purchaseRef,
        customerId: order.customerId,
        productId: order.productId,
        addressId: order.addressId!,
        recurringOrderId: order.id,
        storeId: resolvedStoreId,
        storeProductOfferingId: resolvedOfferingId,
        storeNameSnapshot: resolvedStoreName,
        storeBranchSnapshot: resolvedStoreBranch,
        productNameSnapshot: product.name,
        unitSnapshot: order.unitSnapshot,
        quantity: validatedQty.quantityFormatted,
        unitPriceSnapshot: unitPriceFormatted,
        totalPriceSnapshot: totalPriceFormatted,
        addressSnapshot: order.addressSnapshot as Prisma.InputJsonValue,
        latitude: order.latitude,
        longitude: order.longitude,
        deliveryDate: schedule.deliveryDate,
        deliverySlot: schedule.deliverySlot,
      },
      tx,
    );
    existingDates.add(occurrenceIso);
    generatedCount += 1;
  }

  return { generatedCount, skippedCount };
}

export class RecurringOrderService {
  async getRecurringOptions(productId: string) {
    const product = await catalogueRepository.findActiveProductById(productId);
    if (!product) {
      throw new NotFoundError("Product not found");
    }

    return {
      productId: product.id,
      recurringEnabled: product.recurringEnabled,
      recurrenceOptions: product.recurrenceOptions,
      isPerishable: product.isPerishable,
      quantityModel: product.quantityModel,
      minimumQuantity: Number(product.minimumQuantity),
      maximumQuantity: product.maximumQuantity !== null ? Number(product.maximumQuantity) : null,
      quantityIncrement: Number(product.quantityIncrement),
      unit: product.unit,
      price: Number(product.price),
      currency: APP_CONSTANTS.CURRENCY,
    };
  }

  async createRecurringOrder(
    customerId: string,
    input: CreateRecurringOrderInput,
    now: Date = new Date(),
  ): Promise<RecurringOrderDto> {
    const customer = await customerRepository.findActiveById(customerId);
    if (!customer) {
      throw new NotFoundError("Customer account not found");
    }
    if (!customer.mobile || customer.mobile.trim() === "") {
      throw new BusinessRuleError("Mobile number is required before creating a recurring order");
    }

    const product = await catalogueRepository.findActiveProductById(input.productId);
    if (!product) {
      throw new NotFoundError("Product not found or inactive");
    }
    if (!product.isAvailable) {
      throw new BusinessRuleError("Out-of-stock products cannot be scheduled for recurring orders");
    }
    if (!product.recurringEnabled) {
      throw new BusinessRuleError("Recurring ordering is not enabled for this product");
    }
    if (!product.recurrenceOptions.includes(input.frequency)) {
      throw new BusinessRuleError(
        `Frequency ${input.frequency} is not supported for this product`,
      );
    }

    const validatedQty = validateProductQuantity({
      quantity: input.quantity,
      quantityModel: product.quantityModel,
      minimumQuantity: Number(product.minimumQuantity),
      maximumQuantity: product.maximumQuantity !== null ? Number(product.maximumQuantity) : null,
      quantityIncrement: Number(product.quantityIncrement),
    });

    const { startDate, endDate, startIso, endIso } = parseRecurrenceDateRangeIst(
      input.startDate,
      input.endDate,
      now,
    );

    validateRecurrenceArrays({
      frequency: input.frequency,
      deliveryDays: input.deliveryDays,
      deliveryDates: input.deliveryDates,
    });

    let deliverySlot: DeliverySlot | null = null;
    if (product.isPerishable) {
      if (!input.deliverySlot) {
        throw new BusinessRuleError("Delivery slot is required for perishable recurring products");
      }
      const mapped = DISPLAY_TO_DELIVERY_SLOT[input.deliverySlot];
      if (!mapped) {
        throw new ValidationError("Invalid deliverySlot; supported hourly slots are 06:00 to 20:00");
      }
      deliverySlot = mapped;
    } else if (input.deliverySlot !== undefined) {
      throw new BusinessRuleError("Hourly delivery slots apply only to perishable products");
    }

    const occurrences = expandRecurrenceOccurrences({
      frequency: input.frequency,
      startIso,
      endIso,
      deliveryDays: input.deliveryDays,
      deliveryDates: input.deliveryDates,
    });

    if (occurrences.length === 0) {
      throw new BusinessRuleError(
        "No valid delivery occurrences fall within the selected date range",
      );
    }

    const createdId = await prisma.$transaction(async (tx) => {
      const address = await addressRepository.findByIdAndCustomer(input.addressId, customerId, tx);
      if (!address) {
        throw new NotFoundError("Address not found");
      }

      let preferredStoreId: string | null = null;
      let preferredStoreOfferingId: string | null = null;
      let preferredStoreName: string | null = null;

      if (input.preferredStoreProductOfferingId) {
        const offering = await storeRepository.findProductOfferingById(
          input.preferredStoreProductOfferingId,
          tx,
        );
        if (!offering || offering.productId !== product.id) {
          throw new ConflictError("Selected preferred Store offering is invalid for this product");
        }
        await storeMembershipRepository.lockCustomerStoreScope(customerId, offering.storeId, tx);
        const membership = await storeMembershipRepository.findByCustomerAndStore(
          customerId,
          offering.storeId,
          tx,
        );
        if (membership?.status === StoreMembershipStatus.REMOVAL_PENDING) {
          throw new ConflictError(
            "Store removal is currently in progress for this Store. Please retry after removal completes or select another Store.",
          );
        }
        const activeIds = await storeMembershipRepository.findActiveStoreIdsForCustomer(
          customerId,
          tx,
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
          productMrp: product.mrp !== null ? product.mrp.toString() : null,
          connectedStoreIds: activeIds,
          productActive: product.isActive,
          productAvailable: product.isAvailable,
        });
        if (!evaluated) {
          throw new ConflictError("Selected preferred Store offering is no longer available");
        }
        preferredStoreId = evaluated.storeId;
        preferredStoreOfferingId = evaluated.offeringId;
        preferredStoreName = evaluated.storeName;
      }

      const reference = await generateUniqueReference("ZA-RO", tx, now);
      const addressSnapshot = buildAddressSnapshot(address);

      const createdOrder = await recurringOrderRepository.create(
        {
          reference,
          customerId,
          productId: product.id,
          addressId: address.id,
          preferredStoreId,
          preferredStoreProductOfferingId: preferredStoreOfferingId,
          preferredStoreNameSnapshot: preferredStoreName,
          unitSnapshot: product.unit,
          quantity: validatedQty.quantityFormatted,
          frequency: input.frequency,
          startDate,
          endDate,
          deliveryDays: input.deliveryDays,
          deliveryDates: input.deliveryDates,
          deliverySlot,
          addressSnapshot: addressSnapshot as unknown as Prisma.InputJsonValue,
          latitude: address.latitude,
          longitude: address.longitude,
        },
        tx,
      );

      await generateEligibleDeliveriesInTx({
        order: createdOrder,
        occurrences,
        now,
        tx,
      });

      await notificationService.notifyRecurringOrderEvent(
        {
          customerId,
          recurringOrderId: createdOrder.id,
          reference: createdOrder.reference,
          type: NotificationType.RECURRING_SCHEDULE_CREATED,
          deduplicate: true,
        },
        tx,
      );

      return createdOrder.id;
    });

    const reloaded = await recurringOrderRepository.findByIdAndCustomer(createdId, customerId);
    return toRecurringOrderDto(reloaded!);
  }

  /**
   * Idempotent, concurrency-safe delivery generator for an active recurring order.
   * Suitable for scheduled VPS cron execution or manual retry.
   */
  async generateDeliveriesForSchedule(
    recurringOrderId: string,
    now: Date = new Date(),
  ): Promise<{ generatedCount: number; skippedCount: number; completed: boolean }> {
    return prisma.$transaction(async (tx) => {
      await recurringOrderRepository.lockByIdForUpdate(recurringOrderId, tx);
      const order = await recurringOrderRepository.findById(recurringOrderId, tx);

      if (!order || order.status !== RecurringOrderStatus.ACTIVE) {
        return { generatedCount: 0, skippedCount: 0, completed: false };
      }

      const todayIst = todayIsoDateInIst(now);
      const startIso = order.startDate.toISOString().slice(0, 10);
      const endIso = order.endDate.toISOString().slice(0, 10);

      if (todayIst > endIso) {
        await recurringOrderRepository.updateStatus(order.id, RecurringOrderStatus.COMPLETED, tx);
        await notificationService.notifyRecurringOrderEvent(
          {
            customerId: order.customerId,
            recurringOrderId: order.id,
            reference: order.reference,
            type: NotificationType.RECURRING_DELIVERY_STATUS_CHANGED,
            title: "Recurring Schedule Completed",
            message: `Your recurring order schedule ${order.reference} has completed.`,
            deduplicate: true,
          },
          tx,
        );
        return { generatedCount: 0, skippedCount: 0, completed: true };
      }

      const effectiveStartIso = startIso > todayIst ? startIso : todayIst;
      const occurrences = expandRecurrenceOccurrences({
        frequency: order.frequency,
        startIso: effectiveStartIso,
        endIso,
        deliveryDays: order.deliveryDays,
        deliveryDates: order.deliveryDates,
      });

      const { generatedCount, skippedCount } = await generateEligibleDeliveriesInTx({
        order,
        occurrences,
        now,
        tx,
      });

      return { generatedCount, skippedCount, completed: false };
    });
  }

  async listRecurringOrders(customerId: string, query: ListRecurringOrdersQuery) {
    const skip = (query.page - 1) * query.limit;
    const { items, total } = await recurringOrderRepository.listByCustomer({
      customerId,
      status: query.status,
      skip,
      take: query.limit,
    });

    return {
      items: items.map(toRecurringOrderDto),
      pagination: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async getRecurringOrderById(
    customerId: string,
    recurringOrderId: string,
  ): Promise<RecurringOrderDto> {
    const order = await recurringOrderRepository.findByIdAndCustomer(recurringOrderId, customerId);
    if (!order) {
      throw new NotFoundError("Recurring order not found");
    }
    return toRecurringOrderDto(order);
  }

  async pauseRecurringOrder(
    customerId: string,
    recurringOrderId: string,
  ): Promise<RecurringOrderDto> {
    const updated = await prisma.$transaction(async (tx) => {
      await recurringOrderRepository.lockByIdForUpdate(recurringOrderId, tx);
      const order = await recurringOrderRepository.findByIdAndCustomer(
        recurringOrderId,
        customerId,
        tx,
      );
      if (!order) {
        throw new NotFoundError("Recurring order not found");
      }
      if (order.status !== RecurringOrderStatus.ACTIVE) {
        throw new ConflictError("Only active recurring orders can be paused");
      }
      const paused = await recurringOrderRepository.updateStatus(
        order.id,
        RecurringOrderStatus.PAUSED,
        tx,
      );
      await notificationService.notifyRecurringOrderEvent(
        {
          customerId,
          recurringOrderId: paused.id,
          reference: paused.reference,
          type: NotificationType.RECURRING_SCHEDULE_PAUSED,
        },
        tx,
      );
      return paused;
    });

    return toRecurringOrderDto(updated);
  }

  async resumeRecurringOrder(
    customerId: string,
    recurringOrderId: string,
    now: Date = new Date(),
  ): Promise<RecurringOrderDto> {
    await prisma.$transaction(async (tx) => {
      await recurringOrderRepository.lockByIdForUpdate(recurringOrderId, tx);
      const order = await recurringOrderRepository.findByIdAndCustomer(
        recurringOrderId,
        customerId,
        tx,
      );
      if (!order) {
        throw new NotFoundError("Recurring order not found");
      }
      if (order.status !== RecurringOrderStatus.PAUSED) {
        throw new ConflictError("Only paused recurring orders can be resumed");
      }

      const todayIst = todayIsoDateInIst(now);
      const endIso = order.endDate.toISOString().slice(0, 10);

      if (todayIst > endIso) {
        await recurringOrderRepository.updateStatus(order.id, RecurringOrderStatus.COMPLETED, tx);
        throw new ConflictError("Recurring schedule end date has already passed");
      }

      const resumed = await recurringOrderRepository.updateStatus(
        order.id,
        RecurringOrderStatus.ACTIVE,
        tx,
      );

      const startIso = order.startDate.toISOString().slice(0, 10);
      const effectiveStartIso = startIso > todayIst ? startIso : todayIst;
      const occurrences = expandRecurrenceOccurrences({
        frequency: order.frequency,
        startIso: effectiveStartIso,
        endIso,
        deliveryDays: order.deliveryDays,
        deliveryDates: order.deliveryDates,
      });

      await generateEligibleDeliveriesInTx({
        order: resumed,
        occurrences,
        now,
        tx,
      });

      await notificationService.notifyRecurringOrderEvent(
        {
          customerId,
          recurringOrderId: resumed.id,
          reference: resumed.reference,
          type: NotificationType.RECURRING_SCHEDULE_RESUMED,
        },
        tx,
      );
    });

    const reloaded = await recurringOrderRepository.findByIdAndCustomer(recurringOrderId, customerId);
    return toRecurringOrderDto(reloaded!);
  }

  async createCancellationRequest(
    customerId: string,
    recurringOrderId: string,
    input: CreateCancellationRequestInput,
  ): Promise<RecurringOrderCancellationRequestDto> {
    try {
      const created = await prisma.$transaction(async (tx) => {
        const order = await recurringOrderRepository.findByIdAndCustomer(
          recurringOrderId,
          customerId,
          tx,
        );
        if (!order) {
          throw new NotFoundError("Recurring order not found");
        }
        if (!isRecurringOrderCancellable(order.status)) {
          throw new ConflictError("Recurring order cannot be cancelled in its current status");
        }

        const existingPending = await recurringOrderRepository.findPendingCancellationRequest(
          order.id,
          tx,
        );
        if (existingPending) {
          throw new ConflictError(
            "A pending cancellation request already exists for this recurring order",
          );
        }

        return recurringOrderRepository.createCancellationRequest(
          {
            recurringOrderId: order.id,
            reason: input.reason ?? null,
          },
          tx,
        );
      });

      return toCancellationDto(created);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictError(
          "A pending cancellation request already exists for this recurring order",
        );
      }
      throw error;
    }
  }

  async listDeliveries(
    customerId: string,
    recurringOrderId: string,
    query: ListRecurringDeliveriesQuery,
  ) {
    const order = await recurringOrderRepository.findByIdAndCustomer(recurringOrderId, customerId);
    if (!order) {
      throw new NotFoundError("Recurring order not found");
    }

    const skip = (query.page - 1) * query.limit;
    const { items, total } = await recurringOrderRepository.listDeliveries({
      recurringOrderId: order.id,
      customerId,
      status: query.status,
      fromDate: query.fromDate ? new Date(`${query.fromDate}T00:00:00.000Z`) : undefined,
      toDate: query.toDate ? new Date(`${query.toDate}T00:00:00.000Z`) : undefined,
      skip,
      take: query.limit,
    });

    const data: RecurringDeliverySummaryDto[] = items.map((d) => ({
      id: d.id,
      reference: d.reference,
      deliveryDate: d.deliveryDate.toISOString().slice(0, 10),
      deliverySlot: d.deliverySlot ? DELIVERY_SLOT_DISPLAY_MAP[d.deliverySlot] : null,
      unitPrice: Number(d.unitPriceSnapshot),
      totalAmount: Number(d.totalPriceSnapshot),
      storeId: d.storeId,
      storeName: d.storeNameSnapshot,
      storeBranch: d.storeBranchSnapshot,
      status: d.status,
    }));

    return {
      items: data,
      pagination: buildPaginationMeta(query.page, query.limit, total),
    };
  }
}

export const recurringOrderService = new RecurringOrderService();
