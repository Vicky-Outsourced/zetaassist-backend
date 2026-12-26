import { evaluateProductOffering, evaluateServiceOffering } from "@/domain/store-pricing";
import { StoreQrInactiveError, StoreQrInvalidError } from "@/errors/app-error";
import { StoreStatus } from "@/generated/prisma/client";
import { getImageProcessor } from "@/integrations/images/imgproxy.adapter";
import { storeMembershipRepository } from "@/repositories/store-membership.repository";
import { storeRepository } from "@/repositories/store.repository";

export class StoreService {
  /**
   * Resolves a physical Store QR identifier for preview.
   * Supports both ACTIVE and TEMPORARILY_CLOSED Stores; rejects missing (404)
   * and DRAFT/INACTIVE (422) Stores with structured error codes.
   */
  async getQrPreview(qrIdentifier: string, customerId: string | null) {
    const store = await storeRepository.findByQrIdentifier(qrIdentifier);
    if (!store) {
      throw new StoreQrInvalidError();
    }
    if (store.status === StoreStatus.DRAFT || store.status === StoreStatus.INACTIVE) {
      throw new StoreQrInactiveError();
    }

    const connectedStoreIds = customerId
      ? await storeMembershipRepository.findActiveStoreIdsForCustomer(customerId)
      : new Set<string>();

    // In Store QR Preview, the server has resolved a valid Store QR code, so
    // this Store's own product offerings must use the Store offering price
    // without applying the 5% non-connected markup.
    const previewConnectedStoreIds = new Set(connectedStoreIds);
    previewConnectedStoreIds.add(store.id);

    const { productOfferings, serviceOfferings } =
      await storeRepository.listOfferingsForStorePreview(store.id);
    const imageProcessor = getImageProcessor();

    const categoryMap = new Map<string, { id: string; name: string }>();
    const products = [];

    for (const po of productOfferings) {
      categoryMap.set(po.product.category.id, {
        id: po.product.category.id,
        name: po.product.category.name,
      });

      const evaluated = evaluateProductOffering({
        candidate: {
          offeringId: po.id,
          storeId: store.id,
          storeCode: store.code,
          storeName: store.name,
          branchArea: store.branchArea,
          storeStatus: store.status,
          basePrice: po.basePrice.toString(),
          isAvailable: po.isAvailable,
          isActive: po.isActive,
        },
        productMrp: po.product.mrp !== null ? po.product.mrp.toString() : null,
        connectedStoreIds: previewConnectedStoreIds,
      });

      const firstImage = po.product.images[0]?.fileAsset ?? null;
      products.push({
        id: po.product.id,
        offeringId: po.id,
        categoryId: po.product.category.id,
        categoryName: po.product.category.name,
        name: po.product.name,
        unit: po.product.unit,
        customerPrice: evaluated ? evaluated.customerPrice : null,
        mrp: po.product.mrp !== null ? Number(po.product.mrp) : null,
        isAvailable: evaluated !== null,
        thumbnail: imageProcessor.toPublicImageDto(firstImage),
      });
    }

    const services = serviceOfferings.map((so) => {
      const evaluated = evaluateServiceOffering({
        candidate: {
          offeringId: so.id,
          storeId: store.id,
          storeCode: store.code,
          storeName: store.name,
          branchArea: store.branchArea,
          storeStatus: store.status,
          storePrice: so.storePrice.toString(),
          isAvailable: so.isAvailable,
          isActive: so.isActive,
        },
      });
      const firstImage = so.service.images[0]?.fileAsset ?? null;
      return {
        id: so.service.id,
        offeringId: so.id,
        categoryId: so.service.category.id,
        categoryName: so.service.category.name,
        name: so.service.name,
        storePrice: Number(so.storePrice),
        isAvailable: evaluated !== null,
        thumbnail: imageProcessor.toPublicImageDto(firstImage),
      };
    });

    return {
      store: {
        id: store.id,
        code: store.code,
        name: store.name,
        branchArea: store.branchArea,
        status: store.status,
        isConnected: connectedStoreIds.has(store.id),
      },
      categories: Array.from(categoryMap.values()),
      products,
      services,
    };
  }
}

export const storeService = new StoreService();
