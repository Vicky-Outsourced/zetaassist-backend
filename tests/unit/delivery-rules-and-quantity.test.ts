import { describe, expect, it } from "vitest";
import {
  getEarliestPerishableDeliveryDateIst,
  getEligiblePerishableSlotsForDate,
  isAtOrAfterPerishableCutoffIst,
  validatePurchaseDeliverySchedule,
} from "@/domain/delivery-rules";
import { calculateExactInrTotal, validateProductQuantity } from "@/domain/quantity-and-pricing";
import { BusinessRuleError, ValidationError } from "@/errors/app-error";
import { DeliverySlot, QuantityModel } from "@/generated/prisma/client";

describe("perishable delivery rules (Asia/Kolkata deterministic clock)", () => {
  // 2026-12-09 20:29:59 IST = 2026-12-09 14:59:59 UTC
  const beforeCutoff = new Date("2026-12-09T14:59:59.000Z");
  // 2026-12-09 20:30:00 IST = 2026-12-09 15:00:00 UTC
  const atCutoff = new Date("2026-12-09T15:00:00.000Z");
  // 2026-12-09 10:05:00 IST = 2026-12-09 04:35:00 UTC
  const morningIst = new Date("2026-12-09T04:35:00.000Z");

  it("enforces exact 8:30 PM IST cutoff boundary", () => {
    expect(isAtOrAfterPerishableCutoffIst(beforeCutoff)).toBe(false);
    expect(getEarliestPerishableDeliveryDateIst(beforeCutoff)).toBe("2026-12-09");

    expect(isAtOrAfterPerishableCutoffIst(atCutoff)).toBe(true);
    expect(getEarliestPerishableDeliveryDateIst(atCutoff)).toBe("2026-12-10");

    expect(() =>
      validatePurchaseDeliverySchedule({
        isPerishable: true,
        deliveryDateStr: "2026-12-09",
        deliverySlotStr: "20:00",
        now: atCutoff,
      }),
    ).toThrow(BusinessRuleError);
  });

  it("rejects passed same-day slots and allows future slots in Asia/Kolkata", () => {
    const todaySlots = getEligiblePerishableSlotsForDate("2026-12-09", morningIst);
    expect(todaySlots[0]).toBe("11:00");
    expect(todaySlots[todaySlots.length - 1]).toBe("20:00");

    expect(() =>
      validatePurchaseDeliverySchedule({
        isPerishable: true,
        deliveryDateStr: "2026-12-09",
        deliverySlotStr: "10:00",
        now: morningIst,
      }),
    ).toThrow(BusinessRuleError);

    const validSameDay = validatePurchaseDeliverySchedule({
      isPerishable: true,
      deliveryDateStr: "2026-12-09",
      deliverySlotStr: "11:00",
      now: morningIst,
    });
    expect(validSameDay.deliverySlot).toBe(DeliverySlot.SLOT_11_00);
  });

  it("supports all 15 hourly slots (06:00-20:00) on future dates", () => {
    const futureSlots = getEligiblePerishableSlotsForDate("2026-12-10", atCutoff);
    expect(futureSlots).toHaveLength(15);
    expect(futureSlots[0]).toBe("06:00");
    expect(futureSlots[14]).toBe("20:00");
  });

  it("rejects past dates and invalid perishable/non-perishable slot combinations", () => {
    expect(() =>
      validatePurchaseDeliverySchedule({
        isPerishable: false,
        deliveryDateStr: "2026-12-08",
        now: morningIst,
      }),
    ).toThrow(BusinessRuleError);

    expect(() =>
      validatePurchaseDeliverySchedule({
        isPerishable: true,
        deliveryDateStr: "2026-12-10",
        now: morningIst,
      }),
    ).toThrow(BusinessRuleError);

    expect(() =>
      validatePurchaseDeliverySchedule({
        isPerishable: false,
        deliveryDateStr: "2026-12-10",
        deliverySlotStr: "10:00",
        now: morningIst,
      }),
    ).toThrow(BusinessRuleError);

    const nonPerishable = validatePurchaseDeliverySchedule({
      isPerishable: false,
      deliveryDateStr: "2026-12-10",
      now: atCutoff,
    });
    expect(nonPerishable.deliverySlot).toBeNull();
  });
});

describe("quantity models & exact INR total arithmetic", () => {
  it("enforces integer quantities for FIXED and UNIT models", () => {
    expect(() =>
      validateProductQuantity({
        quantity: 1.5,
        quantityModel: QuantityModel.FIXED,
        minimumQuantity: 1,
        maximumQuantity: 10,
        quantityIncrement: 1,
      }),
    ).toThrow(BusinessRuleError);

    expect(() =>
      validateProductQuantity({
        quantity: 2.5,
        quantityModel: QuantityModel.UNIT,
        minimumQuantity: 1,
        maximumQuantity: 10,
        quantityIncrement: 1,
      }),
    ).toThrow(BusinessRuleError);
  });

  it("validates WEIGHT_VOLUME decimals (max 3 places), min, max, and increment", () => {
    const valid = validateProductQuantity({
      quantity: 1.5,
      quantityModel: QuantityModel.WEIGHT_VOLUME,
      minimumQuantity: 1,
      maximumQuantity: 25,
      quantityIncrement: 0.5,
    });
    expect(valid.quantityFormatted).toBe("1.500");

    expect(() =>
      validateProductQuantity({
        quantity: 1.25,
        quantityModel: QuantityModel.WEIGHT_VOLUME,
        minimumQuantity: 1,
        maximumQuantity: 25,
        quantityIncrement: 0.5,
      }),
    ).toThrow(BusinessRuleError);

    expect(() =>
      validateProductQuantity({
        quantity: 1.2345,
        quantityModel: QuantityModel.WEIGHT_VOLUME,
        minimumQuantity: 1,
        maximumQuantity: 25,
        quantityIncrement: 0.5,
      }),
    ).toThrow(ValidationError);
  });

  it("computes exact ROUND_HALF_UP INR totals matching PostgreSQL", () => {
    const { quantityMilli } = validateProductQuantity({
      quantity: 0.335,
      quantityModel: QuantityModel.WEIGHT_VOLUME,
      minimumQuantity: 0.1,
      maximumQuantity: 10,
      quantityIncrement: 0.005,
    });

    const total = calculateExactInrTotal({
      quantityMilli,
      unitPrice: "10.05",
    });
    expect(total.unitPriceFormatted).toBe("10.05");
    expect(total.totalPriceFormatted).toBe("3.37");
    expect(total.totalPriceNumber).toBe(3.37);
  });
});
