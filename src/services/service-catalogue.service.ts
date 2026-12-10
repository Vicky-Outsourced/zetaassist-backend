import { APP_CONSTANTS } from "@/config/constants";
import { NotFoundError } from "@/errors/app-error";
import type { PublicImageDto } from "@/integrations/images/image-processor.interface";
import { getImageProcessor } from "@/integrations/images/imgproxy.adapter";
import { catalogueRepository } from "@/repositories/catalogue.repository";
import { buildPaginationMeta } from "@/utils/pagination";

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

    const imageProcessor = getImageProcessor();
    const data: ServiceSummaryDto[] = items.map((service) => {
      const firstImage = service.images[0]?.fileAsset ?? null;
      return {
        id: service.id,
        categoryId: service.category.id,
        categoryName: service.category.name,
        name: service.name,
        description: service.description,
        serviceCharge: Number(service.serviceCharge),
        currency: APP_CONSTANTS.CURRENCY,
        estimatedDuration: service.estimatedDuration,
        isFeatured: service.isFeatured,
        thumbnail: imageProcessor.toPublicImageDto(firstImage),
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
      serviceCharge: Number(service.serviceCharge),
      currency: APP_CONSTANTS.CURRENCY,
      estimatedDuration: service.estimatedDuration,
      inclusions: service.inclusions,
      requirements: service.requirements,
      isFeatured: service.isFeatured,
      isAvailable: service.isActive,
      additionalChargesNotice:
        "Delivery and external expenses are additional and may be coordinated separately.",
    };
  }
}

export const serviceCatalogueService = new ServiceCatalogueService();
