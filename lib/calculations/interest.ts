import {
  addDaysUTC,
  addMonthsUTC,
  DEFAULT_TIMEZONE,
  diffDaysUTC,
  formatUTCDateKey,
  isLeapYearUTC,
  parseBusinessDateUTC,
} from "@/lib/timezone";
import { multiplyPaiseByRate, roundPaise } from "@/lib/calculations/money";
import type {
  AllocationOrder,
  CollectionFrequency,
  DayCountConvention,
  EarlySettlementRule,
  EntryKind,
  InterestMethod,
  InterestSchedulePeriod,
  LoanStatus,
  PaymentType,
  RatePeriod,
  RoundingMode,
  SettlementQuote,
} from "@/types";

export interface LedgerEntryForCalc {
  _id?: string;
  entryKind: EntryKind;
  paymentType: PaymentType;
  amountPaise: number;
  principalAllocatedPaise: number;
  interestAllocatedPaise: number;
  feeAllocatedPaise: number;
  creditAppliedPaise: number;
  excessCreditPaise?: number;
  paymentDate: Date | string;
}

export interface LoanForCalc {
  principalPaise: number;
  ratePercent: number;
  ratePeriod: RatePeriod;
  collectionFrequency: CollectionFrequency;
  interestMethod: InterestMethod;
  dayCountConvention: DayCountConvention;
  roundingMode: RoundingMode;
  gracePeriodDays: number;
  allocationOrder: AllocationOrder;
  earlySettlementRule: EarlySettlementRule;
  startDate: Date | string;
  tenurePeriods?: number;
  settledAt?: Date | string | null;
}

/**
 * Computes interest in paise for a sub-interval [fromDate, toDate) using the exact
 * configured ratePeriod, dayCountConvention, and roundingMode.
 * Never assumes monthly and yearly rates are interchangeable.
 */
export function calculateIntervalInterestPaise(params: {
  principalPaise: number;
  ratePercent: number;
  ratePeriod: RatePeriod;
  dayCountConvention: DayCountConvention;
  roundingMode: RoundingMode;
  fromDate: Date;
  toDate: Date;
}): number {
  const {
    principalPaise,
    ratePercent,
    ratePeriod,
    dayCountConvention,
    roundingMode,
    fromDate,
    toDate,
  } = params;

  if (principalPaise <= 0 || ratePercent <= 0) return 0;
  const totalDays = diffDaysUTC(fromDate, toDate);
  if (totalDays <= 0) return 0;

  // Convert to annual rate when needed, or keep monthly rate for 30/360
  if (dayCountConvention === "30_360") {
    // Under 30/360: 1 month = 30 days, 1 year = 360 days
    const days30360 = calc30360Days(fromDate, toDate);
    if (ratePeriod === "per_month") {
      // ratePercent per 30 days
      const raw = multiplyPaiseByRate(principalPaise, days30360, 30, ratePercent);
      return roundPaise(raw, roundingMode);
    } else {
      // per_year: ratePercent per 360 days
      const raw = multiplyPaiseByRate(principalPaise, days30360, 360, ratePercent);
      return roundPaise(raw, roundingMode);
    }
  }

  if (dayCountConvention === "actual_365") {
    const annualRatePercent = ratePeriod === "per_month" ? ratePercent * 12 : ratePercent;
    const raw = multiplyPaiseByRate(principalPaise, totalDays, 365, annualRatePercent);
    return roundPaise(raw, roundingMode);
  }

  // actual_actual: split across calendar year boundaries so leap-year days (366) vs 365 are exact
  const annualRatePercent = ratePeriod === "per_month" ? ratePercent * 12 : ratePercent;
  let cursor = fromDate;
  let accumulatedRaw = 0;

  while (diffDaysUTC(cursor, toDate) > 0) {
    const year = cursor.getUTCFullYear();
    const nextJan1 = new Date(Date.UTC(year + 1, 0, 1, 0, 0, 0, 0));
    const segmentEnd = diffDaysUTC(toDate, nextJan1) > 0 ? toDate : nextJan1;
    const segDays = diffDaysUTC(cursor, segmentEnd);
    const yearDenom = isLeapYearUTC(year) ? 366 : 365;
    accumulatedRaw += multiplyPaiseByRate(principalPaise, segDays, yearDenom, annualRatePercent);
    cursor = segmentEnd;
  }

  return roundPaise(accumulatedRaw, roundingMode);
}

/**
 * Standard 30/360 US/European month-day count for clean monthly/yearly schedule steps.
 */
export function calc30360Days(fromDate: Date, toDate: Date): number {
  const y1 = fromDate.getUTCFullYear();
  const m1 = fromDate.getUTCMonth() + 1;
  const d1 = Math.min(fromDate.getUTCDate(), 30);

  const y2 = toDate.getUTCFullYear();
  const m2 = toDate.getUTCMonth() + 1;
  let d2 = toDate.getUTCDate();
  if (d2 === 31 && d1 === 30) {
    d2 = 30;
  }

  return (y2 - y1) * 360 + (m2 - m1) * 30 + (d2 - d1);
}

/**
 * Calculates exact single-period scheduled interest (e.g. 1 month or 1 year)
 * given a principal amount and loan conventions.
 */
export function calculatePeriodInterestPaise(params: {
  principalPaise: number;
  ratePercent: number;
  ratePeriod: RatePeriod;
  collectionFrequency: CollectionFrequency;
  dayCountConvention: DayCountConvention;
  roundingMode: RoundingMode;
  periodStart: Date;
  periodEnd: Date;
}): number {
  const {
    principalPaise,
    ratePercent,
    ratePeriod,
    collectionFrequency,
    dayCountConvention,
    roundingMode,
    periodStart,
    periodEnd,
  } = params;

  if (principalPaise <= 0 || ratePercent <= 0) return 0;

  // Exact period shortcuts for 30/360 so e.g. Jan 31 -> Feb 28 still yields exact 1-month interest
  if (dayCountConvention === "30_360") {
    if (collectionFrequency === "monthly") {
      const effectiveMonthlyRate =
        ratePeriod === "per_month" ? ratePercent : ratePercent / 12;
      const raw = multiplyPaiseByRate(principalPaise, 1, 1, effectiveMonthlyRate);
      return roundPaise(raw, roundingMode);
    }
    // yearly collection
    const effectiveAnnualRate =
      ratePeriod === "per_year" ? ratePercent : ratePercent * 12;
    const raw = multiplyPaiseByRate(principalPaise, 1, 1, effectiveAnnualRate);
    return roundPaise(raw, roundingMode);
  }

  return calculateIntervalInterestPaise({
    principalPaise,
    ratePercent,
    ratePeriod,
    dayCountConvention,
    roundingMode,
    fromDate: periodStart,
    toDate: periodEnd,
  });
}

/**
 * Computes net verified ledger totals from an array of payment/reversal/adjustment entries.
 */
export function summarizeLedger(entries: LedgerEntryForCalc[]) {
  let netPrincipalPaidPaise = 0;
  let netInterestPaidPaise = 0;
  let netFeesAssessedPaise = 0;
  let netFeesPaidPaise = 0;
  let netCreditsPaise = 0;
  let netCashPaidPaise = 0;
  let lastPaymentDate: Date | null = null;

  for (const entry of entries) {
    if (entry.entryKind === "fee_charge") {
      netFeesAssessedPaise += entry.amountPaise;
      continue;
    }
    netCashPaidPaise += entry.amountPaise;
    if (entry.entryKind === "credit_note" || entry.paymentType === "credit") {
      netCreditsPaise += entry.amountPaise;
      continue;
    }

    netPrincipalPaidPaise += entry.principalAllocatedPaise;
    netInterestPaidPaise += entry.interestAllocatedPaise;
    netFeesPaidPaise += entry.feeAllocatedPaise;
    netCreditsPaise += entry.excessCreditPaise ?? 0;
    netCreditsPaise -= entry.creditAppliedPaise;

    if (entry.entryKind === "payment" && entry.amountPaise > 0) {
      const dt =
        typeof entry.paymentDate === "string"
          ? new Date(entry.paymentDate)
          : entry.paymentDate;
      if (!lastPaymentDate || dt.getTime() > lastPaymentDate.getTime()) {
        lastPaymentDate = dt;
      }
    }
  }

  return {
    totalPrincipalPaidPaise: Math.max(0, netPrincipalPaidPaise),
    totalInterestPaidPaise: Math.max(0, netInterestPaidPaise),
    totalFeesAssessedPaise: Math.max(0, netFeesAssessedPaise),
    totalFeesPaidPaise: Math.max(0, netFeesPaidPaise),
    totalCreditsPaise: Math.max(0, netCreditsPaise),
    totalCashPaidPaise: Math.max(0, netCashPaidPaise),
    lastPaymentDate,
  };
}

/**
 * Computes total interest accrued from loan startDate up to asOfDate,
 * handling simple_original vs simple_reducing (splitting at principal repayment dates)
 * and earlySettlementRule (pro_rata_days vs full_period vs no_penalty).
 */
export function calculateAccruedInterestUpToDate(params: {
  loan: LoanForCalc;
  entries: LedgerEntryForCalc[];
  asOfDate: Date | string;
  timeZone?: string;
  applyEarlySettlementRule?: boolean;
}): number {
  const {
    loan,
    entries,
    asOfDate,
    timeZone = DEFAULT_TIMEZONE,
    applyEarlySettlementRule = false,
  } = params;

  const startUTC = parseBusinessDateUTC(loan.startDate, timeZone);
  const endUTC = parseBusinessDateUTC(asOfDate, timeZone);
  if (diffDaysUTC(startUTC, endUTC) <= 0) return 0;

  if (loan.interestMethod === "simple_original" || loan.interestMethod === "emi_flat") {
    if (applyEarlySettlementRule && loan.earlySettlementRule === "full_period") {
      const monthsStep = loan.collectionFrequency === "monthly" ? 1 : 12;
      let cursor = startUTC;
      let total = 0;
      while (diffDaysUTC(cursor, endUTC) > 0) {
        const nextEnd = addMonthsUTC(cursor, monthsStep);
        total += calculatePeriodInterestPaise({
          principalPaise: loan.principalPaise,
          ratePercent: loan.ratePercent,
          ratePeriod: loan.ratePeriod,
          collectionFrequency: loan.collectionFrequency,
          dayCountConvention: loan.dayCountConvention,
          roundingMode: loan.roundingMode,
          periodStart: cursor,
          periodEnd: nextEnd,
        });
        cursor = nextEnd;
      }
      return total;
    }

    // Pro-rata across completed periods + remaining days for 30/360 or direct interval for actual_*
    if (loan.dayCountConvention === "30_360") {
      const monthsStep = loan.collectionFrequency === "monthly" ? 1 : 12;
      let cursor = startUTC;
      let total = 0;
      while (true) {
        const nextEnd = addMonthsUTC(cursor, monthsStep);
        if (diffDaysUTC(nextEnd, endUTC) >= 0) {
          total += calculatePeriodInterestPaise({
            principalPaise: loan.principalPaise,
            ratePercent: loan.ratePercent,
            ratePeriod: loan.ratePeriod,
            collectionFrequency: loan.collectionFrequency,
            dayCountConvention: loan.dayCountConvention,
            roundingMode: loan.roundingMode,
            periodStart: cursor,
            periodEnd: nextEnd,
          });
          cursor = nextEnd;
        } else {
          if (diffDaysUTC(cursor, endUTC) > 0) {
            total += calculateIntervalInterestPaise({
              principalPaise: loan.principalPaise,
              ratePercent: loan.ratePercent,
              ratePeriod: loan.ratePeriod,
              dayCountConvention: loan.dayCountConvention,
              roundingMode: loan.roundingMode,
              fromDate: cursor,
              toDate: endUTC,
            });
          }
          break;
        }
      }
      return total;
    }

    return calculateIntervalInterestPaise({
      principalPaise: loan.principalPaise,
      ratePercent: loan.ratePercent,
      ratePeriod: loan.ratePeriod,
      dayCountConvention: loan.dayCountConvention,
      roundingMode: loan.roundingMode,
      fromDate: startUTC,
      toDate: endUTC,
    });
  }

  // simple_reducing: segment timeline by principal changes (both payments and reversals!)
  const principalEvents = entries
    .filter((e) => e.principalAllocatedPaise !== 0)
    .map((e) => ({
      date: parseBusinessDateUTC(e.paymentDate, timeZone),
      deltaPrincipalPaid: e.principalAllocatedPaise,
    }))
    .filter((e) => diffDaysUTC(startUTC, e.date) >= 0 && diffDaysUTC(e.date, endUTC) > 0)
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  // Combine same-day principal changes
  const changePoints: Array<{ date: Date; delta: number }> = [];
  for (const ev of principalEvents) {
    const last = changePoints[changePoints.length - 1];
    if (last && diffDaysUTC(last.date, ev.date) === 0) {
      last.delta += ev.deltaPrincipalPaid;
    } else {
      changePoints.push({ date: ev.date, delta: ev.deltaPrincipalPaid });
    }
  }

  let currentPrincipal = loan.principalPaise;
  let cursor = startUTC;
  let totalInterest = 0;

  for (const cp of changePoints) {
    if (diffDaysUTC(cursor, cp.date) > 0 && currentPrincipal > 0) {
      totalInterest += calculateIntervalInterestPaise({
        principalPaise: currentPrincipal,
        ratePercent: loan.ratePercent,
        ratePeriod: loan.ratePeriod,
        dayCountConvention: loan.dayCountConvention,
        roundingMode: loan.roundingMode,
        fromDate: cursor,
        toDate: cp.date,
      });
    }
    currentPrincipal = Math.max(0, currentPrincipal - cp.delta);
    cursor = cp.date;
  }

  if (diffDaysUTC(cursor, endUTC) > 0 && currentPrincipal > 0) {
    if (applyEarlySettlementRule && loan.earlySettlementRule === "full_period") {
      // Charge full remaining period from cursor to next period boundary
      const monthsStep = loan.collectionFrequency === "monthly" ? 1 : 12;
      let pStart = startUTC;
      while (diffDaysUTC(addMonthsUTC(pStart, monthsStep), endUTC) > 0) {
        pStart = addMonthsUTC(pStart, monthsStep);
      }
      const pEnd = addMonthsUTC(pStart, monthsStep);
      // Add interest up to pEnd on currentPrincipal for the remaining days of the period
      totalInterest += calculateIntervalInterestPaise({
        principalPaise: currentPrincipal,
        ratePercent: loan.ratePercent,
        ratePeriod: loan.ratePeriod,
        dayCountConvention: loan.dayCountConvention,
        roundingMode: loan.roundingMode,
        fromDate: cursor,
        toDate: pEnd,
      });
    } else {
      totalInterest += calculateIntervalInterestPaise({
        principalPaise: currentPrincipal,
        ratePercent: loan.ratePercent,
        ratePeriod: loan.ratePeriod,
        dayCountConvention: loan.dayCountConvention,
        roundingMode: loan.roundingMode,
        fromDate: cursor,
        toDate: endUTC,
      });
    }
  }

  return totalInterest;
}

/**
 * Returns the effective monthly interest rate as a decimal (e.g. 2% per month -> 0.02, 12% per year -> 0.01).
 */
export function getMonthlyRateDecimal(
  ratePercent: number,
  ratePeriod: RatePeriod
): number {
  if (ratePercent <= 0) return 0;
  return ratePeriod === "per_month" ? ratePercent / 100 : ratePercent / 1200;
}

/**
 * Calculates the Equated Monthly Installment (EMI) in integer paise.
 */
export function calculateMonthlyEmiPaise(params: {
  principalPaise: number;
  ratePercent: number;
  ratePeriod: RatePeriod;
  tenureMonths: number;
  roundingMode?: RoundingMode;
  interestMethod?: InterestMethod;
}): number {
  const {
    principalPaise,
    ratePercent,
    ratePeriod,
    tenureMonths,
    roundingMode = "nearest_rupee",
    interestMethod = "emi_reducing",
  } = params;

  if (principalPaise <= 0 || tenureMonths <= 0) return 0;

  if (interestMethod === "emi_flat") {
    const totalFlatInterestPaise =
      ratePercent <= 0
        ? 0
        : roundPaise(
            multiplyPaiseByRate(
              principalPaise,
              tenureMonths,
              ratePeriod === "per_month" ? 1 : 12,
              ratePercent
            ),
            roundingMode
          );
    return roundPaise((principalPaise + totalFlatInterestPaise) / tenureMonths, roundingMode);
  }

  const r = getMonthlyRateDecimal(ratePercent, ratePeriod);
  if (r <= 0) {
    return roundPaise(principalPaise / tenureMonths, roundingMode);
  }
  const factor = Math.pow(1 + r, tenureMonths);
  const rawEmi = (principalPaise * r * factor) / (factor - 1);
  return roundPaise(rawEmi, roundingMode);
}

/**
 * Generates a full EMI amortization summary & schedule (principal + interest per month).
 * Supports both reducing-balance EMI ("emi_reducing") and flat-rate EMI ("emi_flat").
 */
export function calculateEmiSummary(params: {
  loan: LoanForCalc;
  entries?: LedgerEntryForCalc[];
  asOfDate?: Date | string;
  timeZone?: string;
}): {
  monthlyEmiPaise: number;
  totalInterestPaise: number;
  totalPayablePaise: number;
  schedule: InterestSchedulePeriod[];
} {
  const {
    loan,
    entries = [],
    asOfDate = loan.startDate,
    timeZone = DEFAULT_TIMEZONE,
  } = params;

  const tenureMonths = Math.max(1, loan.tenurePeriods ?? 12);
  const startUTC = parseBusinessDateUTC(loan.startDate, timeZone);
  const todayUTC = parseBusinessDateUTC(asOfDate, timeZone);
  const ledger = summarizeLedger(entries);
  const isFlatEmi = loan.interestMethod === "emi_flat";

  const monthlyEmiPaise = calculateMonthlyEmiPaise({
    principalPaise: loan.principalPaise,
    ratePercent: loan.ratePercent,
    ratePeriod: loan.ratePeriod,
    tenureMonths,
    roundingMode: loan.roundingMode,
    interestMethod: isFlatEmi ? "emi_flat" : "emi_reducing",
  });

  const totalFlatInterestPaise =
    isFlatEmi && loan.ratePercent > 0
      ? roundPaise(
          multiplyPaiseByRate(
            loan.principalPaise,
            tenureMonths,
            loan.ratePeriod === "per_month" ? 1 : 12,
            loan.ratePercent
          ),
          loan.roundingMode
        )
      : 0;
  const flatMonthlyInterestBase = isFlatEmi
    ? roundPaise(totalFlatInterestPaise / tenureMonths, loan.roundingMode)
    : 0;
  const flatMonthlyPrincipalBase = isFlatEmi
    ? roundPaise(loan.principalPaise / tenureMonths, loan.roundingMode)
    : 0;

  let remainingFlatInterest = totalFlatInterestPaise;
  let remainingBalance = loan.principalPaise;
  let remainingInterestPaid = ledger.totalInterestPaidPaise;
  let remainingPrincipalPaid = ledger.totalPrincipalPaidPaise;
  let totalInterestPaise = 0;
  let totalPayablePaise = 0;

  const schedule: InterestSchedulePeriod[] = [];

  for (let i = 1; i <= tenureMonths; i++) {
    const periodStart = addMonthsUTC(startUTC, i - 1);
    const dueDate = addMonthsUTC(startUTC, i);
    const daysInPeriod = diffDaysUTC(periodStart, dueDate);

    const principalBasisPaise = isFlatEmi ? loan.principalPaise : remainingBalance;

    let scheduledInterestPaise = 0;
    let scheduledPrincipalPaise = 0;

    if (isFlatEmi) {
      scheduledInterestPaise =
        i === tenureMonths
          ? remainingFlatInterest
          : Math.min(remainingFlatInterest, flatMonthlyInterestBase);
      remainingFlatInterest = Math.max(0, remainingFlatInterest - scheduledInterestPaise);

      scheduledPrincipalPaise =
        i === tenureMonths
          ? remainingBalance
          : Math.min(remainingBalance, flatMonthlyPrincipalBase);
    } else {
      const rawMonthlyInterest =
        loan.ratePercent <= 0 || remainingBalance <= 0
          ? 0
          : multiplyPaiseByRate(
              remainingBalance,
              1,
              loan.ratePeriod === "per_month" ? 1 : 12,
              loan.ratePercent
            );
      scheduledInterestPaise = roundPaise(rawMonthlyInterest, loan.roundingMode);

      scheduledPrincipalPaise =
        i === tenureMonths
          ? remainingBalance
          : Math.min(remainingBalance, Math.max(0, monthlyEmiPaise - scheduledInterestPaise));
    }

    const totalInstallmentPaise = scheduledPrincipalPaise + scheduledInterestPaise;
    const closingBalancePaise = Math.max(0, remainingBalance - scheduledPrincipalPaise);

    totalInterestPaise += scheduledInterestPaise;
    totalPayablePaise += totalInstallmentPaise;
    remainingBalance = closingBalancePaise;

    const paidInterestPaise = Math.min(scheduledInterestPaise, remainingInterestPaid);
    remainingInterestPaid = Math.max(0, remainingInterestPaid - paidInterestPaise);
    const unpaidInterestPaise = Math.max(0, scheduledInterestPaise - paidInterestPaise);

    const paidPrincipalPaise = Math.min(scheduledPrincipalPaise, remainingPrincipalPaid);
    remainingPrincipalPaid = Math.max(0, remainingPrincipalPaid - paidPrincipalPaise);
    const unpaidPrincipalPaise = Math.max(0, scheduledPrincipalPaise - paidPrincipalPaise);

    let status: InterestSchedulePeriod["status"];
    if (unpaidInterestPaise === 0 && unpaidPrincipalPaise === 0) {
      status = "paid";
    } else if (paidInterestPaise > 0 || paidPrincipalPaise > 0) {
      status =
        diffDaysUTC(addDaysUTC(dueDate, loan.gracePeriodDays), todayUTC) > 0
          ? "overdue"
          : "partial";
    } else if (diffDaysUTC(addDaysUTC(dueDate, loan.gracePeriodDays), todayUTC) > 0) {
      status = "overdue";
    } else if (diffDaysUTC(dueDate, todayUTC) >= 0) {
      status = "due";
    } else {
      status = "upcoming";
    }

    schedule.push({
      periodNumber: i,
      periodStart: formatUTCDateKey(periodStart),
      dueDate: formatUTCDateKey(dueDate),
      principalBasisPaise,
      scheduledInterestPaise,
      scheduledPrincipalPaise,
      totalInstallmentPaise,
      paidInterestPaise,
      paidPrincipalPaise,
      unpaidInterestPaise,
      unpaidPrincipalPaise,
      closingBalancePaise,
      daysInPeriod,
      status,
    });
  }

  return {
    monthlyEmiPaise,
    totalInterestPaise,
    totalPayablePaise,
    schedule,
  };
}

/**
 * Generates an interest (or EMI amortization) schedule for display, overdue detection, and reminders.
 */
export function generateInterestSchedule(params: {
  loan: LoanForCalc;
  entries: LedgerEntryForCalc[];
  asOfDate: Date | string;
  timeZone?: string;
  periodsToGenerate?: number;
}): InterestSchedulePeriod[] {
  const {
    loan,
    entries,
    asOfDate,
    timeZone = DEFAULT_TIMEZONE,
    periodsToGenerate = loan.tenurePeriods ?? 12,
  } = params;

  if (loan.interestMethod === "emi_reducing" || loan.interestMethod === "emi_flat") {
    return calculateEmiSummary({
      loan,
      entries,
      asOfDate,
      timeZone,
    }).schedule;
  }

  const startUTC = parseBusinessDateUTC(loan.startDate, timeZone);
  const todayUTC = parseBusinessDateUTC(asOfDate, timeZone);
  const monthsStep = loan.collectionFrequency === "monthly" ? 1 : 12;
  const ledger = summarizeLedger(entries);

  let remainingInterestPaid = ledger.totalInterestPaidPaise;
  const schedule: InterestSchedulePeriod[] = [];

  // Pre-sort principal events to determine principal basis per period
  const principalEvents = entries
    .filter((e) => e.principalAllocatedPaise !== 0)
    .map((e) => ({
      date: parseBusinessDateUTC(e.paymentDate, timeZone),
      delta: e.principalAllocatedPaise,
    }))
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  // Determine how many periods to show (at least up to today + 2 upcoming periods, capped cleanly)
  let periodCount = Math.max(1, periodsToGenerate);
  const approxMonthsElapsed = Math.max(
    1,
    Math.ceil(diffDaysUTC(startUTC, todayUTC) / (monthsStep * 28)) + 2
  );
  if (!loan.tenurePeriods) {
    periodCount = Math.min(60, Math.max(6, approxMonthsElapsed));
  }

  for (let i = 1; i <= periodCount; i++) {
    const periodStart = addMonthsUTC(startUTC, (i - 1) * monthsStep);
    const dueDate = addMonthsUTC(startUTC, i * monthsStep);
    const daysInPeriod = diffDaysUTC(periodStart, dueDate);

    // Principal basis at period start (or original principal if simple_original)
    let principalBasisPaise = loan.principalPaise;
    if (loan.interestMethod === "simple_reducing") {
      let paidBeforePeriod = 0;
      for (const ev of principalEvents) {
        if (diffDaysUTC(ev.date, periodStart) >= 0) {
          paidBeforePeriod += ev.delta;
        }
      }
      principalBasisPaise = Math.max(0, loan.principalPaise - paidBeforePeriod);
    }

    const scheduledInterestPaise = calculatePeriodInterestPaise({
      principalPaise: principalBasisPaise,
      ratePercent: loan.ratePercent,
      ratePeriod: loan.ratePeriod,
      collectionFrequency: loan.collectionFrequency,
      dayCountConvention: loan.dayCountConvention,
      roundingMode: loan.roundingMode,
      periodStart,
      periodEnd: dueDate,
    });

    const paidInterestPaise = Math.min(scheduledInterestPaise, remainingInterestPaid);
    remainingInterestPaid = Math.max(0, remainingInterestPaid - paidInterestPaise);
    const unpaidInterestPaise = Math.max(0, scheduledInterestPaise - paidInterestPaise);

    let status: InterestSchedulePeriod["status"];
    if (scheduledInterestPaise === 0 || unpaidInterestPaise === 0) {
      status = "paid";
    } else if (paidInterestPaise > 0 && unpaidInterestPaise > 0) {
      status =
        diffDaysUTC(addDaysUTC(dueDate, loan.gracePeriodDays), todayUTC) > 0
          ? "overdue"
          : "partial";
    } else if (diffDaysUTC(addDaysUTC(dueDate, loan.gracePeriodDays), todayUTC) > 0) {
      status = "overdue";
    } else if (diffDaysUTC(dueDate, todayUTC) >= 0) {
      status = "due";
    } else {
      status = "upcoming";
    }

    schedule.push({
      periodNumber: i,
      periodStart: formatUTCDateKey(periodStart),
      dueDate: formatUTCDateKey(dueDate),
      principalBasisPaise,
      scheduledInterestPaise,
      scheduledPrincipalPaise: 0,
      totalInstallmentPaise: scheduledInterestPaise,
      paidInterestPaise,
      paidPrincipalPaise: 0,
      unpaidInterestPaise,
      unpaidPrincipalPaise: 0,
      closingBalancePaise: principalBasisPaise,
      daysInPeriod,
      status,
    });

    if (principalBasisPaise === 0 && unpaidInterestPaise === 0) {
      break;
    }
  }

  return schedule;
}

export function computeOverpaymentSummary(params: {
  loan: LoanForCalc;
  entries: LedgerEntryForCalc[];
  schedule: InterestSchedulePeriod[];
  timeZone?: string;
}) {
  const { loan, entries, schedule, timeZone = DEFAULT_TIMEZONE } = params;
  const ledger = summarizeLedger(entries);
  const scheduledTotalInterestPaise = schedule.reduce(
    (sum, p) => sum + p.scheduledInterestPaise,
    0
  );
  const baseScheduleInterestPaise =
    loan.tenurePeriods && scheduledTotalInterestPaise === 0
      ? generateInterestSchedule({
          loan,
          entries: [],
          asOfDate: loan.startDate,
          timeZone,
        }).reduce((sum, p) => sum + p.scheduledInterestPaise, 0)
      : scheduledTotalInterestPaise;

  const effectiveScheduleInterestPaise =
    scheduledTotalInterestPaise > 0
      ? scheduledTotalInterestPaise
      : baseScheduleInterestPaise;

  const excessInterestOverSchedulePaise = loan.tenurePeriods
    ? Math.max(0, ledger.totalInterestPaidPaise - effectiveScheduleInterestPaise)
    : 0;

  return {
    ...ledger,
    scheduledTotalInterestPaise: effectiveScheduleInterestPaise,
    effectiveInterestPaidPaise: Math.max(
      0,
      ledger.totalInterestPaidPaise - excessInterestOverSchedulePaise
    ),
    effectiveCreditsPaise: Math.max(
      0,
      ledger.totalCreditsPaise + excessInterestOverSchedulePaise
    ),
  };
}

/**
 * Computes a dated settlement quote:
 * Settlement = Outstanding Principal + Accrued Unpaid Interest + Agreed Fees - Credits/Advances
 */
export function calculateSettlementQuote(params: {
  loan: LoanForCalc;
  entries: LedgerEntryForCalc[];
  asOfDate: Date | string;
  timeZone?: string;
}): SettlementQuote {
  const { loan, entries, asOfDate, timeZone = DEFAULT_TIMEZONE } = params;
  const schedule = generateInterestSchedule({
    loan,
    entries,
    asOfDate,
    timeZone,
  });
  const summary = computeOverpaymentSummary({ loan, entries, schedule });
  const outstandingPrincipalPaise = Math.max(
    0,
    loan.principalPaise - summary.totalPrincipalPaidPaise
  );

  const totalAccrued = calculateAccruedInterestUpToDate({
    loan,
    entries,
    asOfDate,
    timeZone,
    applyEarlySettlementRule: true,
  });

  const accruedUnpaidInterestPaise = Math.max(
    0,
    totalAccrued - summary.totalInterestPaidPaise
  );
  const agreedFeesDuePaise = Math.max(
    0,
    summary.totalFeesAssessedPaise - summary.totalFeesPaidPaise
  );
  const creditsAvailablePaise = summary.effectiveCreditsPaise;

  const rawTotal =
    outstandingPrincipalPaise +
    accruedUnpaidInterestPaise +
    agreedFeesDuePaise -
    creditsAvailablePaise;
  const totalSettlementPaise = Math.max(0, rawTotal);

  const asOfKey = formatUTCDateKey(parseBusinessDateUTC(asOfDate, timeZone));

  return {
    asOfDate: asOfKey,
    outstandingPrincipalPaise,
    accruedUnpaidInterestPaise,
    agreedFeesDuePaise,
    creditsAvailablePaise,
    totalSettlementPaise,
    breakdownNote: `${
      loan.interestMethod === "emi_flat"
        ? "Flat-rate EMI"
        : loan.interestMethod === "emi_reducing"
          ? "Reducing-balance EMI"
          : loan.interestMethod === "simple_reducing"
            ? "Reducing"
            : "Original"
    } principal, ${loan.dayCountConvention.replace("_", "/")} day-count, ${loan.earlySettlementRule.replace(/_/g, " ")} rule`,
  };
}

/**
 * Allocates a payment across fees, interest, and principal according to loan rules.
 */
export function allocatePayment(params: {
  paymentType: PaymentType;
  amountPaise: number;
  outstandingPrincipalPaise: number;
  accruedUnpaidInterestPaise: number;
  remainingScheduledInterestPaise?: number;
  agreedFeesDuePaise: number;
  allocationOrder: AllocationOrder;
  customAllocation?: {
    interestPaise?: number;
    principalPaise?: number;
    feePaise?: number;
  };
}): {
  principalAllocatedPaise: number;
  interestAllocatedPaise: number;
  feeAllocatedPaise: number;
  unallocatedCreditPaise: number;
} {
  const {
    paymentType,
    amountPaise,
    outstandingPrincipalPaise,
    accruedUnpaidInterestPaise,
    remainingScheduledInterestPaise,
    agreedFeesDuePaise,
    allocationOrder,
    customAllocation,
  } = params;

  if (amountPaise <= 0) {
    return {
      principalAllocatedPaise: 0,
      interestAllocatedPaise: 0,
      feeAllocatedPaise: 0,
      unallocatedCreditPaise: 0,
    };
  }

  if (
    customAllocation &&
    (customAllocation.interestPaise !== undefined ||
      customAllocation.principalPaise !== undefined ||
      customAllocation.feePaise !== undefined)
  ) {
    const i = Math.max(0, Math.round(customAllocation.interestPaise ?? 0));
    const p = Math.min(
      outstandingPrincipalPaise,
      Math.max(0, Math.round(customAllocation.principalPaise ?? 0))
    );
    const f = Math.max(0, Math.round(customAllocation.feePaise ?? 0));
    const sum = i + p + f;
    if (sum === amountPaise) {
      return {
        principalAllocatedPaise: p,
        interestAllocatedPaise: i,
        feeAllocatedPaise: f,
        unallocatedCreditPaise: 0,
      };
    }
  }

  if (paymentType === "interest") {
    if (
      remainingScheduledInterestPaise !== undefined &&
      amountPaise > remainingScheduledInterestPaise
    ) {
      return {
        principalAllocatedPaise: 0,
        interestAllocatedPaise: remainingScheduledInterestPaise,
        feeAllocatedPaise: 0,
        unallocatedCreditPaise: amountPaise - remainingScheduledInterestPaise,
      };
    }
    return {
      principalAllocatedPaise: 0,
      interestAllocatedPaise: amountPaise,
      feeAllocatedPaise: 0,
      unallocatedCreditPaise: 0,
    };
  }

  if (paymentType === "principal") {
    const principalAlloc = Math.min(amountPaise, outstandingPrincipalPaise);
    return {
      principalAllocatedPaise: principalAlloc,
      interestAllocatedPaise: 0,
      feeAllocatedPaise: 0,
      unallocatedCreditPaise: Math.max(0, amountPaise - principalAlloc),
    };
  }

  if (paymentType === "fee") {
    return {
      principalAllocatedPaise: 0,
      interestAllocatedPaise: 0,
      feeAllocatedPaise: amountPaise,
      unallocatedCreditPaise: 0,
    };
  }

  // partial or settlement: follow configured allocationOrder
  let remaining = amountPaise;
  let feeAllocatedPaise = 0;
  let interestAllocatedPaise = 0;
  let principalAllocatedPaise = 0;

  const order: Array<"fees" | "interest" | "principal"> =
    allocationOrder === "fees_interest_principal"
      ? ["fees", "interest", "principal"]
      : allocationOrder === "interest_first"
        ? ["interest", "fees", "principal"]
        : ["principal", "interest", "fees"];

  for (const bucket of order) {
    if (remaining <= 0) break;
    if (bucket === "fees" && agreedFeesDuePaise > 0) {
      const take = Math.min(remaining, agreedFeesDuePaise);
      feeAllocatedPaise += take;
      remaining -= take;
    } else if (bucket === "interest" && accruedUnpaidInterestPaise > 0) {
      const take = Math.min(remaining, accruedUnpaidInterestPaise);
      interestAllocatedPaise += take;
      remaining -= take;
    } else if (bucket === "principal" && outstandingPrincipalPaise > 0) {
      const take = Math.min(remaining, outstandingPrincipalPaise);
      principalAllocatedPaise += take;
      remaining -= take;
    }
  }

  // Any remaining overpayment on settlement/partial defaults to principal if principal remains,
  // otherwise interest advance if interest-only, else unallocated credit
  if (remaining > 0) {
    if (outstandingPrincipalPaise > principalAllocatedPaise) {
      const extraP = Math.min(
        remaining,
        outstandingPrincipalPaise - principalAllocatedPaise
      );
      principalAllocatedPaise += extraP;
      remaining -= extraP;
    }
    if (remaining > 0 && paymentType === "settlement") {
      interestAllocatedPaise += remaining;
      remaining = 0;
    }
  }

  return {
    principalAllocatedPaise,
    interestAllocatedPaise,
    feeAllocatedPaise,
    unallocatedCreditPaise: remaining,
  };
}

/**
 * Reconciles a loan's cached balances, nextDueDate, and status from its verified ledger entries.
 */
export function reconcileLoanFromLedger(params: {
  loan: LoanForCalc;
  entries: LedgerEntryForCalc[];
  asOfDate: Date | string;
  timeZone?: string;
  explicitSettled?: boolean;
}) {
  const {
    loan,
    entries,
    asOfDate,
    timeZone = DEFAULT_TIMEZONE,
    explicitSettled = false,
  } = params;

  const schedule = generateInterestSchedule({
    loan,
    entries,
    asOfDate,
    timeZone,
  });
  const summary = computeOverpaymentSummary({ loan, entries, schedule });
  const outstandingPrincipalPaise = Math.max(
    0,
    loan.principalPaise - summary.totalPrincipalPaidPaise
  );

  const firstUnpaidPeriod = schedule.find(
    (p) => p.unpaidInterestPaise > 0 || p.unpaidPrincipalPaise > 0
  );
  const hasOverdue = schedule.some((p) => p.status === "overdue");
  const startUTC = parseBusinessDateUTC(loan.startDate, timeZone);
  const monthsStep = loan.collectionFrequency === "monthly" ? 1 : 12;
  const fallbackDueDate = addMonthsUTC(startUTC, monthsStep);
  const nextDueDate = firstUnpaidPeriod
    ? parseBusinessDateUTC(firstUnpaidPeriod.dueDate, timeZone)
    : fallbackDueDate;

  let status: LoanStatus = "active";
  if (explicitSettled || loan.settledAt) {
    status = outstandingPrincipalPaise === 0 ? "settled" : hasOverdue ? "overdue" : "active";
  } else if (outstandingPrincipalPaise === 0) {
    const unpaid = schedule.reduce(
      (acc, p) => acc + p.unpaidInterestPaise + p.unpaidPrincipalPaise,
      0
    );
    status = unpaid === 0 ? "closed" : hasOverdue ? "overdue" : "active";
  } else if (hasOverdue) {
    status = "overdue";
  }

  return {
    ...summary,
    totalInterestPaidPaise: summary.effectiveInterestPaidPaise,
    totalCreditsPaise: summary.effectiveCreditsPaise,
    outstandingPrincipalPaise,
    nextDueDate,
    status,
    schedule,
  };
}
