import { describe, expect, it } from "vitest";
import {
  expandRecurrenceOccurrences,
  parseRecurrenceDateRangeIst,
  validateRecurrenceArrays,
} from "@/domain/recurrence-rules";
import { BusinessRuleError, ValidationError } from "@/errors/app-error";
import { DayOfWeek, RecurrenceFrequency } from "@/generated/prisma/client";

describe("recurrence rules (Asia/Kolkata)", () => {
  const fixedNow = new Date("2026-12-09T04:30:00.000Z");

  it("expands DAILY occurrences strictly within [startIso, endIso]", () => {
    const dates = expandRecurrenceOccurrences({
      frequency: RecurrenceFrequency.DAILY,
      startIso: "2026-12-20",
      endIso: "2026-12-22",
      deliveryDays: [],
      deliveryDates: [],
    });
    expect(dates).toEqual(["2026-12-20", "2026-12-21", "2026-12-22"]);
  });

  it("expands WEEKLY occurrences for multiple selected weekdays", () => {
    // 2026-12-14 is Monday, 2026-12-17 is Thursday, 2026-12-21 is Monday
    const dates = expandRecurrenceOccurrences({
      frequency: RecurrenceFrequency.WEEKLY,
      startIso: "2026-12-14",
      endIso: "2026-12-21",
      deliveryDays: [DayOfWeek.MONDAY, DayOfWeek.THURSDAY],
      deliveryDates: [],
    });
    expect(dates).toEqual(["2026-12-14", "2026-12-17", "2026-12-21"]);
  });

  it("expands MONTHLY multiple dates and skips non-existent dates (e.g. Feb 31) without shifting", () => {
    const dates = expandRecurrenceOccurrences({
      frequency: RecurrenceFrequency.MONTHLY,
      startIso: "2027-02-01",
      endIso: "2027-03-31",
      deliveryDays: [],
      deliveryDates: [15, 31],
    });
    // Feb has 28 days in 2027 -> Feb 31 skipped (NOT shifted to Feb 28)
    expect(dates).toEqual(["2027-02-15", "2027-03-15", "2027-03-31"]);
  });

  it("rejects duplicate weekdays, duplicate monthly dates, invalid dates, and irrelevant arrays", () => {
    expect(() =>
      validateRecurrenceArrays({
        frequency: RecurrenceFrequency.WEEKLY,
        deliveryDays: [DayOfWeek.MONDAY, DayOfWeek.MONDAY],
        deliveryDates: [],
      }),
    ).toThrow(ValidationError);

    expect(() =>
      validateRecurrenceArrays({
        frequency: RecurrenceFrequency.MONTHLY,
        deliveryDays: [],
        deliveryDates: [10, 10],
      }),
    ).toThrow(ValidationError);

    expect(() =>
      validateRecurrenceArrays({
        frequency: RecurrenceFrequency.MONTHLY,
        deliveryDays: [],
        deliveryDates: [32],
      }),
    ).toThrow(ValidationError);

    expect(() =>
      validateRecurrenceArrays({
        frequency: RecurrenceFrequency.DAILY,
        deliveryDays: [DayOfWeek.MONDAY],
        deliveryDates: [],
      }),
    ).toThrow(ValidationError);
  });

  it("rejects invalid date ranges and past startDate", () => {
    expect(() => parseRecurrenceDateRangeIst("2026-12-20", "2026-12-19", fixedNow)).toThrow(
      BusinessRuleError,
    );
    expect(() => parseRecurrenceDateRangeIst("2026-12-08", "2026-12-15", fixedNow)).toThrow(
      BusinessRuleError,
    );
  });
});
