import { offerService } from "@/services/offer.service";
import {
  type ProductSummaryDto,
  productCatalogueService,
} from "@/services/product-catalogue.service";
import {
  type ServiceSummaryDto,
  serviceCatalogueService,
} from "@/services/service-catalogue.service";
import { buildPaginationMeta } from "@/utils/pagination";

export type SearchResultItem =
  | ({ kind: "service" } & ServiceSummaryDto)
  | ({ kind: "product" } & ProductSummaryDto);

export class DiscoveryService {
  async getHome(location?: { latitude: number; longitude: number }) {
    const [banners, serviceCategories, popularServicesResult, productCategories] = await Promise.all([
      offerService.listActiveBanners(),
      serviceCatalogueService.listCategories(),
      serviceCatalogueService.listServices({
        page: 1,
        limit: 10,
      }),
      productCatalogueService.listCategories(10),
    ]);

    return {
      locationContext: location ?? null,
      banners,
      serviceCategories,
      popularServices: popularServicesResult.items,
      productCategories,
      getAnythingDone: {
        enabled: true,
        title: "Get Anything Done",
        description:
          "Need assistance outside our predefined services? Submit a custom request and our team will coordinate with you.",
      },
    };
  }

  async search(params: {
    q: string;
    type: "all" | "service" | "product";
    page: number;
    limit: number;
  }) {
    if (params.type === "service") {
      const res = await serviceCatalogueService.listServices({
        q: params.q,
        page: params.page,
        limit: params.limit,
      });
      const items: SearchResultItem[] = res.items.map((item) => ({
        kind: "service",
        ...item,
      }));
      return { items, pagination: res.pagination };
    }

    if (params.type === "product") {
      const res = await productCatalogueService.listProducts({
        q: params.q,
        page: params.page,
        limit: params.limit,
      });
      const items: SearchResultItem[] = res.items.map((item) => ({
        kind: "product",
        ...item,
      }));
      return { items, pagination: res.pagination };
    }

    const fetchWindow = params.page * params.limit;
    const [servicesRes, productsRes] = await Promise.all([
      serviceCatalogueService.listServices({ q: params.q, page: 1, limit: fetchWindow }),
      productCatalogueService.listProducts({ q: params.q, page: 1, limit: fetchWindow }),
    ]);

    const combined: SearchResultItem[] = [
      ...servicesRes.items.map((item): SearchResultItem => ({ kind: "service", ...item })),
      ...productsRes.items.map((item): SearchResultItem => ({ kind: "product", ...item })),
    ];

    const total = servicesRes.pagination.total + productsRes.pagination.total;
    const start = (params.page - 1) * params.limit;
    const pagedItems = combined.slice(start, start + params.limit);

    return {
      items: pagedItems,
      pagination: buildPaginationMeta(params.page, params.limit, total),
    };
  }
}

export const discoveryService = new DiscoveryService();
