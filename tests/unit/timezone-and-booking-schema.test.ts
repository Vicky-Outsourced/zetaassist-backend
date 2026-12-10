import { describe, expect, it } from "vitest";
import { BusinessRuleError, ValidationError } from "@/errors/app-error";
import {
  parseAndValidateFutureOrTodayIstDate,
  validateOptionalBookingTimeInIst,
} from "@/utils/timezone";
import { createBookingSchema } from "@/validations/booking.schema";

describe("timezone & booking schema validations", () => {
  // 2026-12-09T10:00:00+05:30 == 2026-12-09T04:30:00Z
  const fixedNow = new Date("2026-12-09T04:30:00.000Z");

  it("allows today and future IST dates and rejects past IST dates", () => {
    const today = parseAndValidateFutureOrTodayIstDate("2026-12-09", fixedNow);
    expect(today.toISOString()).toBe("2026-12-09T00:00:00.000Z");

    const future = parseAndValidateFutureOrTodayIstDate("2026-12-25", fixedNow);
    expect(future.toISOString()).toBe("2026-12-25T00:00:00.000Z");

    expect(() => parseAndValidateFutureOrTodayIstDate("2026-12-08", fixedNow)).toThrow(
      BusinessRuleError,
    );
    expect(() => parseAndValidateFutureOrTodayIstDate("2026-02-30", fixedNow)).toThrow(
      ValidationError,
    );
  });

  it("validates same-day preferredTime in Asia/Kolkata", () => {
    expect(validateOptionalBookingTimeInIst("2026-12-09", "14:00", fixedNow)).toBe("14:00");
    expect(() => validateOptionalBookingTimeInIst("2026-12-09", "09:30", fixedNow)).toThrow(
      BusinessRuleError,
    );
    expect(validateOptionalBookingTimeInIst("2026-12-10", "08:00", fixedNow)).toBe("08:00");
    expect(validateOptionalBookingTimeInIst("2026-12-09", undefined, fixedNow)).toBeNull();
  });

  it("rejects unknown fields (such as customerId or price) in createBookingSchema", () => {
    expect(() =>
      createBookingSchema.parse({
        serviceId: "11111111-1111-4111-8111-111111111111",
        preferredDate: "2026-12-20",
        addressId: "22222222-2222-4222-8222-222222222222",
        customerId: "spoofed",
      }),
    ).toThrow();
  });
});
