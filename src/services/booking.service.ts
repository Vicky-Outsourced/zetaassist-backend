import { APP_CONSTANTS } from "@/config/constants";
import { buildAddressSnapshot } from "@/domain/snapshots";
import {
  evaluateServiceOffering,
  selectBestAndSortedServiceOffers,
} from "@/domain/store-pricing";
import { isBookingCancellable } from "@/domain/statuses";
import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
} from "@/errors/app-error";
import {
  type BookingCancellationRequest,
  type BookingStatus,
  type CancellationRequestStatus,
  NotificationType,
  Prisma,
} from "@/generated/prisma/client";
import type { PublicImageDto } from "@/integrations/images/image-processor.interface";
import { getImageProcessor } from "@/integrations/images/imgproxy.adapter";
import { addressRepository } from "@/repositories/address.repository";
import { bookingRepository } from "@/repositories/booking.repository";
import { catalogueRepository } from "@/repositories/catalogue.repository";
import { customerRepository } from "@/repositories/customer.repository";
import { prisma } from "@/repositories/prisma";
import { storeRepository } from "@/repositories/store.repository";
import { notificationService } from "@/services/notification.service";
import { buildPaginationMeta } from "@/utils/pagination";
import { generateUniqueReference } from "@/utils/reference-generator";
import {
  parseAndValidateFutureOrTodayIstDate,
  validateOptionalBookingTimeInIst,
} from "@/utils/timezone";
import type {
  CreateBookingInput,
  CreateCancellationRequestInput,
  ListBookingsQuery,
} from "@/validations/booking.schema";

export interface BookingCancellationRequestDto {
  id: string;
  bookingId: string;
  reason: string | null;
  status: CancellationRequestStatus;
  createdAt: string;
  reviewedAt: string | null;
}

export interface BookingDto {
  id: string;
  reference: string;
  serviceId: string;
  serviceName: string;
  storeId: string | null;
  storeName: string | null;
  storeBranch: string | null;
  serviceCharge: number;
  currency: "INR";
  serviceImage: PublicImageDto | null;
  preferredDate: string;
  preferredTime: string | null;
  addressSnapshot: unknown;
  latitude: number;
  longitude: number;
  status: BookingStatus;
  cancellationRequest: BookingCancellationRequestDto | null;
  createdAt: string;
  updatedAt: string;
}

function toCancellationDto(req: BookingCancellationRequest): BookingCancellationRequestDto {
  return {
    id: req.id,
    bookingId: req.bookingId,
    reason: req.reason,
    status: req.status,
    createdAt: req.createdAt.toISOString(),
    reviewedAt: req.reviewedAt ? req.reviewedAt.toISOString() : null,
  };
}

function toBookingDto(
  booking: NonNullable<Awaited<ReturnType<typeof bookingRepository.findByIdAndCustomer>>>,
): BookingDto {
  const imageProcessor = getImageProcessor();
  const firstImage = booking.service.images[0]?.fileAsset ?? null;
  const latestCancellation = booking.cancellationRequests[0] ?? null;

  return {
    id: booking.id,
    reference: booking.reference,
    serviceId: booking.serviceId,
    serviceName: booking.serviceNameSnapshot,
    storeId: booking.storeId,
    storeName: booking.storeNameSnapshot,
    storeBranch: booking.storeBranchSnapshot,
    serviceCharge: Number(booking.serviceChargeSnapshot),
    currency: APP_CONSTANTS.CURRENCY,
    serviceImage: imageProcessor.toPublicImageDto(firstImage),
    preferredDate: booking.preferredDate.toISOString().slice(0, 10),
    preferredTime: booking.preferredTime,
    addressSnapshot: booking.addressSnapshot,
    latitude: Number(booking.latitude),
    longitude: Number(booking.longitude),
    status: booking.status,
    cancellationRequest: latestCancellation ? toCancellationDto(latestCancellation) : null,
    createdAt: booking.createdAt.toISOString(),
    updatedAt: booking.updatedAt.toISOString(),
  };
}

export class BookingService {
  async createBooking(customerId: string, input: CreateBookingInput): Promise<BookingDto> {
    const now = new Date();
    const preferredDate = parseAndValidateFutureOrTodayIstDate(input.preferredDate, now);
    const preferredTime = validateOptionalBookingTimeInIst(
      input.preferredDate,
      input.preferredTime,
      now,
    );

    // Verify customer has mobile number before first booking
    const customer = await customerRepository.findActiveById(customerId);
    if (!customer) {
      throw new NotFoundError("Customer account not found");
    }
    if (!customer.mobile || customer.mobile.trim() === "") {
      throw new BusinessRuleError("Mobile number is required before submitting a booking");
    }

    // Verify active service
    const service = await catalogueRepository.findActiveServiceById(input.serviceId);
    if (!service) {
      throw new NotFoundError("Service not found or inactive");
    }

    const createdBooking = await prisma.$transaction(async (tx) => {
      // Verify address ownership inside transaction
      const address = await addressRepository.findByIdAndCustomer(input.addressId, customerId, tx);
      if (!address) {
        throw new NotFoundError("Address not found");
      }

      let resolvedStoreId: string | null = null;
      let resolvedOfferingId: string | null = null;
      let resolvedStoreName: string | null = null;
      let resolvedStoreBranch: string | null = null;
      let resolvedCharge: string | typeof service.serviceCharge = service.serviceCharge;

      if (input.storeServiceOfferingId) {
        const offering = await storeRepository.findServiceOfferingById(
          input.storeServiceOfferingId,
          tx,
        );
        if (!offering || offering.serviceId !== service.id) {
          throw new ConflictError(
            "Selected Store service offering is invalid. Please refresh and select another option.",
          );
        }
        const evaluated = evaluateServiceOffering({
          candidate: {
            offeringId: offering.id,
            storeId: offering.storeId,
            storeCode: offering.store.code,
            storeName: offering.store.name,
            branchArea: offering.store.branchArea,
            storeStatus: offering.store.status,
            storePrice: offering.storePrice.toString(),
            isAvailable: offering.isAvailable,
            isActive: offering.isActive,
          },
          serviceActive: service.isActive,
        });
        if (!evaluated) {
          throw new ConflictError(
            "Selected Store service offering is no longer available. Please refresh and select another Store.",
          );
        }
        resolvedStoreId = evaluated.storeId;
        resolvedOfferingId = evaluated.offeringId;
        resolvedStoreName = evaluated.storeName;
        resolvedStoreBranch = evaluated.branchArea;
        resolvedCharge = evaluated.storePriceFormatted;
      } else {
        const offerings = await storeRepository.listServiceOfferingsForService(service.id, tx);
        if (offerings.length > 0) {
          const { bestOffer } = selectBestAndSortedServiceOffers({
            candidates: offerings.map((o) => ({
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
          if (!bestOffer) {
            throw new BusinessRuleError("No eligible Store service offering is currently available");
          }
          resolvedStoreId = bestOffer.storeId;
          resolvedOfferingId = bestOffer.offeringId;
          resolvedStoreName = bestOffer.storeName;
          resolvedStoreBranch = bestOffer.branchArea;
          resolvedCharge = bestOffer.storePriceFormatted;
        }
      }

      const reference = await generateUniqueReference("ZA-BK", tx, now);
      const addressSnapshot = buildAddressSnapshot(address);

      const booking = await bookingRepository.create(
        {
          reference,
          customerId,
          serviceId: service.id,
          addressId: address.id,
          storeId: resolvedStoreId,
          storeServiceOfferingId: resolvedOfferingId,
          storeNameSnapshot: resolvedStoreName,
          storeBranchSnapshot: resolvedStoreBranch,
          serviceNameSnapshot: service.name,
          serviceChargeSnapshot: resolvedCharge,
          preferredDate,
          preferredTime,
          addressSnapshot: addressSnapshot as unknown as Prisma.InputJsonValue,
          latitude: address.latitude,
          longitude: address.longitude,
        },
        tx,
      );

      await notificationService.notifyBookingEvent(
        {
          customerId,
          bookingId: booking.id,
          reference: booking.reference,
          type: NotificationType.BOOKING_SUBMITTED,
        },
        tx,
      );

      return booking;
    });

    return toBookingDto(createdBooking);
  }

  async listBookings(customerId: string, query: ListBookingsQuery) {
    const skip = (query.page - 1) * query.limit;
    const { items, total } = await bookingRepository.listByCustomer({
      customerId,
      status: query.status,
      group: query.group,
      skip,
      take: query.limit,
    });

    return {
      items: items.map(toBookingDto),
      pagination: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async getBookingById(customerId: string, bookingId: string): Promise<BookingDto> {
    const booking = await bookingRepository.findByIdAndCustomer(bookingId, customerId);
    if (!booking) {
      throw new NotFoundError("Booking not found");
    }
    return toBookingDto(booking);
  }

  async createCancellationRequest(
    customerId: string,
    bookingId: string,
    input: CreateCancellationRequestInput,
  ): Promise<BookingCancellationRequestDto> {
    try {
      const created = await prisma.$transaction(async (tx) => {
        const booking = await bookingRepository.findByIdAndCustomer(bookingId, customerId, tx);
        if (!booking) {
          throw new NotFoundError("Booking not found");
        }

        if (!isBookingCancellable(booking.status)) {
          throw new ConflictError("Booking cannot be cancelled in its current status");
        }

        const existingPending = await bookingRepository.findPendingCancellationRequest(booking.id, tx);
        if (existingPending) {
          throw new ConflictError("A pending cancellation request already exists for this booking");
        }

        return bookingRepository.createCancellationRequest(
          {
            bookingId: booking.id,
            reason: input.reason ?? null,
          },
          tx,
        );
      });

      return toCancellationDto(created);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictError("A pending cancellation request already exists for this booking");
      }
      throw error;
    }
  }

  async listCancellationRequests(
    customerId: string,
    bookingId: string,
  ): Promise<BookingCancellationRequestDto[]> {
    const booking = await bookingRepository.findByIdAndCustomer(bookingId, customerId);
    if (!booking) {
      throw new NotFoundError("Booking not found");
    }

    const requests = await bookingRepository.listCancellationRequestsForBooking(booking.id);
    return requests.map(toCancellationDto);
  }
}

export const bookingService = new BookingService();
