import type { Prisma } from "@/generated/prisma/client";
import { FileVisibility } from "@/generated/prisma/client";
import { prisma } from "@/repositories/prisma";

const publicImageAssetSelect = {
  id: true,
  storageKey: true,
  visibility: true,
  width: true,
  height: true,
} as const;

export class CatalogueRepository {
  async listActiveServiceCategories() {
    return prisma.serviceCategory.findMany({
      where: { isActive: true },
      orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
      include: {
        imageAsset: { select: publicImageAssetSelect },
      },
    });
  }

  async listActiveServices(params: {
    categoryId?: string;
    q?: string;
    featured?: boolean;
    skip: number;
    take: number;
  }) {
    const where: Prisma.ServiceWhereInput = {
      isActive: true,
      category: { isActive: true },
      ...(params.categoryId ? { categoryId: params.categoryId } : {}),
      ...(params.featured !== undefined ? { isFeatured: params.featured } : {}),
      ...(params.q
        ? {
            OR: [
              { name: { contains: params.q, mode: "insensitive" } },
              { description: { contains: params.q, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.service.findMany({
        where,
        orderBy: [{ isFeatured: "desc" }, { name: "asc" }],
        skip: params.skip,
        take: params.take,
        include: {
          category: { select: { id: true, name: true } },
          images: {
            where: { fileAsset: { visibility: FileVisibility.PUBLIC } },
            orderBy: { displayOrder: "asc" },
            include: { fileAsset: { select: publicImageAssetSelect } },
          },
        },
      }),
      prisma.service.count({ where }),
    ]);

    return { items, total };
  }

  async findActiveServiceById(serviceId: string) {
    return prisma.service.findFirst({
      where: {
        id: serviceId,
        isActive: true,
        category: { isActive: true },
      },
      include: {
        category: { select: { id: true, name: true } },
        images: {
          where: { fileAsset: { visibility: FileVisibility.PUBLIC } },
          orderBy: { displayOrder: "asc" },
          include: { fileAsset: { select: publicImageAssetSelect } },
        },
      },
    });
  }

  async listActiveProductCategoriesWithAvailableProducts(limit?: number) {
    return prisma.productCategory.findMany({
      where: {
        isActive: true,
        products: {
          some: {
            isActive: true,
            isAvailable: true,
          },
        },
      },
      orderBy: [{ displayOrder: "asc" }, { name: "asc" }],
      ...(limit !== undefined ? { take: limit } : {}),
      include: {
        imageAsset: { select: publicImageAssetSelect },
      },
    });
  }

  async findActiveProductCategoryById(categoryId: string) {
    return prisma.productCategory.findFirst({
      where: {
        id: categoryId,
        isActive: true,
      },
      include: {
        imageAsset: { select: publicImageAssetSelect },
      },
    });
  }

  async listActiveProducts(params: {
    categoryId?: string;
    q?: string;
    sort?: "price_asc" | "price_desc";
    skip: number;
    take: number;
  }) {
    const where: Prisma.ProductWhereInput = {
      isActive: true,
      category: { isActive: true },
      ...(params.categoryId ? { categoryId: params.categoryId } : {}),
      ...(params.q
        ? {
            OR: [
              { name: { contains: params.q, mode: "insensitive" } },
              { description: { contains: params.q, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const orderBy: Prisma.ProductOrderByWithRelationInput[] =
      params.sort === "price_asc"
        ? [{ price: "asc" }, { name: "asc" }]
        : params.sort === "price_desc"
          ? [{ price: "desc" }, { name: "asc" }]
          : [{ isAvailable: "desc" }, { name: "asc" }];

    const [items, total] = await Promise.all([
      prisma.product.findMany({
        where,
        orderBy,
        skip: params.skip,
        take: params.take,
        include: {
          category: { select: { id: true, name: true } },
          images: {
            where: { fileAsset: { visibility: FileVisibility.PUBLIC } },
            orderBy: { displayOrder: "asc" },
            include: { fileAsset: { select: publicImageAssetSelect } },
          },
        },
      }),
      prisma.product.count({ where }),
    ]);

    return { items, total };
  }

  async findActiveProductById(productId: string) {
    return prisma.product.findFirst({
      where: {
        id: productId,
        isActive: true,
        category: { isActive: true },
      },
      include: {
        category: { select: { id: true, name: true } },
        images: {
          where: { fileAsset: { visibility: FileVisibility.PUBLIC } },
          orderBy: { displayOrder: "asc" },
          include: { fileAsset: { select: publicImageAssetSelect } },
        },
      },
    });
  }
}

export const catalogueRepository = new CatalogueRepository();
