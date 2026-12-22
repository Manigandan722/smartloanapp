import { describe, it, expect } from "vitest";
import { formatINR, rupeesToPaise, paiseToRupees } from "@/lib/calculations/money";
import {
  allocatePayment,
  calculateAccruedInterestUpToDate,
  calculateEmiSummary,
  calculateIntervalInterestPaise,
  calculateMonthlyEmiPaise,
  calculatePeriodInterestPaise,
  calculateSettlementQuote,
  reconcileLoanFromLedger,
  type LedgerEntryForCalc,
  type LoanForCalc,
} from "@/lib/calculations/interest";
import { parseBusinessDateUTC } from "@/lib/timezone";

describe("Money & INR Formatting (Integer Paise)", () => {
  it("converts rupees to integer paise without floating point drift", () => {
    expect(rupeesToPaise(100000)).toBe(10_000_000);
    expect(rupeesToPaise("19.99")).toBe(1999);
    expect(rupeesToPaise("0.1")).toBe(10);
    expect(paiseToRupees(1999)).toBe(19.99);
  });

  it("formats Indian Rupee numbering system cleanly", () => {
    expect(formatINR(485_000_000)).toBe("₹48,50,000");
    expect(formatINR(200_000)).toBe("₹2,000");
  });
});

describe("Interest & Repayment Rules (Section 5)", () => {
  it("calculates simple interest example: ₹100,000 at 2% per month = ₹2,000", () => {
    const start = parseBusinessDateUTC("2026-01-01");
    const end = parseBusinessDateUTC("2026-02-01");
    const interest = calculatePeriodInterestPaise({
      principalPaise: rupeesToPaise(100000),
      ratePercent: 2,
      ratePeriod: "per_month",
      collectionFrequency: "monthly",
      dayCountConvention: "30_360",
      roundingMode: "exact_paise",
      periodStart: start,
      periodEnd: end,
    });
    expect(interest).toBe(rupeesToPaise(2000));
  });

  it("distinguishes per_month vs per_year rates accurately (never interchangeable)", () => {
    const start = parseBusinessDateUTC("2026-01-01");
    const end = parseBusinessDateUTC("2026-02-01");

    const monthly2Pct = calculatePeriodInterestPaise({
      principalPaise: rupeesToPaise(100000),
      ratePercent: 2,
      ratePeriod: "per_month",
      collectionFrequency: "monthly",
      dayCountConvention: "30_360",
      roundingMode: "exact_paise",
      periodStart: start,
      periodEnd: end,
    });

    const annual24Pct = calculatePeriodInterestPaise({
      principalPaise: rupeesToPaise(100000),
      ratePercent: 24,
      ratePeriod: "per_year",
      collectionFrequency: "monthly",
      dayCountConvention: "30_360",
      roundingMode: "exact_paise",
      periodStart: start,
      periodEnd: end,
    });

    const annual2Pct = calculatePeriodInterestPaise({
      principalPaise: rupeesToPaise(100000),
      ratePercent: 2,
      ratePeriod: "per_year",
      collectionFrequency: "monthly",
      dayCountConvention: "30_360",
      roundingMode: "exact_paise",
      periodStart: start,
      periodEnd: end,
    });

    expect(monthly2Pct).toBe(200_000);
    expect(annual24Pct).toBe(200_000);
    expect(annual2Pct).not.toBe(monthly2Pct);
  });

  it("handles leap year actual/actual day-count accurately (2024 leap year 366 vs 2025 365)", () => {
    const leapYearInterest = calculateIntervalInterestPaise({
      principalPaise: rupeesToPaise(100000),
      ratePercent: 12,
      ratePeriod: "per_year",
      dayCountConvention: "actual_actual",
      roundingMode: "exact_paise",
      fromDate: parseBusinessDateUTC("2024-01-01"),
      toDate: parseBusinessDateUTC("2025-01-01"), // 366 days in 2024
    });

    const nonLeapInterest = calculateIntervalInterestPaise({
      principalPaise: rupeesToPaise(100000),
      ratePercent: 12,
      ratePeriod: "per_year",
      dayCountConvention: "actual_actual",
      roundingMode: "exact_paise",
      fromDate: parseBusinessDateUTC("2025-01-01"),
      toDate: parseBusinessDateUTC("2026-01-01"), // 365 days in 2025
    });

    expect(leapYearInterest).toBe(rupeesToPaise(12000));
    expect(nonLeapInterest).toBe(rupeesToPaise(12000));
  });

  it("calculates reducing principal interest accurately across mid-month partial principal repayment", () => {
    const loan: LoanForCalc = {
      principalPaise: rupeesToPaise(100000),
      ratePercent: 2,
      ratePeriod: "per_month",
      collectionFrequency: "monthly",
      interestMethod: "simple_reducing",
      dayCountConvention: "30_360",
      roundingMode: "exact_paise",
      gracePeriodDays: 5,
      allocationOrder: "fees_interest_principal",
      earlySettlementRule: "pro_rata_days",
      startDate: "2026-01-01",
    };

    const entries: LedgerEntryForCalc[] = [
      {
        entryKind: "payment",
        paymentType: "principal",
        amountPaise: rupeesToPaise(50000),
        principalAllocatedPaise: rupeesToPaise(50000),
        interestAllocatedPaise: 0,
        feeAllocatedPaise: 0,
        creditAppliedPaise: 0,
        paymentDate: "2026-01-16", // 15 days at 100k + 15 days at 50k
      },
    ];

    const accrued = calculateAccruedInterestUpToDate({
      loan,
      entries,
      asOfDate: "2026-02-01",
    });

    // 15/30 * 2000 = 1000, 15/30 * 1000 = 500 -> total ₹1,500
    expect(accrued).toBe(rupeesToPaise(1500));
  });

  it("computes dated settlement quote with fees and credits and supports ledger reversals", () => {
    const loan: LoanForCalc = {
      principalPaise: rupeesToPaise(100000),
      ratePercent: 2,
      ratePeriod: "per_month",
      collectionFrequency: "monthly",
      interestMethod: "simple_reducing",
      dayCountConvention: "30_360",
      roundingMode: "nearest_rupee",
      gracePeriodDays: 5,
      allocationOrder: "fees_interest_principal",
      earlySettlementRule: "pro_rata_days",
      startDate: "2026-01-01",
    };

    const entries: LedgerEntryForCalc[] = [
      {
        entryKind: "payment",
        paymentType: "interest",
        amountPaise: rupeesToPaise(2000),
        principalAllocatedPaise: 0,
        interestAllocatedPaise: rupeesToPaise(2000),
        feeAllocatedPaise: 0,
        creditAppliedPaise: 0,
        paymentDate: "2026-02-01",
      },
      {
        entryKind: "credit_note",
        paymentType: "credit",
        amountPaise: rupeesToPaise(500),
        principalAllocatedPaise: 0,
        interestAllocatedPaise: 0,
        feeAllocatedPaise: 0,
        creditAppliedPaise: 0,
        paymentDate: "2026-02-05",
      },
    ];

    // Quote as of 2026-02-16 (15 days into month 2 = ₹1,000 unpaid interest, ₹500 credit)
    const quote = calculateSettlementQuote({
      loan,
      entries,
      asOfDate: "2026-02-16",
    });

    expect(quote.outstandingPrincipalPaise).toBe(rupeesToPaise(100000));
    expect(quote.accruedUnpaidInterestPaise).toBe(rupeesToPaise(1000));
    expect(quote.creditsAvailablePaise).toBe(rupeesToPaise(500));
    expect(quote.totalSettlementPaise).toBe(rupeesToPaise(100500));

    // Reversal entry restores balances deterministically
    const withReversal: LedgerEntryForCalc[] = [
      ...entries,
      {
        entryKind: "reversal",
        paymentType: "reversal",
        amountPaise: -rupeesToPaise(2000),
        principalAllocatedPaise: 0,
        interestAllocatedPaise: -rupeesToPaise(2000),
        feeAllocatedPaise: 0,
        creditAppliedPaise: 0,
        paymentDate: "2026-02-10",
      },
    ];

    const reconciled = reconcileLoanFromLedger({
      loan,
      entries: withReversal,
      asOfDate: "2026-02-16",
    });

    expect(reconciled.totalInterestPaidPaise).toBe(0);
    expect(reconciled.outstandingPrincipalPaise).toBe(rupeesToPaise(100000));
  });

  it("allocates partial payments strictly according to allocationOrder", () => {
    const alloc = allocatePayment({
      paymentType: "partial",
      amountPaise: rupeesToPaise(3500),
      outstandingPrincipalPaise: rupeesToPaise(100000),
      accruedUnpaidInterestPaise: rupeesToPaise(2000),
      agreedFeesDuePaise: rupeesToPaise(500),
      allocationOrder: "fees_interest_principal",
    });

    expect(alloc.feeAllocatedPaise).toBe(rupeesToPaise(500));
    expect(alloc.interestAllocatedPaise).toBe(rupeesToPaise(2000));
    expect(alloc.principalAllocatedPaise).toBe(rupeesToPaise(1000));
  });
});

describe("EMI Amortization Calculations (3, 6, 12, 24 Months & Custom)", () => {
  it("calculates exact EMI and full amortization for 3, 6, 12, and 24 month tenures", () => {
    for (const months of [3, 6, 12, 24]) {
      const summary = calculateEmiSummary({
        loan: {
          principalPaise: rupeesToPaise(100000),
          ratePercent: 12,
          ratePeriod: "per_year", // 1% per month
          collectionFrequency: "monthly",
          interestMethod: "emi_reducing",
          dayCountConvention: "30_360",
          roundingMode: "nearest_rupee",
          gracePeriodDays: 5,
          allocationOrder: "fees_interest_principal",
          earlySettlementRule: "pro_rata_days",
          startDate: "2026-01-01",
          tenurePeriods: months,
        },
        entries: [],
        asOfDate: "2026-01-01",
      });

      expect(summary.schedule).toHaveLength(months);
      const totalPrincipalScheduled = summary.schedule.reduce(
        (sum, p) => sum + p.scheduledPrincipalPaise,
        0
      );
      expect(totalPrincipalScheduled).toBe(rupeesToPaise(100000));
      expect(summary.schedule[months - 1].closingBalancePaise).toBe(0);
      expect(summary.totalPayablePaise).toBe(
        rupeesToPaise(100000) + summary.totalInterestPaise
      );
    }
  });

  it("handles per_month EMI rate accurately (₹1,00,000 at 2%/month for 12 months)", () => {
    const emi = calculateMonthlyEmiPaise({
      principalPaise: rupeesToPaise(100000),
      ratePercent: 2,
      ratePeriod: "per_month",
      tenureMonths: 12,
      roundingMode: "nearest_rupee",
    });

    // 100000 * 0.02 * 1.02^12 / (1.02^12 - 1) = 9455.96 -> ₹9,456
    expect(emi).toBe(rupeesToPaise(9456));
  });

  it("allocates an EMI payment to interest first and remaining to principal", () => {
    const alloc = allocatePayment({
      paymentType: "emi",
      amountPaise: rupeesToPaise(9456),
      outstandingPrincipalPaise: rupeesToPaise(100000),
      accruedUnpaidInterestPaise: rupeesToPaise(2000),
      agreedFeesDuePaise: 0,
      allocationOrder: "fees_interest_principal",
    });

    expect(alloc.interestAllocatedPaise).toBe(rupeesToPaise(2000));
    expect(alloc.principalAllocatedPaise).toBe(rupeesToPaise(7456));
  });

  it("tracks excess interest overpayment (₹2,000 paid on ₹1,800 6-mo interest -> ₹200 credit balance)", () => {
    const loan: LoanForCalc = {
      principalPaise: rupeesToPaise(10000),
      ratePercent: 3,
      ratePeriod: "per_month",
      collectionFrequency: "monthly",
      interestMethod: "simple_reducing",
      dayCountConvention: "30_360",
      roundingMode: "nearest_rupee",
      gracePeriodDays: 5,
      allocationOrder: "fees_interest_principal",
      earlySettlementRule: "pro_rata_days",
      startDate: "2026-12-22",
      tenurePeriods: 6,
    };

    // 1. Allocating ₹2,000 interest against ₹1,800 remaining scheduled interest produces ₹200 extra credit
    const alloc = allocatePayment({
      paymentType: "interest",
      amountPaise: rupeesToPaise(2000),
      outstandingPrincipalPaise: rupeesToPaise(10000),
      accruedUnpaidInterestPaise: 0,
      remainingScheduledInterestPaise: rupeesToPaise(1800),
      agreedFeesDuePaise: 0,
      allocationOrder: "fees_interest_principal",
    });
    expect(alloc.interestAllocatedPaise).toBe(rupeesToPaise(1800));
    expect(alloc.unallocatedCreditPaise).toBe(rupeesToPaise(200));

    // 2. Settlement quote deducts the ₹200 credit: ₹10,000 - ₹200 = ₹9,800
    const entries: LedgerEntryForCalc[] = [
      {
        entryKind: "payment",
        paymentType: "interest",
        amountPaise: rupeesToPaise(2000),
        principalAllocatedPaise: 0,
        interestAllocatedPaise: rupeesToPaise(1800),
        feeAllocatedPaise: 0,
        creditAppliedPaise: 0,
        excessCreditPaise: rupeesToPaise(200),
        paymentDate: "2026-12-22",
      },
    ];
    const quote = calculateSettlementQuote({
      loan,
      entries,
      asOfDate: "2026-12-22",
    });
    expect(quote.creditsAvailablePaise).toBe(rupeesToPaise(200));
    expect(quote.totalSettlementPaise).toBe(rupeesToPaise(9800));

    // 3. Even if customer pays full ₹10,000 principal (₹12,000 total paid), ₹200 excess credit remains visible after closure
    const withFullPrincipal: LedgerEntryForCalc[] = [
      ...entries,
      {
        entryKind: "payment",
        paymentType: "principal",
        amountPaise: rupeesToPaise(10000),
        principalAllocatedPaise: rupeesToPaise(10000),
        interestAllocatedPaise: 0,
        feeAllocatedPaise: 0,
        creditAppliedPaise: 0,
        excessCreditPaise: 0,
        paymentDate: "2026-12-22",
      },
    ];
    const reconciled = reconcileLoanFromLedger({
      loan,
      entries: withFullPrincipal,
      asOfDate: "2026-12-22",
    });
    expect(reconciled.outstandingPrincipalPaise).toBe(0);
    expect(reconciled.status).toBe("closed");
    expect(reconciled.totalCreditsPaise).toBe(rupeesToPaise(200));

    // 4. Legacy entry where ₹2,000 was already saved directly in interestAllocatedPaise also surfaces ₹200 credit
    const legacyReconciled = reconcileLoanFromLedger({
      loan,
      entries: [
        {
          entryKind: "payment",
          paymentType: "interest",
          amountPaise: rupeesToPaise(2000),
          principalAllocatedPaise: 0,
          interestAllocatedPaise: rupeesToPaise(2000),
          feeAllocatedPaise: 0,
          creditAppliedPaise: 0,
          paymentDate: "2026-12-22",
        },
        withFullPrincipal[1],
      ],
      asOfDate: "2026-12-22",
    });
    expect(legacyReconciled.totalInterestPaidPaise).toBe(rupeesToPaise(1800));
    expect(legacyReconciled.totalCreditsPaise).toBe(rupeesToPaise(200));
  });

  it("calculates Flat-Rate EMI ((Principal + Total Interest) / Months): ₹10,000 + ₹1,800 / 6 months", () => {
    const emiNearest = calculateMonthlyEmiPaise({
      principalPaise: rupeesToPaise(10000),
      ratePercent: 3,
      ratePeriod: "per_month",
      tenureMonths: 6,
      roundingMode: "nearest_rupee",
      interestMethod: "emi_flat",
    });
    expect(emiNearest).toBe(rupeesToPaise(1967));

    const emiExact = calculateMonthlyEmiPaise({
      principalPaise: rupeesToPaise(10000),
      ratePercent: 3,
      ratePeriod: "per_month",
      tenureMonths: 6,
      roundingMode: "exact_paise",
      interestMethod: "emi_flat",
    });
    expect(emiExact).toBe(196667); // ₹1,966.67

    const summary = calculateEmiSummary({
      loan: {
        principalPaise: rupeesToPaise(10000),
        ratePercent: 3,
        ratePeriod: "per_month",
        collectionFrequency: "monthly",
        interestMethod: "emi_flat",
        dayCountConvention: "30_360",
        roundingMode: "nearest_rupee",
        gracePeriodDays: 5,
        allocationOrder: "fees_interest_principal",
        earlySettlementRule: "pro_rata_days",
        startDate: "2026-12-22",
        tenurePeriods: 6,
      },
      entries: [],
      asOfDate: "2026-12-22",
    });

    expect(summary.schedule).toHaveLength(6);
    expect(summary.totalInterestPaise).toBe(rupeesToPaise(1800));
    expect(summary.totalPayablePaise).toBe(rupeesToPaise(11800));
    expect(
      summary.schedule.reduce((s, p) => s + p.scheduledPrincipalPaise, 0)
    ).toBe(rupeesToPaise(10000));
    expect(summary.schedule[0].scheduledInterestPaise).toBe(rupeesToPaise(300));
    expect(summary.schedule[5].closingBalancePaise).toBe(0);
  });
});
