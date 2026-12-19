import { APP_CONSTANTS } from "@/config/constants";
import {
  selectBestAndSortedProductOffers,
  type EvaluatedProductOffer,
} from "@/domain/store-pricing";
import { NotFoundError } from "@/errors/app-error";
import type { QuantityModel, RecurrenceFrequency } from "@/generated/prisma/client";
import type { PublicImageDto } from "@/integrations/images/image-processor.interface";
import { getImageProcessor } from "@/integrations/images/imgproxy.adapter";
import { catalogueRepository } from "@/repositories/catalogue.repository";
import { storeMembershipRepository } from "@/repositories/store-membership.repository";
import { storeRepository } from "@/repositories/store.repository";
import { buildPaginationMeta } from "@/utils/pagination";

export interface StoreProductOfferOptionDto {
  offeringId: string;
  storeId: string;
  storeCode: string;
  storeName: string;
  branchArea: string;
  customerPrice: number;
  mrp: number | null;
  isConnectedStore: boolean;
}

function toProductOfferDto(offer: EvaluatedProductOffer): StoreProductOfferOptionDto {
  return {
    offeringId: offer.offeringId,
    storeId: offer.storeId,
    storeCode: offer.storeCode,
    storeName: offer.storeName,
    branchArea: offer.branchArea,
    customerPrice: offer.customerPrice,
    mrp: offer.mrp,
    isConnectedStore: offer.isConnectedStore,
  };
}

export interface ProductCategoryDto {
  id: string;
  name: string;
  description: string | null;
  image: PublicImageDto | null;
  displayOrder: number;
}

export interface ProductSummaryDto {
  id: string;
  categoryId: string;
  categoryName: string;
  name: string;
  description: string;
  price: number;
  mrp: number | null;
  currency: "INR";
  unit: string;
  isAvailable: boolean;
  outOfStock: boolean;
  isPerishable: boolean;
  thumbnail: PublicImageDto | null;
  bestOffer: StoreProductOfferOptionDto | null;
  offerCount: number;
}

export interface ProductDetailDto {
  id: string;
  category: {
    id: string;
    name: string;
  };
  name: string;
  description: string;
  images: PublicImageDto[];
  price: number;
  mrp: number | null;
  currency: "INR";
  unit: string;
  isAvailable: boolean;
  outOfStock: boolean;
  isPerishable: boolean;
  quantityModel: QuantityModel;
  quantityIncrement: number;
  minimumQuantity: number;
  maximumQuantity: number | null;
  recurringEnabled: boolean;
  recurrenceOptions: RecurrenceFrequency[];
  bestOffer: StoreProductOfferOptionDto | null;
  offerCount: number;
  offers: StoreProductOfferOptionDto[];
}

export class ProductCatalogueService {
  async listCategories(limit?: number): Promise<ProductCategoryDto[]> {
    const categories = await catalogueRepository.listActiveProductCategoriesWithAvailableProducts(
      limit,
    );
    const imageProcessor = getImageProcessor();

    return categories.map((cat) => ({
      id: cat.id,
      name: cat.name,
      description: cat.description,
      image: imageProcessor.toPublicImageDto(cat.imageAsset),
      displayOrder: cat.displayOrder,
    }));
  }

  async getCategoryById(categoryId: string): Promise<ProductCategoryDto> {
    const cat = await catalogueRepository.findActiveProductCategoryById(categoryId);
    if (!cat) {
      throw new NotFoundError("Product category not found");
    }

    const imageProcessor = getImageProcessor();
    return {
      id: cat.id,
      name: cat.name,
      description: cat.description,
      image: imageProcessor.toPublicImageDto(cat.imageAsset),
      displayOrder: cat.displayOrder,
    };
  }

  async listProducts(params: {
    categoryId?: string;
    q?: string;
    sort?: "price_asc" | "price_desc";
    page: number;
    limit: number;
    customerId?: string | null;
  }) {
    const skip = (params.page - 1) * params.limit;
    const { items, total } = await catalogueRepository.listActiveProducts({
      categoryId: params.categoryId,
      q: params.q,
      sort: params.sort,
      skip,
      take: params.limit,
    });

    const [connectedStoreIds, allOfferings] = await Promise.all([
      params.customerId
        ? storeMembershipRepository.findActiveStoreIdsForCustomer(params.customerId)
        : Promise.resolve(new Set<string>()),
      storeRepository.listProductOfferingsForProducts(items.map((p) => p.id)),
    ]);

    const offeringsByProduct = new Map<string, typeof allOfferings>();
    for (const off of allOfferings) {
      const list = offeringsByProduct.get(off.productId) ?? [];
      list.push(off);
      offeringsByProduct.set(off.productId, list);
    }

    const imageProcessor = getImageProcessor();
    const data: ProductSummaryDto[] = items.map((product) => {
      const firstImage = product.images[0]?.fileAsset ?? null;
      const productOfferings = offeringsByProduct.get(product.id) ?? [];
      const mrp = product.mrp !== null ? Number(product.mrp) : null;

      const { bestOffer, offers } = selectBestAndSortedProductOffers({
        candidates: productOfferings.map((o) => ({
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

      const effectivePrice = bestOffer ? bestOffer.customerPrice : Number(product.price);
      return {
        id: product.id,
        categoryId: product.category.id,
        categoryName: product.category.name,
        name: product.name,
        description: product.description,
        price: effectivePrice,
        mrp,
        currency: APP_CONSTANTS.CURRENCY,
        unit: product.unit,
        isAvailable: product.isAvailable,
        outOfStock: !product.isAvailable,
        isPerishable: product.isPerishable,
        thumbnail: imageProcessor.toPublicImageDto(firstImage),
        bestOffer: bestOffer ? toProductOfferDto(bestOffer) : null,
        offerCount: offers.length,
      };
    });

    return {
      items: data,
      pagination: buildPaginationMeta(params.page, params.limit, total),
    };
  }

  async getProductById(
    productId: string,
    customerId?: string | null,
  ): Promise<ProductDetailDto> {
    const product = await catalogueRepository.findActiveProductById(productId);
    if (!product) {
      throw new NotFoundError("Product not found");
    }

    const [connectedStoreIds, productOfferings] = await Promise.all([
      customerId
        ? storeMembershipRepository.findActiveStoreIdsForCustomer(customerId)
        : Promise.resolve(new Set<string>()),
      storeRepository.listProductOfferingsForProduct(product.id),
    ]);

    const { bestOffer, offers } = selectBestAndSortedProductOffers({
      candidates: productOfferings.map((o) => ({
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

    const imageProcessor = getImageProcessor();
    const images = product.images
      .map((img) => imageProcessor.toPublicImageDto(img.fileAsset))
      .filter((img): img is PublicImageDto => img !== null);

    const mrp = product.mrp !== null ? Number(product.mrp) : null;
    const effectivePrice = bestOffer ? bestOffer.customerPrice : Number(product.price);

    return {
      id: product.id,
      category: product.category,
      name: product.name,
      description: product.description,
      images,
      price: effectivePrice,
      mrp,
      currency: APP_CONSTANTS.CURRENCY,
      unit: product.unit,
      isAvailable: product.isAvailable,
      outOfStock: !product.isAvailable,
      isPerishable: product.isPerishable,
      quantityModel: product.quantityModel,
      quantityIncrement: Number(product.quantityIncrement),
      minimumQuantity: Number(product.minimumQuantity),
      maximumQuantity: product.maximumQuantity !== null ? Number(product.maximumQuantity) : null,
      recurringEnabled: product.recurringEnabled,
      recurrenceOptions: product.recurrenceOptions,
      bestOffer: bestOffer ? toProductOfferDto(bestOffer) : null,
      offerCount: offers.length,
      offers: offers.map(toProductOfferDto),
    };
  }
}

export const productCatalogueService = new ProductCatalogueService();
