import {
  BookingStatus,
  CancellationRequestStatus,
  FileVisibility,
  type Prisma,
} from "@/generated/prisma/client";
import { PAST_BOOKING_STATUSES, UPCOMING_BOOKING_STATUSES } from "@/domain/statuses";
import { type PrismaTransactionClient, prisma } from "@/repositories/prisma";

const bookingServiceInclude = {
  service: {
    select: {
      id: true,
      name: true,
      images: {
        where: { fileAsset: { visibility: FileVisibility.PUBLIC } },
        orderBy: { displayOrder: "asc" as const },
        take: 1,
        include: {
          fileAsset: {
            select: {
              id: true,
              storageKey: true,
              visibility: true,
              width: true,
              height: true,
            },
          },
        },
      },
    },
  },
  cancellationRequests: {
    orderBy: { createdAt: "desc" as const },
    take: 1,
  },
} as const;

export class BookingRepository {
  async create(
    data: {
      reference: string;
      customerId: string;
      serviceId: string;
      addressId: string;
      storeId?: string | null;
      storeServiceOfferingId?: string | null;
      storeNameSnapshot?: string | null;
      storeBranchSnapshot?: string | null;
      serviceNameSnapshot: string;
      serviceChargeSnapshot: Prisma.Decimal | string | number;
      preferredDate: Date;
      preferredTime: string | null;
      addressSnapshot: Prisma.InputJsonValue;
      latitude: Prisma.Decimal | string | number;
      longitude: Prisma.Decimal | string | number;
    },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.booking.create({
      data: {
        ...data,
        status: BookingStatus.PENDING_CONFIRMATION,
      },
      include: bookingServiceInclude,
    });
  }

  async listByCustomer(params: {
    customerId: string;
    status?: BookingStatus;
    group?: "upcoming" | "past";
    skip: number;
    take: number;
  }) {
    const statusFilter: Prisma.BookingWhereInput = params.status
      ? { status: params.status }
      : params.group === "upcoming"
        ? { status: { in: UPCOMING_BOOKING_STATUSES } }
        : params.group === "past"
          ? { status: { in: PAST_BOOKING_STATUSES } }
          : {};

    const where: Prisma.BookingWhereInput = {
      customerId: params.customerId,
      ...statusFilter,
    };

    const [items, total] = await Promise.all([
      prisma.booking.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: params.skip,
        take: params.take,
        include: bookingServiceInclude,
      }),
      prisma.booking.count({ where }),
    ]);

    return { items, total };
  }

  async findByIdAndCustomer(
    bookingId: string,
    customerId: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.booking.findFirst({
      where: {
        id: bookingId,
        customerId,
      },
      include: bookingServiceInclude,
    });
  }

  async findPendingCancellationRequest(
    bookingId: string,
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.bookingCancellationRequest.findFirst({
      where: {
        bookingId,
        status: CancellationRequestStatus.PENDING,
      },
    });
  }

  async createCancellationRequest(
    data: {
      bookingId: string;
      reason: string | null;
    },
    tx: PrismaTransactionClient | typeof prisma = prisma,
  ) {
    return tx.bookingCancellationRequest.create({
      data: {
        bookingId: data.bookingId,
        reason: data.reason,
        status: CancellationRequestStatus.PENDING,
      },
    });
  }

  async listCancellationRequestsForBooking(bookingId: string) {
    return prisma.bookingCancellationRequest.findMany({
      where: { bookingId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
  }
}

export const bookingRepository = new BookingRepository();
