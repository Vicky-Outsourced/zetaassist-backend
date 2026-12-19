import { describe, expect, it } from "vitest";
import { StoreStatus } from "@/generated/prisma/client";
import {
  evaluateProductOffering,
  evaluateServiceOffering,
  getEffectiveConnectedStoreIds,
  selectBestAndSortedProductOffers,
  selectBestAndSortedServiceOffers,
  type ProductOfferingCandidate,
  type ServiceOfferingCandidate,
} from "@/domain/store-pricing";

function makeProductCandidate(
  overrides: Partial<ProductOfferingCandidate> = {},
): ProductOfferingCandidate {
  return {
    offeringId: "off-1",
    storeId: "store-1",
    storeCode: "ST001",
    storeName: "Alpha Store",
    branchArea: "RS Puram",
    storeStatus: StoreStatus.ACTIVE,
    basePrice: "100.00",
    isAvailable: true,
    isActive: true,
    ...overrides,
  };
}

function makeServiceCandidate(
  overrides: Partial<ServiceOfferingCandidate> = {},
): ServiceOfferingCandidate {
  return {
    offeringId: "srv-off-1",
    storeId: "store-1",
    storeCode: "ST001",
    storeName: "Alpha Store",
    branchArea: "RS Puram",
    storeStatus: StoreStatus.ACTIVE,
    storePrice: "499.00",
    isAvailable: true,
    isActive: true,
    ...overrides,
  };
}

describe("store-pricing domain rules", () => {
  it("applies 0% markup for connected stores and 5% ROUND_HALF_UP markup for non-connected stores", () => {
    const candidate = makeProductCandidate({ basePrice: "101.00" });

    const connected = evaluateProductOffering({
      candidate,
      productMrp: "150.00",
      connectedStoreIds: new Set(["store-1"]),
    });
    expect(connected?.isConnectedStore).toBe(true);
    expect(connected?.customerPrice).toBe(101);
    expect(connected?.customerPriceFormatted).toBe("101.00");

    // 101.00 * 1.05 = 106.05
    const nonConnected = evaluateProductOffering({
      candidate,
      productMrp: "150.00",
      connectedStoreIds: new Set(),
    });
    expect(nonConnected?.isConnectedStore).toBe(false);
    expect(nonConnected?.customerPrice).toBe(106.05);
    expect(nonConnected?.customerPriceFormatted).toBe("106.05");
  });

  it("rounds half-up in integer paise and caps non-connected price at MRP", () => {
    // 10.10 * 1.05 = 10.605 -> 10.61
    const halfUp = evaluateProductOffering({
      candidate: makeProductCandidate({ basePrice: "10.10" }),
      productMrp: "20.00",
      connectedStoreIds: new Set(),
    });
    expect(halfUp?.customerPriceFormatted).toBe("10.61");

    // 100.00 * 1.05 = 105.00, capped at MRP 102.00
    const capped = evaluateProductOffering({
      candidate: makeProductCandidate({ basePrice: "100.00" }),
      productMrp: "102.00",
      connectedStoreIds: new Set(),
    });
    expect(capped?.customerPriceFormatted).toBe("102.00");
  });

  it("excludes offerings where basePrice > MRP or store is TEMPORARILY_CLOSED/INACTIVE", () => {
    expect(
      evaluateProductOffering({
        candidate: makeProductCandidate({ basePrice: "105.00" }),
        productMrp: "100.00",
        connectedStoreIds: new Set(["store-1"]),
      }),
    ).toBeNull();

    expect(
      evaluateProductOffering({
        candidate: makeProductCandidate({ storeStatus: StoreStatus.TEMPORARILY_CLOSED }),
        productMrp: null,
        connectedStoreIds: new Set(["store-1"]),
      }),
    ).toBeNull();
  });

  it("breaks ties deterministically: connected -> lower basePrice -> store.code -> storeId", () => {
    // Both yield customerPrice 105.00:
    // A: connected, basePrice 105.00, code Z99
    // B: non-connected, basePrice 100.00, code A01 -> customerPrice 105.00
    // Connected wins first!
    const { bestOffer, offers } = selectBestAndSortedProductOffers({
      candidates: [
        makeProductCandidate({
          offeringId: "off-b",
          storeId: "store-b",
          storeCode: "A01",
          basePrice: "100.00",
        }),
        makeProductCandidate({
          offeringId: "off-a",
          storeId: "store-a",
          storeCode: "Z99",
          basePrice: "105.00",
        }),
      ],
      productMrp: null,
      connectedStoreIds: new Set(["store-a"]),
    });

    expect(bestOffer?.offeringId).toBe("off-a");
    expect(offers.map((o) => o.offeringId)).toEqual(["off-a", "off-b"]);
  });

  it("subtracts schedule-level CONTINUE exclusions from restored active memberships", () => {
    const activeMemberships = new Set(["store-a", "store-b"]);
    const scheduleExclusions = new Set(["store-a"]);

    const effective = getEffectiveConnectedStoreIds(activeMemberships, scheduleExclusions);
    expect(effective.has("store-a")).toBe(false);
    expect(effective.has("store-b")).toBe(true);

    const priceForContinueSchedule = evaluateProductOffering({
      candidate: makeProductCandidate({ storeId: "store-a", basePrice: "100.00" }),
      productMrp: null,
      connectedStoreIds: effective,
    });
    expect(priceForContinueSchedule?.isConnectedStore).toBe(false);
    expect(priceForContinueSchedule?.customerPrice).toBe(105);
  });

  it("uses direct storePrice for services without 5% product markup", () => {
    const offer = evaluateServiceOffering({
      candidate: makeServiceCandidate({ storePrice: "250.00" }),
    });
    expect(offer?.storePrice).toBe(250);

    const { bestOffer } = selectBestAndSortedServiceOffers({
      candidates: [
        makeServiceCandidate({ offeringId: "s2", storeId: "st2", storeCode: "B", storePrice: "300.00" }),
        makeServiceCandidate({ offeringId: "s1", storeId: "st1", storeCode: "A", storePrice: "250.00" }),
      ],
    });
    expect(bestOffer?.offeringId).toBe("s1");
  });
});
