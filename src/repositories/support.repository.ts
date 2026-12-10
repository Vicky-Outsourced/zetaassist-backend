import type { FaqCategory, Prisma } from "@/generated/prisma/client";
import { prisma } from "@/repositories/prisma";

export class SupportRepository {
  async getGlobalConfiguration() {
    return prisma.supportConfiguration.findUnique({
      where: { singletonKey: "GLOBAL" },
    });
  }

  async listActiveFaqs(params: {
    category?: FaqCategory;
    q?: string;
    skip: number;
    take: number;
  }) {
    const where: Prisma.FAQWhereInput = {
      isActive: true,
      ...(params.category ? { category: params.category } : {}),
      ...(params.q
        ? {
            OR: [
              { question: { contains: params.q, mode: "insensitive" } },
              { answer: { contains: params.q, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.fAQ.findMany({
        where,
        orderBy: [{ category: "asc" }, { displayOrder: "asc" }],
        skip: params.skip,
        take: params.take,
      }),
      prisma.fAQ.count({ where }),
    ]);

    return { items, total };
  }

  async findActiveFaqById(faqId: string) {
    return prisma.fAQ.findFirst({
      where: {
        id: faqId,
        isActive: true,
      },
    });
  }
}

export const supportRepository = new SupportRepository();
