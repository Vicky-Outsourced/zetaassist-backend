import { NotFoundError } from "@/errors/app-error";
import type { FaqCategory } from "@/generated/prisma/client";
import { supportRepository } from "@/repositories/support.repository";
import { buildPaginationMeta } from "@/utils/pagination";

export interface SupportConfigDto {
  phoneNumber: string;
  whatsappNumber: string;
  supportHours: string;
  channels: ["phone", "whatsapp"];
  updatedAt: string;
}

export interface FaqDto {
  id: string;
  category: FaqCategory;
  question: string;
  answer: string;
  displayOrder: number;
}

export class SupportService {
  async getSupportConfig(): Promise<SupportConfigDto> {
    const config = await supportRepository.getGlobalConfiguration();
    if (!config) {
      throw new NotFoundError("Support configuration not found");
    }

    return {
      phoneNumber: config.phoneNumber,
      whatsappNumber: config.whatsappNumber,
      supportHours: config.supportHours,
      channels: ["phone", "whatsapp"],
      updatedAt: config.updatedAt.toISOString(),
    };
  }

  async listFaqs(params: {
    category?: FaqCategory;
    q?: string;
    page: number;
    limit: number;
  }) {
    const skip = (params.page - 1) * params.limit;
    const { items, total } = await supportRepository.listActiveFaqs({
      category: params.category,
      q: params.q,
      skip,
      take: params.limit,
    });

    const data: FaqDto[] = items.map((faq) => ({
      id: faq.id,
      category: faq.category,
      question: faq.question,
      answer: faq.answer,
      displayOrder: faq.displayOrder,
    }));

    return {
      items: data,
      pagination: buildPaginationMeta(params.page, params.limit, total),
    };
  }

  async getFaqById(faqId: string): Promise<FaqDto> {
    const faq = await supportRepository.findActiveFaqById(faqId);
    if (!faq) {
      throw new NotFoundError("FAQ not found");
    }

    return {
      id: faq.id,
      category: faq.category,
      question: faq.question,
      answer: faq.answer,
      displayOrder: faq.displayOrder,
    };
  }
}

export const supportService = new SupportService();
