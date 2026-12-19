import { APP_CONSTANTS } from "@/config/constants";
import {
  selectBestAndSortedServiceOffers,
  type EvaluatedServiceOffer,
} from "@/domain/store-pricing";
import { NotFoundError } from "@/errors/app-error";
import type { PublicImageDto } from "@/integrations/images/image-processor.interface";
import { getImageProcessor } from "@/integrations/images/imgproxy.adapter";
import { catalogueRepository } from "@/repositories/catalogue.repository";
import { storeRepository } from "@/repositories/store.repository";
import { buildPaginationMeta } from "@/utils/pagination";

export interface StoreServiceOfferOptionDto {
  offeringId: string;
  storeId: string;
  storeCode: string;
  storeName: string;
  branchArea: string;
  storePrice: number;
}

function toServiceOfferDto(offer: EvaluatedServiceOffer): StoreServiceOfferOptionDto {
  return {
    offeringId: offer.offeringId,
    storeId: offer.storeId,
    storeCode: offer.storeCode,
    storeName: offer.storeName,
    branchArea: offer.branchArea,
    storePrice: offer.storePrice,
  };
}

export interface ServiceCategoryDto {
  id: string;
  name: string;
  description: string | null;
  icon: string | null;
  image: PublicImageDto | null;
  displayOrder: number;
}

export interface ServiceSummaryDto {
  id: string;
  categoryId: string;
  categoryName: string;
  name: string;
  description: string;
  serviceCharge: number;
  currency: "INR";
  estimatedDuration: string | null;
  isFeatured: boolean;
  thumbnail: PublicImageDto | null;
  bestOffer: StoreServiceOfferOptionDto | null;
  offerCount: number;
}

export interface ServiceDetailDto {
  id: string;
  category: {
    id: string;
    name: string;
  };
  name: string;
  description: string;
  images: PublicImageDto[];
  serviceCharge: number;
  currency: "INR";
  estimatedDuration: string | null;
  inclusions: string[];
  requirements: string | null;
  isFeatured: boolean;
  isAvailable: boolean;
  additionalChargesNotice: string;
  bestOffer: StoreServiceOfferOptionDto | null;
  offerCount: number;
  offers: StoreServiceOfferOptionDto[];
}

export class ServiceCatalogueService {
  async listCategories(): Promise<ServiceCategoryDto[]> {
    const categories = await catalogueRepository.listActiveServiceCategories();
    const imageProcessor = getImageProcessor();

    return categories.map((cat) => ({
      id: cat.id,
      name: cat.name,
      description: cat.description,
      icon: cat.icon,
      image: imageProcessor.toPublicImageDto(cat.imageAsset),
      displayOrder: cat.displayOrder,
    }));
  }

  async listServices(params: {
    categoryId?: string;
    q?: string;
    featured?: boolean;
    page: number;
    limit: number;
  }) {
    const skip = (params.page - 1) * params.limit;
    const { items, total } = await catalogueRepository.listActiveServices({
      categoryId: params.categoryId,
      q: params.q,
      featured: params.featured,
      skip,
      take: params.limit,
    });

    const allOfferings = await storeRepository.listServiceOfferingsForServices(
      items.map((s) => s.id),
    );
    const offeringsByService = new Map<string, typeof allOfferings>();
    for (const off of allOfferings) {
      const list = offeringsByService.get(off.serviceId) ?? [];
      list.push(off);
      offeringsByService.set(off.serviceId, list);
    }

    const imageProcessor = getImageProcessor();
    const data: ServiceSummaryDto[] = items.map((service) => {
      const firstImage = service.images[0]?.fileAsset ?? null;
      const serviceOfferings = offeringsByService.get(service.id) ?? [];
      const { bestOffer, offers } = selectBestAndSortedServiceOffers({
        candidates: serviceOfferings.map((o) => ({
          offeringId: o.id,
          storeId: o.storeId,
          storeCode: o.store.code,
          storeName: o.store.name,
          branchArea: o.store.branchArea,
          storeStatus: o.store.status,
          storePrice: o.storePrice.toString(),
          isAvailable: o.isAvailable,
          isActive: o.isActive,
        })),
        serviceActive: service.isActive,
      });

      return {
        id: service.id,
        categoryId: service.category.id,
        categoryName: service.category.name,
        name: service.name,
        description: service.description,
        serviceCharge: bestOffer ? bestOffer.storePrice : Number(service.serviceCharge),
        currency: APP_CONSTANTS.CURRENCY,
        estimatedDuration: service.estimatedDuration,
        isFeatured: service.isFeatured,
        thumbnail: imageProcessor.toPublicImageDto(firstImage),
        bestOffer: bestOffer ? toServiceOfferDto(bestOffer) : null,
        offerCount: offers.length,
      };
    });

    return {
      items: data,
      pagination: buildPaginationMeta(params.page, params.limit, total),
    };
  }

  async getServiceById(serviceId: string): Promise<ServiceDetailDto> {
    const service = await catalogueRepository.findActiveServiceById(serviceId);
    if (!service) {
      throw new NotFoundError("Service not found");
    }

    const serviceOfferings = await storeRepository.listServiceOfferingsForService(service.id);
    const { bestOffer, offers } = selectBestAndSortedServiceOffers({
      candidates: serviceOfferings.map((o) => ({
        offeringId: o.id,
        storeId: o.storeId,
        storeCode: o.store.code,
        storeName: o.store.name,
        branchArea: o.store.branchArea,
        storeStatus: o.store.status,
        storePrice: o.storePrice.toString(),
        isAvailable: o.isAvailable,
        isActive: o.isActive,
      })),
      serviceActive: service.isActive,
    });

    const imageProcessor = getImageProcessor();
    const images = service.images
      .map((img) => imageProcessor.toPublicImageDto(img.fileAsset))
      .filter((img): img is PublicImageDto => img !== null);

    return {
      id: service.id,
      category: service.category,
      name: service.name,
      description: service.description,
      images,
      serviceCharge: bestOffer ? bestOffer.storePrice : Number(service.serviceCharge),
      currency: APP_CONSTANTS.CURRENCY,
      estimatedDuration: service.estimatedDuration,
      inclusions: service.inclusions,
      requirements: service.requirements,
      isFeatured: service.isFeatured,
      isAvailable: service.isActive,
      additionalChargesNotice:
        "Delivery and external expenses are additional and may be coordinated separately.",
      bestOffer: bestOffer ? toServiceOfferDto(bestOffer) : null,
      offerCount: offers.length,
      offers: offers.map(toServiceOfferDto),
    };
  }
}

export const serviceCatalogueService = new ServiceCatalogueService();
