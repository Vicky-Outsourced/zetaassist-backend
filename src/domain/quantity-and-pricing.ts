import { BusinessRuleError, ValidationError } from "@/errors/app-error";
import { QuantityModel } from "@/generated/prisma/client";

const SCALE = 1000;

function toMilliUnits(value: number): number {
  const scaled = value * SCALE;
  const rounded = Math.round(scaled);
  if (Math.abs(scaled - rounded) > 1e-6) {
    throw new ValidationError("Quantity supports at most 3 decimal places");
  }
  return rounded;
}

/**
 * Validates requested quantity against a product's QuantityModel, minimum,
 * maximum, and increment using exact integer-scaled arithmetic (no float drift).
 */
export function validateProductQuantity(params: {
  quantity: number;
  quantityModel: QuantityModel;
  minimumQuantity: number;
  maximumQuantity: number | null;
  quantityIncrement: number;
}): { quantityFormatted: string; quantityMilli: bigint } {
  if (!Number.isFinite(params.quantity) || params.quantity <= 0) {
    throw new ValidationError("Quantity must be a positive number");
  }

  const qtyMilli = toMilliUnits(params.quantity);
  const minMilli = Math.round(params.minimumQuantity * SCALE);
  const incMilli = Math.round(params.quantityIncrement * SCALE);
  const maxMilli =
    params.maximumQuantity !== null ? Math.round(params.maximumQuantity * SCALE) : null;

  if (
    (params.quantityModel === QuantityModel.FIXED ||
      params.quantityModel === QuantityModel.UNIT) &&
    qtyMilli % SCALE !== 0
  ) {
    throw new BusinessRuleError(
      `Quantity must be a whole integer for ${params.quantityModel} products`,
    );
  }

  if (qtyMilli < minMilli) {
    throw new BusinessRuleError(`Quantity must be at least ${params.minimumQuantity}`);
  }

  if (maxMilli !== null && qtyMilli > maxMilli) {
    throw new BusinessRuleError(`Quantity must not exceed ${params.maximumQuantity}`);
  }

  if ((qtyMilli - minMilli) % incMilli !== 0) {
    throw new BusinessRuleError(
      `Quantity must follow increments of ${params.quantityIncrement} starting from ${params.minimumQuantity}`,
    );
  }

  const whole = Math.floor(qtyMilli / SCALE);
  const frac = String(qtyMilli % SCALE).padStart(3, "0");
  return {
    quantityFormatted: `${whole}.${frac}`,
    quantityMilli: BigInt(qtyMilli),
  };
}

/**
 * Computes exact totalPriceSnapshot = ROUND_HALF_UP(quantity * unitPrice, 2)
 * using BigInt arithmetic so it matches PostgreSQL ROUND(quantity * unit_price_snapshot, 2).
 */
export function calculateExactInrTotal(params: {
  quantityMilli: bigint;
  unitPrice: number | string;
}): { unitPriceFormatted: string; totalPriceFormatted: string; totalPriceNumber: number } {
  const unitPriceNum = Number(params.unitPrice);
  const unitPricePaise = BigInt(Math.round(unitPriceNum * 100));

  // quantityMilli is 10^-3, unitPricePaise is 10^-2 -> product is 10^-5 rupees.
  // Round HALF_UP when dividing by 1000n back to paise (10^-2 rupees).
  const rawProduct = params.quantityMilli * unitPricePaise;
  const totalPaise = (rawProduct + 500n) / 1000n;

  const formatPaise = (paise: bigint): string => {
    const rupees = paise / 100n;
    const cents = String(paise % 100n).padStart(2, "0");
    return `${rupees}.${cents}`;
  };

  const totalPriceFormatted = formatPaise(totalPaise);
  return {
    unitPriceFormatted: formatPaise(unitPricePaise),
    totalPriceFormatted,
    totalPriceNumber: Number(totalPriceFormatted),
  };
}
