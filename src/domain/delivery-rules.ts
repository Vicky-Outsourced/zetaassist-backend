import { DateTime } from "luxon";
import { APP_CONSTANTS } from "@/config/constants";
import { BusinessRuleError, ValidationError } from "@/errors/app-error";
import { DeliverySlot } from "@/generated/prisma/client";
import { nowInIst, todayIsoDateInIst } from "@/utils/timezone";

export const DELIVERY_SLOT_DISPLAY_MAP: Record<DeliverySlot, string> = {
  [DeliverySlot.SLOT_06_00]: "06:00",
  [DeliverySlot.SLOT_07_00]: "07:00",
  [DeliverySlot.SLOT_08_00]: "08:00",
  [DeliverySlot.SLOT_09_00]: "09:00",
  [DeliverySlot.SLOT_10_00]: "10:00",
  [DeliverySlot.SLOT_11_00]: "11:00",
  [DeliverySlot.SLOT_12_00]: "12:00",
  [DeliverySlot.SLOT_13_00]: "13:00",
  [DeliverySlot.SLOT_14_00]: "14:00",
  [DeliverySlot.SLOT_15_00]: "15:00",
  [DeliverySlot.SLOT_16_00]: "16:00",
  [DeliverySlot.SLOT_17_00]: "17:00",
  [DeliverySlot.SLOT_18_00]: "18:00",
  [DeliverySlot.SLOT_19_00]: "19:00",
  [DeliverySlot.SLOT_20_00]: "20:00",
};

export const DISPLAY_TO_DELIVERY_SLOT: Record<string, DeliverySlot> = Object.fromEntries(
  Object.entries(DELIVERY_SLOT_DISPLAY_MAP).map(([enumVal, display]) => [
    display,
    enumVal as DeliverySlot,
  ]),
);

const ALL_ORDERED_SLOTS: Array<{ slot: DeliverySlot; hour: number; display: string }> = [
  { slot: DeliverySlot.SLOT_06_00, hour: 6, display: "06:00" },
  { slot: DeliverySlot.SLOT_07_00, hour: 7, display: "07:00" },
  { slot: DeliverySlot.SLOT_08_00, hour: 8, display: "08:00" },
  { slot: DeliverySlot.SLOT_09_00, hour: 9, display: "09:00" },
  { slot: DeliverySlot.SLOT_10_00, hour: 10, display: "10:00" },
  { slot: DeliverySlot.SLOT_11_00, hour: 11, display: "11:00" },
  { slot: DeliverySlot.SLOT_12_00, hour: 12, display: "12:00" },
  { slot: DeliverySlot.SLOT_13_00, hour: 13, display: "13:00" },
  { slot: DeliverySlot.SLOT_14_00, hour: 14, display: "14:00" },
  { slot: DeliverySlot.SLOT_15_00, hour: 15, display: "15:00" },
  { slot: DeliverySlot.SLOT_16_00, hour: 16, display: "16:00" },
  { slot: DeliverySlot.SLOT_17_00, hour: 17, display: "17:00" },
  { slot: DeliverySlot.SLOT_18_00, hour: 18, display: "18:00" },
  { slot: DeliverySlot.SLOT_19_00, hour: 19, display: "19:00" },
  { slot: DeliverySlot.SLOT_20_00, hour: 20, display: "20:00" },
];

export function isAtOrAfterPerishableCutoffIst(now: Date = new Date()): boolean {
  const ist = nowInIst(now);
  const currentMinutes = ist.hour * 60 + ist.minute;
  const cutoffMinutes =
    APP_CONSTANTS.PERISHABLE_CUTOFF_HOUR * 60 + APP_CONSTANTS.PERISHABLE_CUTOFF_MINUTE;
  return currentMinutes >= cutoffMinutes;
}

export function getEligiblePerishableSlotsForDate(
  dateStr: string,
  now: Date = new Date(),
): string[] {
  const ist = nowInIst(now);
  const todayIst = ist.toISODate()!;

  if (dateStr < todayIst) {
    return [];
  }

  if (dateStr === todayIst) {
    if (isAtOrAfterPerishableCutoffIst(now)) {
      return [];
    }
    const currentMinutes = ist.hour * 60 + ist.minute;
    return ALL_ORDERED_SLOTS.filter((entry) => entry.hour * 60 > currentMinutes).map(
      (entry) => entry.display,
    );
  }

  return ALL_ORDERED_SLOTS.map((entry) => entry.display);
}

export function getEarliestPerishableDeliveryDateIst(now: Date = new Date()): string {
  const ist = nowInIst(now);
  if (isAtOrAfterPerishableCutoffIst(now)) {
    return ist.plus({ days: 1 }).toISODate()!;
  }
  return ist.toISODate()!;
}

/**
 * Validates deliveryDate and deliverySlot for both perishable and non-perishable products
 * using Asia/Kolkata server-side time.
 */
export function validatePurchaseDeliverySchedule(params: {
  isPerishable: boolean;
  deliveryDateStr: string;
  deliverySlotStr?: string;
  now?: Date;
}): { deliveryDate: Date; deliverySlot: DeliverySlot | null } {
  const now = params.now ?? new Date();
  const parsed = DateTime.fromISO(params.deliveryDateStr, { zone: APP_CONSTANTS.TIMEZONE });
  if (!parsed.isValid || parsed.toISODate() !== params.deliveryDateStr) {
    throw new ValidationError("Invalid deliveryDate format; expected YYYY-MM-DD");
  }

  const todayIst = todayIsoDateInIst(now);
  if (params.deliveryDateStr < todayIst) {
    throw new BusinessRuleError("Delivery date cannot be in the past");
  }

  if (!params.isPerishable) {
    if (params.deliverySlotStr !== undefined) {
      throw new BusinessRuleError("Hourly delivery slots apply only to perishable products");
    }
    return {
      deliveryDate: new Date(`${params.deliveryDateStr}T00:00:00.000Z`),
      deliverySlot: null,
    };
  }

  // Perishable product rules
  if (!params.deliverySlotStr) {
    throw new BusinessRuleError("Delivery slot is required for perishable products");
  }

  const slotEnum = DISPLAY_TO_DELIVERY_SLOT[params.deliverySlotStr];
  if (!slotEnum) {
    throw new ValidationError("Invalid deliverySlot; supported hourly slots are 06:00 to 20:00");
  }

  if (params.deliveryDateStr === todayIst && isAtOrAfterPerishableCutoffIst(now)) {
    throw new BusinessRuleError(
      "Orders placed at or after 8:30 PM IST must select a future delivery date for perishable products",
    );
  }

  const eligibleSlots = getEligiblePerishableSlotsForDate(params.deliveryDateStr, now);
  if (!eligibleSlots.includes(params.deliverySlotStr)) {
    throw new BusinessRuleError(
      "Selected delivery slot has already passed for same-day delivery (Asia/Kolkata)",
    );
  }

  return {
    deliveryDate: new Date(`${params.deliveryDateStr}T00:00:00.000Z`),
    deliverySlot: slotEnum,
  };
}
