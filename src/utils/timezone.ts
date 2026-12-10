import { DateTime } from "luxon";
import { APP_CONSTANTS } from "@/config/constants";
import { BusinessRuleError, ValidationError } from "@/errors/app-error";

export function nowInIst(now: Date = new Date()): DateTime {
  return DateTime.fromJSDate(now, { zone: "utc" }).setZone(APP_CONSTANTS.TIMEZONE);
}

export function todayIsoDateInIst(now: Date = new Date()): string {
  return nowInIst(now).toISODate()!;
}

/**
 * Parses a calendar date string (YYYY-MM-DD) and verifies it is valid
 * and not in the past relative to Asia/Kolkata.
 */
export function parseAndValidateFutureOrTodayIstDate(
  dateStr: string,
  now: Date = new Date(),
): Date {
  const parsed = DateTime.fromISO(dateStr, { zone: APP_CONSTANTS.TIMEZONE });
  if (!parsed.isValid || parsed.toISODate() !== dateStr) {
    throw new ValidationError("Invalid calendar date format; expected YYYY-MM-DD");
  }

  const todayIst = todayIsoDateInIst(now);
  if (dateStr < todayIst) {
    throw new BusinessRuleError("Preferred date cannot be in the past");
  }

  // Persist as UTC midnight for Prisma @db.Date column
  return new Date(`${dateStr}T00:00:00.000Z`);
}

/**
 * Validates optional preferred time (HH:mm) and checks if a same-day IST time has already passed.
 */
export function validateOptionalBookingTimeInIst(
  dateStr: string,
  timeStr: string | undefined,
  now: Date = new Date(),
): string | null {
  if (!timeStr) {
    return null;
  }

  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(timeStr);
  if (!match) {
    throw new ValidationError("Invalid preferred time; expected 24-hour HH:mm format");
  }

  const currentIst = nowInIst(now);
  if (dateStr === currentIst.toISODate()) {
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    const requestedMinutes = hour * 60 + minute;
    const currentMinutes = currentIst.hour * 60 + currentIst.minute;
    if (requestedMinutes <= currentMinutes) {
      throw new BusinessRuleError("Preferred time for today must be in the future (Asia/Kolkata)");
    }
  }

  return timeStr;
}
