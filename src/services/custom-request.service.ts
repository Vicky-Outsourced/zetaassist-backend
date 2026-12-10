import { buildAddressSnapshot } from "@/domain/snapshots";
import { isCustomRequestCancellable } from "@/domain/statuses";
import { ConflictError, NotFoundError } from "@/errors/app-error";
import {
  AddressLabel,
  type CancellationRequestStatus,
  type CustomRequestCancellationRequest,
  type CustomRequestStatus,
  NotificationType,
  Prisma,
} from "@/generated/prisma/client";
import { addressRepository } from "@/repositories/address.repository";
import { customRequestRepository } from "@/repositories/custom-request.repository";
import { customerRepository } from "@/repositories/customer.repository";
import { prisma } from "@/repositories/prisma";
import { notificationService } from "@/services/notification.service";
import { buildPaginationMeta } from "@/utils/pagination";
import { generateUniqueReference } from "@/utils/reference-generator";
import {
  parseAndValidateFutureOrTodayIstDate,
  validateOptionalBookingTimeInIst,
} from "@/utils/timezone";
import type { CreateCancellationRequestInput } from "@/validations/booking.schema";
import type {
  CreateCustomRequestInput,
  ListCustomRequestsQuery,
} from "@/validations/custom-request.schema";

export interface CustomRequestCancellationRequestDto {
  id: string;
  customRequestId: string;
  reason: string | null;
  status: CancellationRequestStatus;
  createdAt: string;
  reviewedAt: string | null;
}

export interface CustomRequestDto {
  id: string;
  reference: string;
  description: string;
  preferredDate: string;
  preferredTime: string | null;
  addressSnapshot: unknown;
  latitude: number;
  longitude: number;
  status: CustomRequestStatus;
  cancellationRequest: CustomRequestCancellationRequestDto | null;
  createdAt: string;
  updatedAt: string;
}

const LABEL_TO_DISPLAY: Record<AddressLabel, "Home" | "Work" | "Other"> = {
  [AddressLabel.HOME]: "Home",
  [AddressLabel.WORK]: "Work",
  [AddressLabel.OTHER]: "Other",
};

function toCancellationDto(
  req: CustomRequestCancellationRequest,
): CustomRequestCancellationRequestDto {
  return {
    id: req.id,
    customRequestId: req.customRequestId,
    reason: req.reason,
    status: req.status,
    createdAt: req.createdAt.toISOString(),
    reviewedAt: req.reviewedAt ? req.reviewedAt.toISOString() : null,
  };
}

function toCustomRequestDto(
  req: NonNullable<Awaited<ReturnType<typeof customRequestRepository.findByIdAndCustomer>>>,
): CustomRequestDto {
  const latestCancellation = req.cancellationRequests[0] ?? null;
  return {
    id: req.id,
    reference: req.reference,
    description: req.description,
    preferredDate: req.preferredDate.toISOString().slice(0, 10),
    preferredTime: req.preferredTime,
    addressSnapshot: req.addressSnapshot,
    latitude: Number(req.latitude),
    longitude: Number(req.longitude),
    status: req.status,
    cancellationRequest: latestCancellation ? toCancellationDto(latestCancellation) : null,
    createdAt: req.createdAt.toISOString(),
    updatedAt: req.updatedAt.toISOString(),
  };
}

export class CustomRequestService {
  async createCustomRequest(
    customerId: string,
    input: CreateCustomRequestInput,
    now: Date = new Date(),
  ): Promise<CustomRequestDto> {
    const preferredDate = parseAndValidateFutureOrTodayIstDate(input.preferredDate, now);
    const preferredTime = validateOptionalBookingTimeInIst(
      input.preferredDate,
      input.preferredTime,
      now,
    );

    // Note: Mobile number is intentionally NOT required for Get Anything Done custom requests.
    const customer = await customerRepository.findActiveById(customerId);
    if (!customer) {
      throw new NotFoundError("Customer account not found");
    }

    const created = await prisma.$transaction(async (tx) => {
      let resolvedAddressId: string | null = null;
      let addressSnapshot: Record<string, unknown>;
      let latitude: Prisma.Decimal | number;
      let longitude: Prisma.Decimal | number;

      if (input.addressId) {
        const address = await addressRepository.findByIdAndCustomer(
          input.addressId,
          customerId,
          tx,
        );
        if (!address) {
          throw new NotFoundError("Address not found");
        }
        resolvedAddressId = address.id;
        addressSnapshot = buildAddressSnapshot(address) as unknown as Record<string, unknown>;
        latitude = address.latitude;
        longitude = address.longitude;
      } else {
        const inline = input.address!;
        addressSnapshot = {
          label: LABEL_TO_DISPLAY[inline.label],
          recipientName: inline.recipientName,
          mobile: inline.mobile,
          fullAddress: inline.fullAddress,
          latitude: inline.latitude,
          longitude: inline.longitude,
        };
        latitude = inline.latitude;
        longitude = inline.longitude;
      }

      const reference = await generateUniqueReference("ZA-CR", tx, now);
      const customRequest = await customRequestRepository.create(
        {
          reference,
          customerId,
          addressId: resolvedAddressId,
          description: input.description,
          preferredDate,
          preferredTime,
          addressSnapshot: addressSnapshot as Prisma.InputJsonValue,
          latitude,
          longitude,
        },
        tx,
      );

      await notificationService.notifyCustomRequestEvent(
        {
          customerId,
          customRequestId: customRequest.id,
          reference: customRequest.reference,
          type: NotificationType.CUSTOM_REQUEST_SUBMITTED,
        },
        tx,
      );

      return customRequest;
    });

    return toCustomRequestDto(created);
  }

  async listCustomRequests(customerId: string, query: ListCustomRequestsQuery) {
    const skip = (query.page - 1) * query.limit;
    const { items, total } = await customRequestRepository.listByCustomer({
      customerId,
      status: query.status,
      group: query.group,
      skip,
      take: query.limit,
    });

    return {
      items: items.map(toCustomRequestDto),
      pagination: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async getCustomRequestById(customerId: string, requestId: string): Promise<CustomRequestDto> {
    const request = await customRequestRepository.findByIdAndCustomer(requestId, customerId);
    if (!request) {
      throw new NotFoundError("Custom request not found");
    }
    return toCustomRequestDto(request);
  }

  async createCancellationRequest(
    customerId: string,
    requestId: string,
    input: CreateCancellationRequestInput,
  ): Promise<CustomRequestCancellationRequestDto> {
    try {
      const created = await prisma.$transaction(async (tx) => {
        const request = await customRequestRepository.findByIdAndCustomer(
          requestId,
          customerId,
          tx,
        );
        if (!request) {
          throw new NotFoundError("Custom request not found");
        }
        if (!isCustomRequestCancellable(request.status)) {
          throw new ConflictError("Custom request cannot be cancelled in its current status");
        }

        const existingPending = await customRequestRepository.findPendingCancellationRequest(
          request.id,
          tx,
        );
        if (existingPending) {
          throw new ConflictError(
            "A pending cancellation request already exists for this custom request",
          );
        }

        return customRequestRepository.createCancellationRequest(
          {
            customRequestId: request.id,
            reason: input.reason ?? null,
          },
          tx,
        );
      });

      return toCancellationDto(created);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictError(
          "A pending cancellation request already exists for this custom request",
        );
      }
      throw error;
    }
  }
}

export const customRequestService = new CustomRequestService();
