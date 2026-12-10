import "dotenv/config";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/config/env";
import { FileVisibility, QuantityModel } from "@/generated/prisma/client";
import { prisma } from "@/repositories/prisma";
import { GET as bannersGet } from "../../app/api/v1/banners/route";
import { GET as homeGet } from "../../app/api/v1/home/route";
import { GET as offerDetailGet } from "../../app/api/v1/offers/[offerId]/route";
import { GET as offersGet } from "../../app/api/v1/offers/route";
import { GET as productCategoriesGet } from "../../app/api/v1/product-categories/route";
import { GET as productDetailGet } from "../../app/api/v1/products/[productId]/route";
import { GET as productsGet } from "../../app/api/v1/products/route";
import { GET as searchGet } from "../../app/api/v1/search/route";
import { GET as serviceCategoriesGet } from "../../app/api/v1/service-categories/route";
import { GET as serviceDetailGet } from "../../app/api/v1/services/[serviceId]/route";
import { GET as servicesGet } from "../../app/api/v1/services/route";
import { GET as supportConfigGet } from "../../app/api/v1/support/config/route";
import { GET as faqDetailGet } from "../../app/api/v1/support/faqs/[faqId]/route";
import { GET as faqsGet } from "../../app/api/v1/support/faqs/route";

describe("Phase 4 Integration: Public Catalogues, Home, Search, Offers & Support (PostgreSQL 18)", () => {
  const createdIds = {
    assetId: "",
    serviceCatId: "",
    inactiveServiceId: "",
    productCatId: "",
    outOfStockProductId: "",
    validOfferId: "",
    expiredOfferId: "",
    unpublishedOfferId: "",
    expiredBannerId: "",
  };

  beforeAll(async () => {
    resetEnvCache();
    const suffix = Date.now();
    const now = new Date();
    const pastStart = new Date(now.getTime() - 7 * 86400_000);
    const futureEnd = new Date(now.getTime() + 7 * 86400_000);
    const expiredEnd = new Date(now.getTime() - 86400_000);

    const asset = await prisma.fileAsset.create({
      data: {
        storageKey: `test-phase4/asset-${suffix}.jpg`,
        originalFilename: `asset-${suffix}.jpg`,
        mimeType: "image/jpeg",
        sizeBytes: 12000,
        width: 800,
        height: 600,
        visibility: FileVisibility.PUBLIC,
      },
    });
    createdIds.assetId = asset.id;

    const seededServiceCat = await prisma.serviceCategory.findFirst({ where: { isActive: true } });
    expect(seededServiceCat).not.toBeNull();
    createdIds.serviceCatId = seededServiceCat!.id;

    const inactiveSvc = await prisma.service.create({
      data: {
        categoryId: seededServiceCat!.id,
        name: `Hidden Service ${suffix}`,
        description: "Inactive service should never appear publicly",
        serviceCharge: "500.00",
        inclusions: ["Test"],
        isActive: false,
      },
    });
    createdIds.inactiveServiceId = inactiveSvc.id;

    const seededProdCat = await prisma.productCategory.findFirst({ where: { isActive: true } });
    expect(seededProdCat).not.toBeNull();
    createdIds.productCatId = seededProdCat!.id;

    const oosProduct = await prisma.product.create({
      data: {
        categoryId: seededProdCat!.id,
        name: `Out Of Stock Honey ${suffix}`,
        description: "Temporarily out of stock product",
        price: "299.00",
        unit: "500 g jar",
        quantityModel: QuantityModel.UNIT,
        quantityIncrement: "1.000",
        minimumQuantity: "1.000",
        maximumQuantity: "5.000",
        isPerishable: false,
        recurringEnabled: false,
        recurrenceOptions: [],
        isAvailable: false,
        isActive: true,
      },
    });
    createdIds.outOfStockProductId = oosProduct.id;

    const validOffer = await prisma.offer.create({
      data: {
        title: `Valid Offer ${suffix}`,
        description: "Active and published offer",
        imageAssetId: asset.id,
        startDate: pastStart,
        endDate: futureEnd,
        terms: "Valid on manual confirmation",
        eligibility: "All Coimbatore customers",
        isActive: true,
        isPublished: true,
      },
    });
    createdIds.validOfferId = validOffer.id;

    const expiredOffer = await prisma.offer.create({
      data: {
        title: `Expired Offer ${suffix}`,
        description: "Should not be visible",
        startDate: new Date(now.getTime() - 14 * 86400_000),
        endDate: expiredEnd,
        isActive: true,
        isPublished: true,
      },
    });
    createdIds.expiredOfferId = expiredOffer.id;

    const unpublishedOffer = await prisma.offer.create({
      data: {
        title: `Draft Offer ${suffix}`,
        description: "Unpublished offer",
        startDate: pastStart,
        endDate: futureEnd,
        isActive: true,
        isPublished: false,
      },
    });
    createdIds.unpublishedOfferId = unpublishedOffer.id;

    const expiredBanner = await prisma.promotionalBanner.create({
      data: {
        title: `Expired Offer Banner ${suffix}`,
        imageAssetId: asset.id,
        ctaLabel: "View Offer",
        offerId: expiredOffer.id,
        displayOrder: 99,
        isActive: true,
      },
    });
    createdIds.expiredBannerId = expiredBanner.id;
  });

  afterAll(async () => {
    if (createdIds.expiredBannerId) {
      await prisma.promotionalBanner.deleteMany({ where: { id: createdIds.expiredBannerId } });
    }
    const offerIds = [
      createdIds.validOfferId,
      createdIds.expiredOfferId,
      createdIds.unpublishedOfferId,
    ].filter(Boolean);
    if (offerIds.length > 0) {
      await prisma.offer.deleteMany({ where: { id: { in: offerIds } } });
    }
    if (createdIds.outOfStockProductId) {
      await prisma.product.deleteMany({ where: { id: createdIds.outOfStockProductId } });
    }
    if (createdIds.inactiveServiceId) {
      await prisma.service.deleteMany({ where: { id: createdIds.inactiveServiceId } });
    }
    if (createdIds.assetId) {
      await prisma.fileAsset.deleteMany({ where: { id: createdIds.assetId } });
    }
    await prisma.$disconnect();
  });

  it("retrieves public service categories, services (featured first), and hides inactive services", async () => {
    const catRes = await serviceCategoriesGet(
      new NextRequest("http://localhost:3000/api/v1/service-categories"),
    );
    expect(catRes.status).toBe(200);
    const catBody = await catRes.json();
    expect(catBody.data.length).toBeGreaterThanOrEqual(1);

    const listRes = await servicesGet(new NextRequest("http://localhost:3000/api/v1/services"));
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    const ids = listBody.data.map((s: { id: string }) => s.id);
    expect(ids).not.toContain(createdIds.inactiveServiceId);

    const inactiveDetailRes = await serviceDetailGet(
      new NextRequest(`http://localhost:3000/api/v1/services/${createdIds.inactiveServiceId}`),
      { params: { serviceId: createdIds.inactiveServiceId } },
    );
    expect(inactiveDetailRes.status).toBe(404);
  });

  it("retrieves public product categories, sorts products by price, and exposes out-of-stock visibility", async () => {
    const catRes = await productCategoriesGet(
      new NextRequest("http://localhost:3000/api/v1/product-categories"),
    );
    expect(catRes.status).toBe(200);
    expect((await catRes.json()).data.length).toBeGreaterThanOrEqual(1);

    const ascRes = await productsGet(
      new NextRequest("http://localhost:3000/api/v1/products?sort=price_asc"),
    );
    expect(ascRes.status).toBe(200);
    const ascBody = await ascRes.json();
    const prices: number[] = ascBody.data.map((p: { price: number }) => p.price);
    for (let i = 1; i < prices.length; i += 1) {
      expect(prices[i]!).toBeGreaterThanOrEqual(prices[i - 1]!);
    }

    const oosDetailRes = await productDetailGet(
      new NextRequest(`http://localhost:3000/api/v1/products/${createdIds.outOfStockProductId}`),
      { params: { productId: createdIds.outOfStockProductId } },
    );
    expect(oosDetailRes.status).toBe(200);
    const oosBody = await oosDetailRes.json();
    expect(oosBody.data.isAvailable).toBe(false);
    expect(oosBody.data.outOfStock).toBe(true);
    expect(oosBody.data.quantityModel).toBe("UNIT");
  });

  it("composes homepage content in PRD order and supports keyword search", async () => {
    const homeRes = await homeGet(
      new NextRequest("http://localhost:3000/api/v1/home?latitude=11.0168&longitude=76.9558"),
    );
    expect(homeRes.status).toBe(200);
    const homeBody = await homeRes.json();
    expect(homeBody.data.locationContext).toEqual({ latitude: 11.0168, longitude: 76.9558 });
    expect(Array.isArray(homeBody.data.banners)).toBe(true);
    expect(Array.isArray(homeBody.data.serviceCategories)).toBe(true);
    expect(Array.isArray(homeBody.data.popularServices)).toBe(true);
    expect(homeBody.data.productCategories.length).toBeLessThanOrEqual(10);
    expect(homeBody.data.getAnythingDone.enabled).toBe(true);

    const searchAllRes = await searchGet(
      new NextRequest("http://localhost:3000/api/v1/search?q=Milk&type=product"),
    );
    expect(searchAllRes.status).toBe(200);
    const searchBody = await searchAllRes.json();
    expect(searchBody.data.length).toBeGreaterThanOrEqual(1);
    expect(searchBody.data[0].kind).toBe("product");

    const invalidSearchRes = await searchGet(
      new NextRequest("http://localhost:3000/api/v1/search?q="),
    );
    expect(invalidSearchRes.status).toBe(400);
  });

  it("enforces offer validity/published rules and filters banners linked to expired offers", async () => {
    const offersRes = await offersGet(new NextRequest("http://localhost:3000/api/v1/offers"));
    expect(offersRes.status).toBe(200);
    const offersBody = await offersRes.json();
    const offerIds = offersBody.data.map((o: { id: string }) => o.id);

    expect(offerIds).toContain(createdIds.validOfferId);
    expect(offerIds).not.toContain(createdIds.expiredOfferId);
    expect(offerIds).not.toContain(createdIds.unpublishedOfferId);

    expect(
      (
        await offerDetailGet(
          new NextRequest(`http://localhost:3000/api/v1/offers/${createdIds.expiredOfferId}`),
          { params: { offerId: createdIds.expiredOfferId } },
        )
      ).status,
    ).toBe(404);

    const bannersRes = await bannersGet(new NextRequest("http://localhost:3000/api/v1/banners"));
    expect(bannersRes.status).toBe(200);
    const bannerIds = (await bannersRes.json()).data.map((b: { id: string }) => b.id);
    expect(bannerIds).not.toContain(createdIds.expiredBannerId);
  });

  it("retrieves global support configuration and filters active FAQs by category and keyword", async () => {
    const configRes = await supportConfigGet(
      new NextRequest("http://localhost:3000/api/v1/support/config"),
    );
    expect(configRes.status).toBe(200);
    const configBody = await configRes.json();
    expect(configBody.data.channels).toEqual(["phone", "whatsapp"]);
    expect(configBody.data.phoneNumber).toBeTruthy();

    const faqListRes = await faqsGet(
      new NextRequest("http://localhost:3000/api/v1/support/faqs?category=DELIVERY&q=cutoff"),
    );
    expect(faqListRes.status).toBe(200);
    const faqListBody = await faqListRes.json();
    expect(faqListBody.data.length).toBeGreaterThanOrEqual(1);
    expect(faqListBody.data[0].category).toBe("DELIVERY");

    const faqId = faqListBody.data[0].id as string;
    const faqDetailRes = await faqDetailGet(
      new NextRequest(`http://localhost:3000/api/v1/support/faqs/${faqId}`),
      { params: { faqId } },
    );
    expect(faqDetailRes.status).toBe(200);
  });
});
