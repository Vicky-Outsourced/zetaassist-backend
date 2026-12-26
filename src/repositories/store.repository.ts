import { StoreStatus } from "@/generated/prisma/client";
import { type PrismaTransactionClient, prisma } from "@/repositories/prisma";

export class StoreRepository {
  async findById(storeId: string, tx: PrismaTransactionClient = prisma) {
    return tx.store.findUnique({ where: { id: storeId } });
  }

  async findByCode(code: string, tx: PrismaTransactionClient = prisma) {
    return tx.store.findUnique({ where: { code } });
  }

  async findByQrIdentifier(qrIdentifier: string, tx: PrismaTransactionClient = prisma) {
    const trimmed = qrIdentifier.trim();
    if (!trimmed) return null;
    return tx.store.findUnique({ where: { qrIdentifier: trimmed } });
  }

  async listAll(tx: PrismaTransactionClient = prisma) {
    return tx.store.findMany({ orderBy: [{ code: "asc" }, { id: "asc" }] });
  }

  async create(
    data: {
      code: string;
      name: string;
      branchArea: string;
      qrIdentifier?: string | null;
      status: StoreStatus;
    },
    tx: PrismaTransactionClient = prisma,
  ) {
    return tx.store.create({ data });
  }

  async update(
    storeId: string,
    data: {
      name?: string;
      branchArea?: string;
      qrIdentifier?: string | null;
      status?: StoreStatus;
    },
    tx: PrismaTransactionClient = prisma,
  ) {
    return tx.store.update({ where: { id: storeId }, data });
  }

  async upsertProductOffering(
    data: {
      storeId: string;
      productId: string;
      basePrice: string;
      isAvailable: boolean;
      isActive: boolean;
    },
    tx: PrismaTransactionClient = prisma,
  ) {
    return tx.storeProductOffering.upsert({
      where: {
        storeId_productId: {
          storeId: data.storeId,
          productId: data.productId,
        },
      },
      create: {
        storeId: data.storeId,
        productId: data.productId,
        basePrice: data.basePrice,
        isAvailable: data.isAvailable,
        isActive: data.isActive,
      },
      update: {
        basePrice: data.basePrice,
        isAvailable: data.isAvailable,
        isActive: data.isActive,
      },
      include: { store: true, product: true },
    });
  }

  async upsertServiceOffering(
    data: {
      storeId: string;
      serviceId: string;
      storePrice: string;
      isAvailable: boolean;
      isActive: boolean;
    },
    tx: PrismaTransactionClient = prisma,
  ) {
    return tx.storeServiceOffering.upsert({
      where: {
        storeId_serviceId: {
          storeId: data.storeId,
          serviceId: data.serviceId,
        },
      },
      create: {
        storeId: data.storeId,
        serviceId: data.serviceId,
        storePrice: data.storePrice,
        isAvailable: data.isAvailable,
        isActive: data.isActive,
      },
      update: {
        storePrice: data.storePrice,
        isAvailable: data.isAvailable,
        isActive: data.isActive,
      },
      include: { store: true, service: true },
    });
  }

  async findProductOfferingById(offeringId: string, tx: PrismaTransactionClient = prisma) {
    return tx.storeProductOffering.findUnique({
      where: { id: offeringId },
      include: {
        store: true,
        product: { include: { category: true } },
      },
    });
  }

  async findServiceOfferingById(offeringId: string, tx: PrismaTransactionClient = prisma) {
    return tx.storeServiceOffering.findUnique({
      where: { id: offeringId },
      include: {
        store: true,
        service: { include: { category: true } },
      },
    });
  }

  async listProductOfferingsForProduct(productId: string, tx: PrismaTransactionClient = prisma) {
    return tx.storeProductOffering.findMany({
      where: {
        productId,
        isActive: true,
        isAvailable: true,
        store: { status: StoreStatus.ACTIVE },
      },
      include: { store: true },
    });
  }

  async listProductOfferingsForProducts(
    productIds: readonly string[],
    tx: PrismaTransactionClient = prisma,
  ) {
    if (productIds.length === 0) return [];
    return tx.storeProductOffering.findMany({
      where: {
        productId: { in: [...productIds] },
        isActive: true,
        isAvailable: true,
        store: { status: StoreStatus.ACTIVE },
      },
      include: { store: true },
    });
  }

  async listServiceOfferingsForService(serviceId: string, tx: PrismaTransactionClient = prisma) {
    return tx.storeServiceOffering.findMany({
      where: {
        serviceId,
        isActive: true,
        isAvailable: true,
        store: { status: StoreStatus.ACTIVE },
      },
      include: { store: true },
    });
  }

  async listServiceOfferingsForServices(
    serviceIds: readonly string[],
    tx: PrismaTransactionClient = prisma,
  ) {
    if (serviceIds.length === 0) return [];
    return tx.storeServiceOffering.findMany({
      where: {
        serviceId: { in: [...serviceIds] },
        isActive: true,
        isAvailable: true,
        store: { status: StoreStatus.ACTIVE },
      },
      include: { store: true },
    });
  }

  async listOfferingsForStorePreview(storeId: string, tx: PrismaTransactionClient = prisma) {
    const [productOfferings, serviceOfferings] = await Promise.all([
      tx.storeProductOffering.findMany({
        where: {
          storeId,
          isActive: true,
          product: { isActive: true, category: { isActive: true } },
        },
        include: {
          product: {
            include: {
              category: true,
              images: {
                orderBy: { displayOrder: "asc" },
                take: 1,
                include: { fileAsset: true },
              },
            },
          },
        },
        orderBy: { product: { name: "asc" } },
      }),
      tx.storeServiceOffering.findMany({
        where: {
          storeId,
          isActive: true,
          service: { isActive: true, category: { isActive: true } },
        },
        include: {
          service: {
            include: {
              category: true,
              images: {
                orderBy: { displayOrder: "asc" },
                take: 1,
                include: { fileAsset: true },
              },
            },
          },
        },
        orderBy: { service: { name: "asc" } },
      }),
    ]);

    return { productOfferings, serviceOfferings };
  }
}

export const storeRepository = new StoreRepository();
