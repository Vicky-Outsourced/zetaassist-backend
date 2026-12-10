import { prisma } from "@/repositories/prisma";

const publicImageAssetSelect = {
  id: true,
  storageKey: true,
  visibility: true,
  width: true,
  height: true,
} as const;

export class OfferRepository {
  async listActiveBanners(now: Date) {
    return prisma.promotionalBanner.findMany({
      where: {
        isActive: true,
        OR: [
          { offerId: null },
          {
            offer: {
              isActive: true,
              isPublished: true,
              startDate: { lte: now },
              endDate: { gte: now },
            },
          },
        ],
      },
      orderBy: [{ displayOrder: "asc" }, { createdAt: "desc" }],
      include: {
        imageAsset: { select: publicImageAssetSelect },
      },
    });
  }

  async listValidOffers(params: { now: Date; skip: number; take: number }) {
    const where = {
      isActive: true,
      isPublished: true,
      startDate: { lte: params.now },
      endDate: { gte: params.now },
    };

    const [items, total] = await Promise.all([
      prisma.offer.findMany({
        where,
        orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
        skip: params.skip,
        take: params.take,
        include: {
          imageAsset: { select: publicImageAssetSelect },
          linkedServices: { include: { service: { select: { id: true, name: true } } } },
          linkedProducts: { include: { product: { select: { id: true, name: true } } } },
          linkedServiceCategories: {
            include: { serviceCategory: { select: { id: true, name: true } } },
          },
          linkedProductCategories: {
            include: { productCategory: { select: { id: true, name: true } } },
          },
        },
      }),
      prisma.offer.count({ where }),
    ]);

    return { items, total };
  }

  async findValidOfferById(offerId: string, now: Date) {
    return prisma.offer.findFirst({
      where: {
        id: offerId,
        isActive: true,
        isPublished: true,
        startDate: { lte: now },
        endDate: { gte: now },
      },
      include: {
        imageAsset: { select: publicImageAssetSelect },
        linkedServices: { include: { service: { select: { id: true, name: true } } } },
        linkedProducts: { include: { product: { select: { id: true, name: true } } } },
        linkedServiceCategories: {
          include: { serviceCategory: { select: { id: true, name: true } } },
        },
        linkedProductCategories: {
          include: { productCategory: { select: { id: true, name: true } } },
        },
      },
    });
  }
}

export const offerRepository = new OfferRepository();
