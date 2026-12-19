import { StoreStatus } from "@/generated/prisma/client";

/**
 * Pure domain pricing & deterministic tie-breaker rules for Store Ecosystem
 * (PRD Section 21.7 & 21.8).
 *
 * Uses exact integer-paise BigInt arithmetic (never floating-point math).
 */

export interface ProductOfferingCandidate {
  offeringId: string;
  storeId: string;
  storeCode: string;
  storeName: string;
  branchArea: string;
  storeStatus: StoreStatus;
  basePrice: number | string;
  isAvailable: boolean;
  isActive: boolean;
}

export interface EvaluatedProductOffer {
  offeringId: string;
  storeId: string;
  storeCode: string;
  storeName: string;
  branchArea: string;
  isConnectedStore: boolean;
  customerPrice: number;
  customerPriceFormatted: string;
  customerPricePaise: bigint;
  basePricePaise: bigint;
  mrp: number | null;
}

export interface ServiceOfferingCandidate {
  offeringId: string;
  storeId: string;
  storeCode: string;
  storeName: string;
  branchArea: string;
  storeStatus: StoreStatus;
  storePrice: number | string;
  isAvailable: boolean;
  isActive: boolean;
}

export interface EvaluatedServiceOffer {
  offeringId: string;
  storeId: string;
  storeCode: string;
  storeName: string;
  branchArea: string;
  storePrice: number;
  storePriceFormatted: string;
  storePricePaise: bigint;
}

export function toPaise(amount: number | string): bigint {
  const num = Number(amount);
  if (!Number.isFinite(num)) {
    return 0n;
  }
  return BigInt(Math.round(num * 100));
}

export function formatPaise(paise: bigint): string {
  const rupees = paise / 100n;
  const cents = String(paise % 100n).padStart(2, "0");
  return `${rupees}.${cents}`;
}

/**
 * Computes effective connected store IDs for a specific recurring schedule by
 * subtracting any schedule-level exclusions (from committed CONTINUE choices)
 * from the customer's currently ACTIVE membership store IDs.
 */
export function getEffectiveConnectedStoreIds(
  activeMembershipStoreIds: ReadonlySet<string>,
  scheduleExcludedStoreIds?: ReadonlySet<string>,
): Set<string> {
  if (!scheduleExcludedStoreIds || scheduleExcludedStoreIds.size === 0) {
    return new Set(activeMembershipStoreIds);
  }
  const effective = new Set<string>();
  for (const storeId of activeMembershipStoreIds) {
    if (!scheduleExcludedStoreIds.has(storeId)) {
      effective.add(storeId);
    }
  }
  return effective;
}

/**
 * Evaluates a single StoreProductOffering against eligibility, MRP, and
 * connected vs. non-connected pricing rules. Returns null if ineligible.
 */
export function evaluateProductOffering(params: {
  candidate: ProductOfferingCandidate;
  productMrp: number | string | null;
  connectedStoreIds: ReadonlySet<string>;
  productActive?: boolean;
  productAvailable?: boolean;
  categoryActive?: boolean;
}): EvaluatedProductOffer | null {
  const {
    candidate,
    productMrp,
    connectedStoreIds,
    productActive = true,
    productAvailable = true,
    categoryActive = true,
  } = params;

  if (!productActive || !productAvailable || !categoryActive) {
    return null;
  }
  if (candidate.storeStatus !== StoreStatus.ACTIVE) {
    return null;
  }
  if (!candidate.isActive || !candidate.isAvailable) {
    return null;
  }

  const basePricePaise = toPaise(candidate.basePrice);
  if (basePricePaise <= 0n) {
    return null;
  }

  const mrpPaise = productMrp !== null ? toPaise(productMrp) : null;
  if (mrpPaise !== null && basePricePaise > mrpPaise) {
    // Store base price above MRP is ineligible per PRD Section 21.7
    return null;
  }

  const isConnectedStore = connectedStoreIds.has(candidate.storeId);
  let customerPricePaise: bigint;

  if (isConnectedStore) {
    customerPricePaise = basePricePaise;
  } else {
    // Fixed 5% markup with ROUND_HALF_UP in integer paise, capped at MRP
    customerPricePaise = (basePricePaise * 105n + 50n) / 100n;
    if (mrpPaise !== null && customerPricePaise > mrpPaise) {
      customerPricePaise = mrpPaise;
    }
  }

  const customerPriceFormatted = formatPaise(customerPricePaise);
  return {
    offeringId: candidate.offeringId,
    storeId: candidate.storeId,
    storeCode: candidate.storeCode,
    storeName: candidate.storeName,
    branchArea: candidate.branchArea,
    isConnectedStore,
    customerPrice: Number(customerPriceFormatted),
    customerPriceFormatted,
    customerPricePaise,
    basePricePaise,
    mrp: mrpPaise !== null ? Number(formatPaise(mrpPaise)) : null,
  };
}

/**
 * Evaluates and sorts all eligible product offerings using the approved
 * deterministic tie-break order:
 * 1. Cheapest customer-facing price
 * 2. Connected Store first
 * 3. Lower Store base price
 * 4. store.code ascending
 * 5. storeId ascending
 */
export function selectBestAndSortedProductOffers(params: {
  candidates: readonly ProductOfferingCandidate[];
  productMrp: number | string | null;
  connectedStoreIds: ReadonlySet<string>;
  productActive?: boolean;
  productAvailable?: boolean;
  categoryActive?: boolean;
}): { bestOffer: EvaluatedProductOffer | null; offers: EvaluatedProductOffer[] } {
  const evaluated: EvaluatedProductOffer[] = [];
  for (const candidate of params.candidates) {
    const offer = evaluateProductOffering({
      candidate,
      productMrp: params.productMrp,
      connectedStoreIds: params.connectedStoreIds,
      productActive: params.productActive,
      productAvailable: params.productAvailable,
      categoryActive: params.categoryActive,
    });
    if (offer) {
      evaluated.push(offer);
    }
  }

  evaluated.sort((a, b) => {
    if (a.customerPricePaise !== b.customerPricePaise) {
      return a.customerPricePaise < b.customerPricePaise ? -1 : 1;
    }
    if (a.isConnectedStore !== b.isConnectedStore) {
      return a.isConnectedStore ? -1 : 1;
    }
    if (a.basePricePaise !== b.basePricePaise) {
      return a.basePricePaise < b.basePricePaise ? -1 : 1;
    }
    if (a.storeCode !== b.storeCode) {
      return a.storeCode < b.storeCode ? -1 : 1;
    }
    if (a.storeId !== b.storeId) {
      return a.storeId < b.storeId ? -1 : 1;
    }
    return 0;
  });

  return {
    bestOffer: evaluated[0] ?? null,
    offers: evaluated,
  };
}

/**
 * Evaluates a single StoreServiceOffering (direct storePrice, no 5% markup).
 */
export function evaluateServiceOffering(params: {
  candidate: ServiceOfferingCandidate;
  serviceActive?: boolean;
  categoryActive?: boolean;
}): EvaluatedServiceOffer | null {
  const { candidate, serviceActive = true, categoryActive = true } = params;

  if (!serviceActive || !categoryActive) {
    return null;
  }
  if (candidate.storeStatus !== StoreStatus.ACTIVE) {
    return null;
  }
  if (!candidate.isActive || !candidate.isAvailable) {
    return null;
  }

  const storePricePaise = toPaise(candidate.storePrice);
  if (storePricePaise <= 0n) {
    return null;
  }

  const storePriceFormatted = formatPaise(storePricePaise);
  return {
    offeringId: candidate.offeringId,
    storeId: candidate.storeId,
    storeCode: candidate.storeCode,
    storeName: candidate.storeName,
    branchArea: candidate.branchArea,
    storePrice: Number(storePriceFormatted),
    storePriceFormatted,
    storePricePaise,
  };
}

export function selectBestAndSortedServiceOffers(params: {
  candidates: readonly ServiceOfferingCandidate[];
  serviceActive?: boolean;
  categoryActive?: boolean;
}): { bestOffer: EvaluatedServiceOffer | null; offers: EvaluatedServiceOffer[] } {
  const evaluated: EvaluatedServiceOffer[] = [];
  for (const candidate of params.candidates) {
    const offer = evaluateServiceOffering({
      candidate,
      serviceActive: params.serviceActive,
      categoryActive: params.categoryActive,
    });
    if (offer) {
      evaluated.push(offer);
    }
  }

  evaluated.sort((a, b) => {
    if (a.storePricePaise !== b.storePricePaise) {
      return a.storePricePaise < b.storePricePaise ? -1 : 1;
    }
    if (a.storeCode !== b.storeCode) {
      return a.storeCode < b.storeCode ? -1 : 1;
    }
    if (a.storeId !== b.storeId) {
      return a.storeId < b.storeId ? -1 : 1;
    }
    return 0;
  });

  return {
    bestOffer: evaluated[0] ?? null,
    offers: evaluated,
  };
}
