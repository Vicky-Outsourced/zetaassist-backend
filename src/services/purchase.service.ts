import { APP_CONSTANTS } from "@/config/constants";
import {
  DELIVERY_SLOT_DISPLAY_MAP,
  getEarliestPerishableDeliveryDateIst,
  getEligiblePerishableSlotsForDate,
  isAtOrAfterPerishableCutoffIst,
  validatePurchaseDeliverySchedule,
} from "@/domain/delivery-rules";
import { calculateExactInrTotal, validateProductQuantity } from "@/domain/quantity-and-pricing";
import {
  evaluateProductOffering,
  selectBestAndSortedProductOffers,
} from "@/domain/store-pricing";
import { buildAddressSnapshot } from "@/domain/snapshots";
import { isPurchaseCancellable } from "@/domain/statuses";
import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
} from "@/errors/app-error";
import {
  type CancellationRequestStatus,
  NotificationType,
  Prisma,
  type PurchaseCancellationRequest,
  type PurchaseStatus,
} from "@/generated/prisma/client";
import type { PublicImageDto } from "@/integrations/images/image-processor.interface";
import { getImageProcessor } from "@/integrations/images/imgproxy.adapter";
import { addressRepository } from "@/repositories/address.repository";
import { catalogueRepository } from "@/repositories/catalogue.repository";
import { customerRepository } from "@/repositories/customer.repository";
import { prisma } from "@/repositories/prisma";
import { purchaseRepository } from "@/repositories/purchase.repository";
import { storeMembershipRepository } from "@/repositories/store-membership.repository";
import { storeRepository } from "@/repositories/store.repository";
import { notificationService } from "@/services/notification.service";
import { buildPaginationMeta } from "@/utils/pagination";
import { generateUniqueReference } from "@/utils/reference-generator";
import { parseAndValidateFutureOrTodayIstDate, todayIsoDateInIst } from "@/utils/timezone";
import type { CreateCancellationRequestInput } from "@/validations/booking.schema";
import type {
  CreatePurchaseInput,
  DeliveryOptionsQuery,
  ListPurchasesQuery,
} from "@/validations/purchase.schema";

export interface PurchaseCancellationRequestDto {
  id: string;
  purchaseId: string;
  reason: string | null;
  status: CancellationRequestStatus;
  createdAt: string;
  reviewedAt: string | null;
}

export interface PurchaseDto {
  id: string;
  reference: string;
  productId: string;
  productName: string;
  storeId: string | null;
  storeName: string | null;
  storeBranch: string | null;
  unit: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  currency: "INR";
  productImage: PublicImageDto | null;
  isPerishable: boolean;
  deliveryDate: string;
  deliverySlot: string | null;
  addressSnapshot: unknown;
  latitude: number;
  longitude: number;
  status: PurchaseStatus;
  recurringOrderId: string | null;
  cancellationRequest: PurchaseCancellationRequestDto | null;
  createdAt: string;
  updatedAt: string;
}

function toCancellationDto(req: PurchaseCancellationRequest): PurchaseCancellationRequestDto {
  return {
    id: req.id,
    purchaseId: req.purchaseId,
    reason: req.reason,
    status: req.status,
    createdAt: req.createdAt.toISOString(),
    reviewedAt: req.reviewedAt ? req.reviewedAt.toISOString() : null,
  };
}

function toPurchaseDto(
  purchase: NonNullable<Awaited<ReturnType<typeof purchaseRepository.findByIdAndCustomer>>>,
): PurchaseDto {
  const imageProcessor = getImageProcessor();
  const firstImage = purchase.product.images[0]?.fileAsset ?? null;
  const latestCancellation = purchase.cancellationRequests[0] ?? null;

  return {
    id: purchase.id,
    reference: purchase.reference,
    productId: purchase.productId,
    productName: purchase.productNameSnapshot,
    storeId: purchase.storeId,
    storeName: purchase.storeNameSnapshot,
    storeBranch: purchase.storeBranchSnapshot,
    unit: purchase.unitSnapshot,
    quantity: Number(purchase.quantity),
    unitPrice: Number(purchase.unitPriceSnapshot),
    totalAmount: Number(purchase.totalPriceSnapshot),
    currency: APP_CONSTANTS.CURRENCY,
    productImage: imageProcessor.toPublicImageDto(firstImage),
    isPerishable: purchase.product.isPerishable,
    deliveryDate: purchase.deliveryDate.toISOString().slice(0, 10),
    deliverySlot: purchase.deliverySlot ? DELIVERY_SLOT_DISPLAY_MAP[purchase.deliverySlot] : null,
    addressSnapshot: purchase.addressSnapshot,
    latitude: Number(purchase.latitude),
    longitude: Number(purchase.longitude),
    status: purchase.status,
    recurringOrderId: purchase.recurringOrderId,
    cancellationRequest: latestCancellation ? toCancellationDto(latestCancellation) : null,
    createdAt: purchase.createdAt.toISOString(),
    updatedAt: purchase.updatedAt.toISOString(),
  };
}

export class PurchaseService {
  async getDeliveryOptions(
    productId: string,
    query: DeliveryOptionsQuery,
    now: Date = new Date(),
  ) {
    const product = await catalogueRepository.findActiveProductById(productId);
    if (!product) {
      throw new NotFoundError("Product not found");
    }

    if (query.quantity !== undefined) {
      validateProductQuantity({
        quantity: query.quantity,
        quantityModel: product.quantityModel,
        minimumQuantity: Number(product.minimumQuantity),
        maximumQuantity: product.maximumQuantity !== null ? Number(product.maximumQuantity) : null,
        quantityIncrement: Number(product.quantityIncrement),
      });
    }

    const earliestDeliveryDate = product.isPerishable
      ? getEarliestPerishableDeliveryDateIst(now)
      : todayIsoDateInIst(now);

    const requestedDate = query.date ?? earliestDeliveryDate;
    parseAndValidateFutureOrTodayIstDate(requestedDate, now);

    if (!product.isPerishable) {
      return {
        productId: product.id,
        isPerishable: false,
        requiresSlot: false,
        earliestDeliveryDate,
        requestedDate,
        eligibleSlots: [] as string[],
        timezone: APP_CONSTANTS.TIMEZONE,
      };
    }

    return {
      productId: product.id,
      isPerishable: true,
      requiresSlot: true,
      cutoffTimeIst: "20:30",
      cutoffPassedForToday: isAtOrAfterPerishableCutoffIst(now),
      earliestDeliveryDate,
      requestedDate,
      eligibleSlots: getEligiblePerishableSlotsForDate(requestedDate, now),
      timezone: APP_CONSTANTS.TIMEZONE,
    };
  }

  async createPurchase(
    customerId: string,
    input: CreatePurchaseInput,
    now: Date = new Date(),
  ): Promise<PurchaseDto> {
    const customer = await customerRepository.findActiveById(customerId);
    if (!customer) {
      throw new NotFoundError("Customer account not found");
    }
    if (!customer.mobile || customer.mobile.trim() === "") {
      throw new BusinessRuleError("Mobile number is required before submitting a purchase");
    }

    const product = await catalogueRepository.findActiveProductById(input.productId);
    if (!product) {
      throw new NotFoundError("Product not found or inactive");
    }
    if (!product.isAvailable) {
      throw new BusinessRuleError("Out-of-stock products cannot be purchased");
    }

    const { quantityFormatted, quantityMilli } = validateProductQuantity({
      quantity: input.quantity,
      quantityModel: product.quantityModel,
      minimumQuantity: Number(product.minimumQuantity),
      maximumQuantity: product.maximumQuantity !== null ? Number(product.maximumQuantity) : null,
      quantityIncrement: Number(product.quantityIncrement),
    });

    const { deliveryDate, deliverySlot } = validatePurchaseDeliverySchedule({
      isPerishable: product.isPerishable,
      deliveryDateStr: input.deliveryDate,
      deliverySlotStr: input.deliverySlot,
      now,
    });

    const createdPurchase = await prisma.$transaction(async (tx) => {
      const address = await addressRepository.findByIdAndCustomer(input.addressId, customerId, tx);
      if (!address) {
        throw new NotFoundError("Address not found");
      }

      const connectedStoreIds = await storeMembershipRepository.findActiveStoreIdsForCustomer(
        customerId,
        tx,
      );

      let resolvedStoreId: string | null = null;
      let resolvedOfferingId: string | null = null;
      let resolvedStoreName: string | null = null;
      let resolvedStoreBranch: string | null = null;
      let resolvedUnitPrice = product.price.toString();

      if (input.storeProductOfferingId) {
        const offering = await storeRepository.findProductOfferingById(
          input.storeProductOfferingId,
          tx,
        );
        if (!offering || offering.productId !== product.id) {
          throw new ConflictError(
            "Selected Store offering is invalid for this product. Please refresh and select another option.",
          );
        }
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
          connectedStoreIds,
          productActive: product.isActive,
          productAvailable: product.isAvailable,
        });
        if (!evaluated) {
          throw new ConflictError(
            "Selected Store offering is no longer available. Please refresh and select another Store.",
          );
        }
        resolvedStoreId = evaluated.storeId;
        resolvedOfferingId = evaluated.offeringId;
        resolvedStoreName = evaluated.storeName;
        resolvedStoreBranch = evaluated.branchArea;
        resolvedUnitPrice = evaluated.customerPriceFormatted;
      } else {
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
            connectedStoreIds,
            productActive: product.isActive,
            productAvailable: product.isAvailable,
          });
          if (!bestOffer) {
            throw new BusinessRuleError("No eligible Store offering is currently available");
          }
          resolvedStoreId = bestOffer.storeId;
          resolvedOfferingId = bestOffer.offeringId;
          resolvedStoreName = bestOffer.storeName;
          resolvedStoreBranch = bestOffer.branchArea;
          resolvedUnitPrice = bestOffer.customerPriceFormatted;
        }
      }

      const { unitPriceFormatted, totalPriceFormatted } = calculateExactInrTotal({
        quantityMilli,
        unitPrice: resolvedUnitPrice,
      });

      const reference = await generateUniqueReference("ZA-PU", tx, now);
      const addressSnapshot = buildAddressSnapshot(address);

      const purchase = await purchaseRepository.create(
        {
          reference,
          customerId,
          productId: product.id,
          addressId: address.id,
          storeId: resolvedStoreId,
          storeProductOfferingId: resolvedOfferingId,
          storeNameSnapshot: resolvedStoreName,
          storeBranchSnapshot: resolvedStoreBranch,
          productNameSnapshot: product.name,
          unitSnapshot: product.unit,
          quantity: quantityFormatted,
          unitPriceSnapshot: unitPriceFormatted,
          totalPriceSnapshot: totalPriceFormatted,
          addressSnapshot: addressSnapshot as unknown as Prisma.InputJsonValue,
          latitude: address.latitude,
          longitude: address.longitude,
          deliveryDate,
          deliverySlot,
        },
        tx,
      );

      await notificationService.notifyPurchaseEvent(
        {
          customerId,
          purchaseId: purchase.id,
          reference: purchase.reference,
          type: NotificationType.PURCHASE_SUBMITTED,
        },
        tx,
      );

      return purchase;
    });

    return toPurchaseDto(createdPurchase);
  }

  async listPurchases(customerId: string, query: ListPurchasesQuery) {
    const skip = (query.page - 1) * query.limit;
    const { items, total } = await purchaseRepository.listByCustomer({
      customerId,
      status: query.status,
      skip,
      take: query.limit,
    });

    return {
      items: items.map(toPurchaseDto),
      pagination: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async getPurchaseById(customerId: string, purchaseId: string): Promise<PurchaseDto> {
    const purchase = await purchaseRepository.findByIdAndCustomer(purchaseId, customerId);
    if (!purchase) {
      throw new NotFoundError("Purchase not found");
    }
    return toPurchaseDto(purchase);
  }

  async createCancellationRequest(
    customerId: string,
    purchaseId: string,
    input: CreateCancellationRequestInput,
  ): Promise<PurchaseCancellationRequestDto> {
    try {
      const created = await prisma.$transaction(async (tx) => {
        const purchase = await purchaseRepository.findByIdAndCustomer(purchaseId, customerId, tx);
        if (!purchase) {
          throw new NotFoundError("Purchase not found");
        }

        if (!isPurchaseCancellable(purchase.status)) {
          throw new ConflictError("Purchase cannot be cancelled in its current status");
        }

        const existingPending = await purchaseRepository.findPendingCancellationRequest(
          purchase.id,
          tx,
        );
        if (existingPending) {
          throw new ConflictError("A pending cancellation request already exists for this purchase");
        }

        return purchaseRepository.createCancellationRequest(
          {
            purchaseId: purchase.id,
            reason: input.reason ?? null,
          },
          tx,
        );
      });

      return toCancellationDto(created);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictError("A pending cancellation request already exists for this purchase");
      }
      throw error;
    }
  }

  async listCancellationRequests(
    customerId: string,
    purchaseId: string,
  ): Promise<PurchaseCancellationRequestDto[]> {
    const purchase = await purchaseRepository.findByIdAndCustomer(purchaseId, customerId);
    if (!purchase) {
      throw new NotFoundError("Purchase not found");
    }

    const requests = await purchaseRepository.listCancellationRequestsForPurchase(purchase.id);
    return requests.map(toCancellationDto);
  }
}

export const purchaseService = new PurchaseService();
