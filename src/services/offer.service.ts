import { NotFoundError } from "@/errors/app-error";
import type { PublicImageDto } from "@/integrations/images/image-processor.interface";
import { getImageProcessor } from "@/integrations/images/imgproxy.adapter";
import { offerRepository } from "@/repositories/offer.repository";
import { buildPaginationMeta } from "@/utils/pagination";

export interface BannerTargetDto {
  type: "service" | "product" | "service_category" | "product_category" | "offer";
  id: string;
}

export interface PromotionalBannerDto {
  id: string;
  title: string;
  description: string | null;
  image: PublicImageDto | null;
  ctaLabel: string | null;
  target: BannerTargetDto | null;
  displayOrder: number;
}

export interface OfferSummaryDto {
  id: string;
  title: string;
  description: string;
  image: PublicImageDto | null;
  startDate: string;
  endDate: string;
  linkedServices: Array<{ id: string; name: string }>;
  linkedProducts: Array<{ id: string; name: string }>;
  linkedServiceCategories: Array<{ id: string; name: string }>;
  linkedProductCategories: Array<{ id: string; name: string }>;
}

export interface OfferDetailDto extends OfferSummaryDto {
  terms: string | null;
  eligibility: string | null;
  applicationNote: string;
}

function resolveBannerTarget(banner: {
  serviceId: string | null;
  productId: string | null;
  serviceCategoryId: string | null;
  productCategoryId: string | null;
  offerId: string | null;
}): BannerTargetDto | null {
  if (banner.serviceId) return { type: "service", id: banner.serviceId };
  if (banner.productId) return { type: "product", id: banner.productId };
  if (banner.serviceCategoryId) return { type: "service_category", id: banner.serviceCategoryId };
  if (banner.productCategoryId) return { type: "product_category", id: banner.productCategoryId };
  if (banner.offerId) return { type: "offer", id: banner.offerId };
  return null;
}

export class OfferService {
  async listActiveBanners(): Promise<PromotionalBannerDto[]> {
    const banners = await offerRepository.listActiveBanners(new Date());
    const imageProcessor = getImageProcessor();

    return banners.map((banner) => ({
      id: banner.id,
      title: banner.title,
      description: banner.description,
      image: imageProcessor.toPublicImageDto(banner.imageAsset),
      ctaLabel: banner.ctaLabel,
      target: resolveBannerTarget(banner),
      displayOrder: banner.displayOrder,
    }));
  }

  async listValidOffers(params: { page: number; limit: number }) {
    const skip = (params.page - 1) * params.limit;
    const { items, total } = await offerRepository.listValidOffers({
      now: new Date(),
      skip,
      take: params.limit,
    });

    const imageProcessor = getImageProcessor();
    const data: OfferSummaryDto[] = items.map((offer) => ({
      id: offer.id,
      title: offer.title,
      description: offer.description,
      image: imageProcessor.toPublicImageDto(offer.imageAsset),
      startDate: offer.startDate.toISOString(),
      endDate: offer.endDate.toISOString(),
      linkedServices: offer.linkedServices.map((s) => s.service),
      linkedProducts: offer.linkedProducts.map((p) => p.product),
      linkedServiceCategories: offer.linkedServiceCategories.map((c) => c.serviceCategory),
      linkedProductCategories: offer.linkedProductCategories.map((c) => c.productCategory),
    }));

    return {
      items: data,
      pagination: buildPaginationMeta(params.page, params.limit, total),
    };
  }

  async getValidOfferById(offerId: string): Promise<OfferDetailDto> {
    const offer = await offerRepository.findValidOfferById(offerId, new Date());
    if (!offer) {
      throw new NotFoundError("Offer not found");
    }

    const imageProcessor = getImageProcessor();
    return {
      id: offer.id,
      title: offer.title,
      description: offer.description,
      image: imageProcessor.toPublicImageDto(offer.imageAsset),
      startDate: offer.startDate.toISOString(),
      endDate: offer.endDate.toISOString(),
      terms: offer.terms,
      eligibility: offer.eligibility,
      linkedServices: offer.linkedServices.map((s) => s.service),
      linkedProducts: offer.linkedProducts.map((p) => p.product),
      linkedServiceCategories: offer.linkedServiceCategories.map((c) => c.serviceCategory),
      linkedProductCategories: offer.linkedProductCategories.map((c) => c.productCategory),
      applicationNote:
        "Offers are applied manually by the ZetaAssist team during booking or purchase confirmation.",
    };
  }
}

export const offerService = new OfferService();
