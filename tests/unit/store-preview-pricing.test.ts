import { beforeEach, describe, expect, it, vi } from "vitest";
import { StoreStatus } from "@/generated/prisma/client";

const {
  mockFindByQrIdentifier,
  mockListOfferingsForStorePreview,
  mockFindActiveStoreIdsForCustomer,
  mockFindActiveProductsPage,
  mockListProductOfferingsForProducts,
  mockListCategories,
} = vi.hoisted(() => ({
  mockFindByQrIdentifier: vi.fn(),
  mockListOfferingsForStorePreview: vi.fn(),
  mockFindActiveStoreIdsForCustomer: vi.fn(),
  mockFindActiveProductsPage: vi.fn(),
  mockListProductOfferingsForProducts: vi.fn(),
  mockListCategories: vi.fn(),
}));

vi.mock("@/repositories/store.repository", () => ({
  storeRepository: {
    findByQrIdentifier: mockFindByQrIdentifier,
    listOfferingsForStorePreview: mockListOfferingsForStorePreview,
    listProductOfferingsForProducts: mockListProductOfferingsForProducts,
  },
}));

vi.mock("@/repositories/store-membership.repository", () => ({
  storeMembershipRepository: {
    findActiveStoreIdsForCustomer: mockFindActiveStoreIdsForCustomer,
  },
}));

vi.mock("@/repositories/catalogue.repository", () => ({
  catalogueRepository: {
    listActiveProducts: mockFindActiveProductsPage,
    listActiveProductCategories: mockListCategories,
  },
}));

vi.mock("@/integrations/images/imgproxy.adapter", () => ({
  getImageProcessor: () => ({
    toPublicImageDto: () => null,
  }),
}));

import { StoreService } from "@/services/store.service";
import { ProductCatalogueService } from "@/services/product-catalogue.service";

describe("Store QR Preview vs Public Catalogue pricing", () => {
  const storeService = new StoreService();
  const productCatalogueService = new ProductCatalogueService();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("displays the Store offering price without 5% markup in Store Preview for guests and non-members", async () => {
    mockFindByQrIdentifier.mockResolvedValue({
      id: "store-1",
      code: "ST001",
      name: "Coimbatore Fresh",
      branchArea: "RS Puram",
      status: StoreStatus.ACTIVE,
    });
    mockFindActiveStoreIdsForCustomer.mockResolvedValue(new Set<string>());
    mockListOfferingsForStorePreview.mockResolvedValue({
      productOfferings: [
        {
          id: "po-1",
          basePrice: "200.00",
          isAvailable: true,
          isActive: true,
          product: {
            id: "prod-1",
            name: "Organic Rice",
            unit: "1 kg",
            mrp: "250.00",
            category: { id: "cat-1", name: "Groceries" },
            images: [],
          },
        },
      ],
      serviceOfferings: [
        {
          id: "so-1",
          storePrice: "450.00",
          isAvailable: true,
          isActive: true,
          service: {
            id: "srv-1",
            name: "AC Service",
            category: { id: "scat-1", name: "Appliance" },
            images: [],
          },
        },
      ],
    });

    // Guest (customerId = null)
    const guestPreview = await storeService.getQrPreview("qr-123", null);
    expect(guestPreview.store.isConnected).toBe(false);
    expect(guestPreview.products[0]?.customerPrice).toBe(200);
    expect(guestPreview.products[0]?.isAvailable).toBe(true);
    expect(guestPreview.services[0]?.storePrice).toBe(450);

    // Authenticated non-member
    const nonMemberPreview = await storeService.getQrPreview("qr-123", "cust-1");
    expect(nonMemberPreview.store.isConnected).toBe(false);
    expect(nonMemberPreview.products[0]?.customerPrice).toBe(200);
    expect(nonMemberPreview.services[0]?.storePrice).toBe(450);

    // Authenticated member
    mockFindActiveStoreIdsForCustomer.mockResolvedValue(new Set(["store-1"]));
    const memberPreview = await storeService.getQrPreview("qr-123", "cust-1");
    expect(memberPreview.store.isConnected).toBe(true);
    expect(memberPreview.products[0]?.customerPrice).toBe(200);
  });

  it("preserves eligibility checks for TEMPORARILY_CLOSED stores in Store Preview", async () => {
    mockFindByQrIdentifier.mockResolvedValue({
      id: "store-closed",
      code: "ST002",
      name: "Closed Store",
      branchArea: "Gandhipuram",
      status: StoreStatus.TEMPORARILY_CLOSED,
    });
    mockListOfferingsForStorePreview.mockResolvedValue({
      productOfferings: [
        {
          id: "po-2",
          basePrice: "200.00",
          isAvailable: true,
          isActive: true,
          product: {
            id: "prod-1",
            name: "Organic Rice",
            unit: "1 kg",
            mrp: "250.00",
            category: { id: "cat-1", name: "Groceries" },
            images: [],
          },
        },
      ],
      serviceOfferings: [],
    });

    const preview = await storeService.getQrPreview("qr-closed", null);
    expect(preview.products[0]?.customerPrice).toBeNull();
    expect(preview.products[0]?.isAvailable).toBe(false);
  });

  it("keeps 5% non-connected markup capped at MRP for public Products catalogue browsing", async () => {
    mockFindActiveProductsPage.mockResolvedValue({
      total: 2,
      items: [
        {
          id: "prod-1",
          name: "Organic Rice",
          description: "Desc",
          price: "250.00",
          mrp: "250.00",
          unit: "1 kg",
          isAvailable: true,
          isActive: true,
          isPerishable: false,
          category: { id: "cat-1", name: "Groceries" },
          images: [],
        },
        {
          id: "prod-2",
          name: "Capped Item",
          description: "Desc",
          price: "205.00",
          mrp: "205.00",
          unit: "1 kg",
          isAvailable: true,
          isActive: true,
          isPerishable: false,
          category: { id: "cat-1", name: "Groceries" },
          images: [],
        },
      ],
    });
    mockListProductOfferingsForProducts.mockResolvedValue([
      {
        id: "po-1",
        productId: "prod-1",
        storeId: "store-1",
        basePrice: "200.00",
        isAvailable: true,
        isActive: true,
        store: {
          code: "ST001",
          name: "Coimbatore Fresh",
          branchArea: "RS Puram",
          status: StoreStatus.ACTIVE,
        },
      },
      {
        id: "po-2",
        productId: "prod-2",
        storeId: "store-1",
        basePrice: "200.00",
        isAvailable: true,
        isActive: true,
        store: {
          code: "ST001",
          name: "Coimbatore Fresh",
          branchArea: "RS Puram",
          status: StoreStatus.ACTIVE,
        },
      },
    ]);

    const guestList = await productCatalogueService.listProducts({
      page: 1,
      limit: 20,
      customerId: null,
    });

    // 200 * 1.05 = 210 (under MRP 250)
    expect(guestList.items[0]?.price).toBe(210);
    // 200 * 1.05 = 210, capped at MRP 205
    expect(guestList.items[1]?.price).toBe(205);
  });
});
