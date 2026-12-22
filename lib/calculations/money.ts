import type { RoundingMode } from "@/types";

/**
 * Converts a rupee amount (number or numeric string) into integer paise safely.
 * Avoids binary floating-point drift by parsing decimal places explicitly.
 */
export function rupeesToPaise(value: number | string): number {
  const str = typeof value === "number" ? value.toFixed(2) : String(value).trim();
  if (!str || str === "-") return 0;

  const negative = str.startsWith("-");
  const cleaned = str.replace(/[^0-9.]/g, "");
  if (!cleaned) return 0;

  const [wholePart = "0", fracPart = ""] = cleaned.split(".");
  const whole = Number.parseInt(wholePart || "0", 10);
  const paddedFrac = (fracPart + "000").slice(0, 3);
  let paise = whole * 100 + Number.parseInt(paddedFrac.slice(0, 2), 10);
  if (Number.parseInt(paddedFrac[2] || "0", 10) >= 5) {
    paise += 1;
  }
  return negative ? -paise : paise;
}

export function paiseToRupees(paise: number): number {
  return Math.round(paise) / 100;
}

export function roundPaise(paise: number, mode: RoundingMode = "exact_paise"): number {
  const roundedPaise = Math.round(paise);
  if (mode === "nearest_rupee") {
    return Math.round(roundedPaise / 100) * 100;
  }
  return roundedPaise;
}

/**
 * Formats integer paise in Indian Rupee (en-IN) grouping, e.g. ₹48,50,000.
 */
export function formatINR(
  paise: number,
  options: { showPaise?: boolean; compact?: boolean } = {}
): string {
  const safePaise = Number.isFinite(paise) ? Math.round(paise) : 0;
  const rupees = safePaise / 100;

  if (options.compact) {
    const abs = Math.abs(rupees);
    const sign = rupees < 0 ? "-" : "";
    if (abs >= 10_000_000) return `${sign}₹${(abs / 10_000_000).toFixed(2)} Cr`;
    if (abs >= 100_000) return `${sign}₹${(abs / 100_000).toFixed(2)} L`;
  }

  const hasFraction = safePaise % 100 !== 0;
  const showDecimals = options.showPaise ?? hasFraction;

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(rupees);
}

/**
 * Safely computes percentage of an integer paise amount using integer-scaled math.
 * ratePercent e.g. 2 means 2%, 12.5 means 12.5%.
 */
export function multiplyPaiseByRate(
  principalPaise: number,
  numerator: number,
  denominator: number,
  ratePercent: number
): number {
  if (principalPaise <= 0 || ratePercent <= 0 || numerator <= 0 || denominator <= 0) {
    return 0;
  }
  // Scale ratePercent to basis-points * 100 (1% = 10_000 parts per 1_000_000) to avoid float inaccuracy
  const rateMicro = Math.round(ratePercent * 10_000);
  const raw =
    (BigInt(Math.round(principalPaise)) *
      BigInt(rateMicro) *
      BigInt(Math.round(numerator))) /
    (BigInt(1_000_000) * BigInt(Math.round(denominator)));

  // Remainder check for half-up rounding
  const denomBig = BigInt(1_000_000) * BigInt(Math.round(denominator));
  const rem =
    (BigInt(Math.round(principalPaise)) *
      BigInt(rateMicro) *
      BigInt(Math.round(numerator))) %
    denomBig;

  const rounded = rem * 2n >= denomBig ? raw + 1n : raw;
  return Number(rounded);
}

/**
 * Computes net loan amount disbursed (given) to the customer after deducting
 * upfront document fees and deposit amount from the sanctioned principal.
 */
export function computeLoanDisbursement(params: {
  principalPaise: number;
  documentFeePaise?: number;
  depositAmountPaise?: number;
}) {
  const principalPaise = Math.max(0, Math.round(params.principalPaise || 0));
  const documentFeePaise = Math.max(0, Math.round(params.documentFeePaise || 0));
  const depositAmountPaise = Math.max(0, Math.round(params.depositAmountPaise || 0));
  const totalDeductionsPaise = documentFeePaise + depositAmountPaise;
  const netDisbursedPaise = Math.max(0, principalPaise - totalDeductionsPaise);
  return {
    principalPaise,
    documentFeePaise,
    depositAmountPaise,
    totalDeductionsPaise,
    netDisbursedPaise,
  };
}
