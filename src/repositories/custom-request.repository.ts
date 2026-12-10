import {
  CancellationRequestStatus,
  CustomRequestStatus,
  type Prisma,
} from "@/generated/prisma/client";
import {
  ACTIVE_CUSTOM_REQUEST_STATUSES,
  PAST_CUSTOM_REQUEST_STATUSES,
} from "@/domain/statuses";
import { type PrismaTransactionClient, prisma } from "@/repositories/prisma";

const customRequestInclude = {
  cancellationRequests: {
    orderBy: { createdAt: "desc" },
    take: 1,
  },
} satisfies Prisma.CustomRequestInclude;

export class CustomRequestRepository {
  async create(
    data: {
      reference: string;
      customerId: string;
      addressId: string | null;
      description: string;
      preferredDate: Date;
      preferredTime: string | null;
      addressSnapshot: Prisma.InputJsonValue;
      latitude: Prisma.Decimal | string | number;
      longitude: Prisma.Decimal | string | number;
    },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.customRequest.create({
      data: {
        ...data,
        status: CustomRequestStatus.PENDING_CONFIRMATION,
      },
      include: customRequestInclude,
    });
  }

  async listByCustomer(params: {
    customerId: string;
    status?: CustomRequestStatus;
    group?: "active" | "past";
    skip: number;
    take: number;
  }) {
    const statusFilter: Prisma.CustomRequestWhereInput = params.status
      ? { status: params.status }
      : params.group === "active"
        ? { status: { in: ACTIVE_CUSTOM_REQUEST_STATUSES } }
        : params.group === "past"
          ? { status: { in: PAST_CUSTOM_REQUEST_STATUSES } }
          : {};

    const where: Prisma.CustomRequestWhereInput = {
      customerId: params.customerId,
      ...statusFilter,
    };

    const [items, total] = await Promise.all([
      prisma.customRequest.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: params.skip,
        take: params.take,
        include: customRequestInclude,
      }),
      prisma.customRequest.count({ where }),
    ]);

    return { items, total };
  }

  async findByIdAndCustomer(
    requestId: string,
    customerId: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.customRequest.findFirst({
      where: {
        id: requestId,
        customerId,
      },
      include: customRequestInclude,
    });
  }

  async findPendingCancellationRequest(
    customRequestId: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.customRequestCancellationRequest.findFirst({
      where: {
        customRequestId,
        status: CancellationRequestStatus.PENDING,
      },
    });
  }

  async createCancellationRequest(
    data: {
      customRequestId: string;
      reason: string | null;
    },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.customRequestCancellationRequest.create({
      data: {
        customRequestId: data.customRequestId,
        reason: data.reason,
        status: CancellationRequestStatus.PENDING,
      },
    });
  }
}

export const customRequestRepository = new CustomRequestRepository();
