import {
  BookingStatus,
  CustomRequestStatus,
  PurchaseStatus,
  RecurringOrderStatus,
} from "@/generated/prisma/client";

export const UPCOMING_BOOKING_STATUSES: BookingStatus[] = [
  BookingStatus.PENDING_CONFIRMATION,
  BookingStatus.CONFIRMED,
  BookingStatus.IN_PROGRESS,
];

export const PAST_BOOKING_STATUSES: BookingStatus[] = [
  BookingStatus.COMPLETED,
  BookingStatus.DECLINED,
  BookingStatus.CANCELLED,
];

export const CANCELLABLE_BOOKING_STATUSES: BookingStatus[] = [
  BookingStatus.PENDING_CONFIRMATION,
  BookingStatus.CONFIRMED,
  BookingStatus.IN_PROGRESS,
];

export function isBookingCancellable(status: BookingStatus): boolean {
  return CANCELLABLE_BOOKING_STATUSES.includes(status);
}

export const CANCELLABLE_PURCHASE_STATUSES: PurchaseStatus[] = [
  PurchaseStatus.SUBMITTED,
  PurchaseStatus.PENDING_CONFIRMATION,
  PurchaseStatus.CONFIRMED,
  PurchaseStatus.OUT_FOR_DELIVERY,
];

export function isPurchaseCancellable(status: PurchaseStatus): boolean {
  return CANCELLABLE_PURCHASE_STATUSES.includes(status);
}

export const CANCELLABLE_RECURRING_STATUSES: RecurringOrderStatus[] = [
  RecurringOrderStatus.ACTIVE,
  RecurringOrderStatus.PAUSED,
];

export function isRecurringOrderCancellable(status: RecurringOrderStatus): boolean {
  return CANCELLABLE_RECURRING_STATUSES.includes(status);
}

export const ACTIVE_CUSTOM_REQUEST_STATUSES: CustomRequestStatus[] = [
  CustomRequestStatus.PENDING_CONFIRMATION,
  CustomRequestStatus.CONFIRMED,
  CustomRequestStatus.IN_PROGRESS,
];

export const PAST_CUSTOM_REQUEST_STATUSES: CustomRequestStatus[] = [
  CustomRequestStatus.COMPLETED,
  CustomRequestStatus.DECLINED,
  CustomRequestStatus.CANCELLED,
];

export const CANCELLABLE_CUSTOM_REQUEST_STATUSES: CustomRequestStatus[] = [
  CustomRequestStatus.PENDING_CONFIRMATION,
  CustomRequestStatus.CONFIRMED,
  CustomRequestStatus.IN_PROGRESS,
];

export function isCustomRequestCancellable(status: CustomRequestStatus): boolean {
  return CANCELLABLE_CUSTOM_REQUEST_STATUSES.includes(status);
}
