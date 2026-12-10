import { DateTime } from "luxon";
import { APP_CONSTANTS } from "@/config/constants";
import { BusinessRuleError, ValidationError } from "@/errors/app-error";
import { DayOfWeek, RecurrenceFrequency } from "@/generated/prisma/client";
import { todayIsoDateInIst } from "@/utils/timezone";

const LUXON_WEEKDAY_TO_ENUM: Record<number, DayOfWeek> = {
  1: DayOfWeek.MONDAY,
  2: DayOfWeek.TUESDAY,
  3: DayOfWeek.WEDNESDAY,
  4: DayOfWeek.THURSDAY,
  5: DayOfWeek.FRIDAY,
  6: DayOfWeek.SATURDAY,
  7: DayOfWeek.SUNDAY,
};

export function parseRecurrenceDateRangeIst(
  startDateStr: string,
  endDateStr: string,
  now: Date = new Date(),
  allowPastStartDate = false,
): { startDate: Date; endDate: Date; startIso: string; endIso: string } {
  const startDt = DateTime.fromISO(startDateStr, { zone: APP_CONSTANTS.TIMEZONE });
  const endDt = DateTime.fromISO(endDateStr, { zone: APP_CONSTANTS.TIMEZONE });

  if (!startDt.isValid || startDt.toISODate() !== startDateStr) {
    throw new ValidationError("Invalid startDate format; expected YYYY-MM-DD");
  }
  if (!endDt.isValid || endDt.toISODate() !== endDateStr) {
    throw new ValidationError("Invalid endDate format; expected YYYY-MM-DD");
  }

  if (endDateStr < startDateStr) {
    throw new BusinessRuleError("endDate must not precede startDate");
  }

  const todayIst = todayIsoDateInIst(now);
  if (!allowPastStartDate && startDateStr < todayIst) {
    throw new BusinessRuleError("startDate cannot be in the past");
  }

  return {
    startDate: new Date(`${startDateStr}T00:00:00.000Z`),
    endDate: new Date(`${endDateStr}T00:00:00.000Z`),
    startIso: startDateStr,
    endIso: endDateStr,
  };
}

export function validateRecurrenceArrays(params: {
  frequency: RecurrenceFrequency;
  deliveryDays: DayOfWeek[];
  deliveryDates: number[];
}): void {
  if (params.frequency === RecurrenceFrequency.DAILY) {
    if (params.deliveryDays.length > 0 || params.deliveryDates.length > 0) {
      throw new ValidationError("deliveryDays and deliveryDates must be empty for DAILY schedules");
    }
    return;
  }

  if (params.frequency === RecurrenceFrequency.WEEKLY) {
    if (params.deliveryDays.length === 0) {
      throw new ValidationError("At least one weekday in deliveryDays is required for WEEKLY");
    }
    if (params.deliveryDates.length > 0) {
      throw new ValidationError("deliveryDates must be empty for WEEKLY schedules");
    }
    if (new Set(params.deliveryDays).size !== params.deliveryDays.length) {
      throw new ValidationError("deliveryDays must not contain duplicate weekdays");
    }
    return;
  }

  // MONTHLY
  if (params.deliveryDates.length === 0) {
    throw new ValidationError("At least one calendar date in deliveryDates is required for MONTHLY");
  }
  if (params.deliveryDays.length > 0) {
    throw new ValidationError("deliveryDays must be empty for MONTHLY schedules");
  }
  if (new Set(params.deliveryDates).size !== params.deliveryDates.length) {
    throw new ValidationError("deliveryDates must not contain duplicate dates");
  }
  for (const d of params.deliveryDates) {
    if (!Number.isInteger(d) || d < 1 || d > 31) {
      throw new ValidationError("deliveryDates must contain integer values between 1 and 31");
    }
  }
}

/**
 * Expands all valid occurrence dates (YYYY-MM-DD in Asia/Kolkata) strictly within
 * [startIso, endIso]. Invalid monthly calendar dates (e.g. 31 in Feb) are skipped
 * without shifting to the last day of the month.
 */
export function expandRecurrenceOccurrences(params: {
  frequency: RecurrenceFrequency;
  startIso: string;
  endIso: string;
  deliveryDays: DayOfWeek[];
  deliveryDates: number[];
}): string[] {
  validateRecurrenceArrays({
    frequency: params.frequency,
    deliveryDays: params.deliveryDays,
    deliveryDates: params.deliveryDates,
  });

  if (params.endIso < params.startIso) {
    return [];
  }

  const startDt = DateTime.fromISO(params.startIso, { zone: APP_CONSTANTS.TIMEZONE }).startOf("day");
  const endDt = DateTime.fromISO(params.endIso, { zone: APP_CONSTANTS.TIMEZONE }).startOf("day");

  const daySet = new Set(params.deliveryDays);
  const dateSet = new Set(params.deliveryDates);

  const occurrences: string[] = [];
  let cursor = startDt;

  while (cursor <= endDt) {
    if (params.frequency === RecurrenceFrequency.DAILY) {
      occurrences.push(cursor.toISODate()!);
    } else if (params.frequency === RecurrenceFrequency.WEEKLY) {
      const weekdayEnum = LUXON_WEEKDAY_TO_ENUM[cursor.weekday];
      if (weekdayEnum && daySet.has(weekdayEnum)) {
        occurrences.push(cursor.toISODate()!);
      }
    } else if (params.frequency === RecurrenceFrequency.MONTHLY) {
      // cursor.day is the exact calendar day (1..31); if a month has <31 days, 31 simply never occurs.
      if (dateSet.has(cursor.day)) {
        occurrences.push(cursor.toISODate()!);
      }
    }
    cursor = cursor.plus({ days: 1 });
  }

  return occurrences;
}
