"use server";

import { revalidatePath } from "next/cache";
import { connectDB } from "@/lib/mongodb";
import { requireAuth } from "@/lib/auth";
import { Customer } from "@/models/Customer";
import { Loan } from "@/models/Loan";
import { Payment } from "@/models/Payment";
import { getNextSequence } from "@/models/Counter";
import { createLoanSchema, type CreateLoanInput } from "@/schemas/loan";
import { rupeesToPaise } from "@/lib/calculations/money";
import {
  calculateAccruedInterestUpToDate,
  calculatePeriodInterestPaise,
  calculateSettlementQuote,
  generateInterestSchedule,
  reconcileLoanFromLedger,
} from "@/lib/calculations/interest";
import { addMonthsUTC, parseBusinessDateUTC, toBusinessDateKey } from "@/lib/timezone";
import { getBusinessSettings } from "@/lib/settings-helper";
import { recordAuditLog } from "@/lib/audit";

export async function listLoans(params?: { status?: string; search?: string }) {
  await requireAuth();
  await connectDB();

  const settings = await getBusinessSettings();
  const timeZone = settings.timezone || "Asia/Kolkata";
  const todayKey = toBusinessDateKey(new Date(), timeZone);

  const filter: Record<string, unknown> = {};
  if (params?.status && params.status !== "all") {
    filter.status = params.status;
  }

  const loans = await Loan.find(filter).sort({ createdAt: -1 }).lean();
  const customerIds = [...new Set(loans.map((l) => String(l.customerId)))];
  const customers = await Customer.find({ _id: { $in: customerIds } }).lean();
  const customerMap = new Map(customers.map((c) => [String(c._id), c]));

  const q = params?.search?.trim().toLowerCase();

  const rows = loans
    .map((l) => {
      const cust = customerMap.get(String(l.customerId));
      const startUTC = parseBusinessDateUTC(l.startDate, timeZone);
      const monthsStep = l.collectionFrequency === "monthly" ? 1 : 12;
      const periodEnd = addMonthsUTC(startUTC, monthsStep);

      const scheduledPeriodInterestPaise = calculatePeriodInterestPaise({
        principalPaise:
          l.interestMethod === "simple_reducing"
            ? l.outstandingPrincipalPaise
            : l.principalPaise,
        ratePercent: l.ratePercent,
        ratePeriod: l.ratePeriod,
        collectionFrequency: l.collectionFrequency,
        dayCountConvention: l.dayCountConvention,
        roundingMode: l.roundingMode,
        periodStart: startUTC,
        periodEnd,
      });

      return {
        id: String(l._id),
        loanNumber: l.loanNumber,
        customerId: String(l.customerId),
        customerName: cust?.name || "Unknown",
        customerPhone: cust?.phone || "",
        customerCode: cust?.customerCode || "",
        principalPaise: l.principalPaise,
        outstandingPrincipalPaise: l.outstandingPrincipalPaise,
        totalPrincipalPaidPaise: l.totalPrincipalPaidPaise,
        totalInterestPaidPaise: l.totalInterestPaidPaise,
        scheduledPeriodInterestPaise,
        ratePercent: l.ratePercent,
        ratePeriod: l.ratePeriod,
        collectionFrequency: l.collectionFrequency,
        interestMethod: l.interestMethod,
        collectionType: l.collectionType,
        dayCountConvention: l.dayCountConvention,
        startDate: toBusinessDateKey(l.startDate, timeZone),
        nextDueDate: toBusinessDateKey(l.nextDueDate, timeZone),
        status: l.status,
        todayKey,
      };
    })
    .filter((row) => {
      if (!q) return true;
      return (
        row.loanNumber.toLowerCase().includes(q) ||
        row.customerName.toLowerCase().includes(q) ||
        row.customerPhone.toLowerCase().includes(q)
      );
    });

  return rows;
}

export async function createLoan(input: CreateLoanInput) {
  const actor = await requireAuth();
  const parsed = createLoanSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || "Invalid loan data" };
  }

  await connectDB();
  const customer = await Customer.findById(parsed.data.customerId);
  if (!customer) {
    return { ok: false as const, error: "Selected customer not found" };
  }

  const settings = await getBusinessSettings();
  const timeZone = settings.timezone || "Asia/Kolkata";
  const principalPaise = rupeesToPaise(parsed.data.principalRupees);
  const startUTC = parseBusinessDateUTC(parsed.data.startDate, timeZone);
  const monthsStep = parsed.data.collectionFrequency === "monthly" ? 1 : 12;
  const nextDueDate = addMonthsUTC(startUTC, monthsStep);
  const maturityDate = parsed.data.tenurePeriods
    ? addMonthsUTC(startUTC, parsed.data.tenurePeriods * monthsStep)
    : undefined;

  const year = startUTC.getUTCFullYear();
  const seq = await getNextSequence(`loan_${year}`);
  const loanNumber = `LN-${year}-${String(seq).padStart(4, "0")}`;

  const lateFeeValue =
    parsed.data.lateFeeEnabled && parsed.data.lateFeeType === "flat_paise"
      ? rupeesToPaise(parsed.data.lateFeeValue)
      : parsed.data.lateFeeEnabled
        ? parsed.data.lateFeeValue
        : 0;

  const loan = await Loan.create({
    loanNumber,
    customerId: customer._id,
    principalPaise,
    ratePercent: parsed.data.ratePercent,
    ratePeriod: parsed.data.ratePeriod,
    collectionFrequency: parsed.data.collectionFrequency,
    interestMethod: parsed.data.interestMethod,
    collectionType: parsed.data.collectionType,
    dayCountConvention: parsed.data.dayCountConvention,
    roundingMode: parsed.data.roundingMode,
    gracePeriodDays: parsed.data.gracePeriodDays,
    lateFeeEnabled: parsed.data.lateFeeEnabled,
    lateFeeType: parsed.data.lateFeeEnabled ? parsed.data.lateFeeType : "none",
    lateFeeValue,
    allocationOrder: parsed.data.allocationOrder,
    earlySettlementRule: parsed.data.earlySettlementRule,
    conventionConfirmed: true,
    conventionConfirmedAt: new Date(),
    startDate: startUTC,
    tenurePeriods: parsed.data.tenurePeriods,
    maturityDate,
    nextDueDate,
    status: "active",
    outstandingPrincipalPaise: principalPaise,
    totalPrincipalPaidPaise: 0,
    totalInterestPaidPaise: 0,
    totalFeesAssessedPaise: 0,
    totalFeesPaidPaise: 0,
    totalCreditsPaise: 0,
    notes: parsed.data.notes || "",
    createdBy: actor.id,
    updatedBy: actor.id,
  });

  await recordAuditLog({
    actor,
    action: "LOAN_CREATED",
    entityType: "loan",
    entityId: String(loan._id),
    summary: `Issued loan ${loan.loanNumber} to ${customer.name} for ₹${parsed.data.principalRupees} at ${parsed.data.ratePercent}% ${parsed.data.ratePeriod === "per_month" ? "per month" : "per year"}`,
    metadata: {
      principalPaise,
      ratePercent: parsed.data.ratePercent,
      ratePeriod: parsed.data.ratePeriod,
      collectionFrequency: parsed.data.collectionFrequency,
      interestMethod: parsed.data.interestMethod,
      dayCountConvention: parsed.data.dayCountConvention,
    },
  });

  revalidatePath("/loans");
  revalidatePath("/dashboard");
  revalidatePath(`/customers/${customer._id}`);
  return { ok: true as const, id: String(loan._id), loanNumber };
}

export async function getLoanDetail(loanId: string, settlementAsOfDate?: string) {
  await requireAuth();
  await connectDB();

  const loan = await Loan.findById(loanId).lean();
  if (!loan) return null;

  const [customer, payments, settings] = await Promise.all([
    Customer.findById(loan.customerId).lean(),
    Payment.find({ loanId: loan._id }).sort({ paymentDate: 1, createdAt: 1 }).lean(),
    getBusinessSettings(),
  ]);

  const timeZone = settings.timezone || "Asia/Kolkata";
  const todayKey = toBusinessDateKey(new Date(), timeZone);
  const asOfKey = settlementAsOfDate || todayKey;

  const calcLoan = {
    principalPaise: loan.principalPaise,
    ratePercent: loan.ratePercent,
    ratePeriod: loan.ratePeriod,
    collectionFrequency: loan.collectionFrequency,
    interestMethod: loan.interestMethod,
    dayCountConvention: loan.dayCountConvention,
    roundingMode: loan.roundingMode,
    gracePeriodDays: loan.gracePeriodDays,
    allocationOrder: loan.allocationOrder,
    earlySettlementRule: loan.earlySettlementRule,
    startDate: loan.startDate,
    tenurePeriods: loan.tenurePeriods,
    settledAt: loan.settledAt,
  };

  const entries = payments.map((p) => ({
    _id: String(p._id),
    entryKind: p.entryKind,
    paymentType: p.paymentType,
    amountPaise: p.amountPaise,
    principalAllocatedPaise: p.principalAllocatedPaise,
    interestAllocatedPaise: p.interestAllocatedPaise,
    feeAllocatedPaise: p.feeAllocatedPaise,
    creditAppliedPaise: p.creditAppliedPaise,
    paymentDate: p.paymentDate,
  }));

  const schedule = generateInterestSchedule({
    loan: calcLoan,
    entries,
    asOfDate: todayKey,
    timeZone,
  });

  const settlementQuote = calculateSettlementQuote({
    loan: calcLoan,
    entries,
    asOfDate: asOfKey,
    timeZone,
  });

  const totalAccruedToday = calculateAccruedInterestUpToDate({
    loan: calcLoan,
    entries,
    asOfDate: todayKey,
    timeZone,
  });

  const reversedIds = new Set(
    payments
      .filter((p) => p.entryKind === "reversal" && p.reversedPaymentId)
      .map((p) => String(p.reversedPaymentId))
  );

  return {
    business: {
      businessName: settings.businessName,
      businessAddress: settings.businessAddress,
      businessPhone: settings.businessPhone,
      businessEmail: settings.businessEmail,
      timezone: timeZone,
    },
    loan: {
      id: String(loan._id),
      loanNumber: loan.loanNumber,
      customerId: String(loan.customerId),
      customerName: customer?.name || "Unknown",
      customerPhone: customer?.phone || "",
      customerAddress: customer?.address || "",
      customerCode: customer?.customerCode || "",
      principalPaise: loan.principalPaise,
      outstandingPrincipalPaise: loan.outstandingPrincipalPaise,
      totalPrincipalPaidPaise: loan.totalPrincipalPaidPaise,
      totalInterestPaidPaise: loan.totalInterestPaidPaise,
      totalFeesAssessedPaise: loan.totalFeesAssessedPaise,
      totalFeesPaidPaise: loan.totalFeesPaidPaise,
      totalCreditsPaise: loan.totalCreditsPaise,
      accruedUnpaidInterestTodayPaise:
        loan.status === "settled" || loan.status === "closed"
          ? 0
          : Math.max(0, totalAccruedToday - loan.totalInterestPaidPaise),
      ratePercent: loan.ratePercent,
      ratePeriod: loan.ratePeriod,
      collectionFrequency: loan.collectionFrequency,
      interestMethod: loan.interestMethod,
      collectionType: loan.collectionType,
      dayCountConvention: loan.dayCountConvention,
      roundingMode: loan.roundingMode,
      gracePeriodDays: loan.gracePeriodDays,
      lateFeeEnabled: loan.lateFeeEnabled,
      lateFeeType: loan.lateFeeType,
      lateFeeValue: loan.lateFeeValue,
      allocationOrder: loan.allocationOrder,
      earlySettlementRule: loan.earlySettlementRule,
      conventionConfirmed: loan.conventionConfirmed,
      startDate: toBusinessDateKey(loan.startDate, timeZone),
      nextDueDate: toBusinessDateKey(loan.nextDueDate, timeZone),
      settledAt: loan.settledAt ? toBusinessDateKey(loan.settledAt, timeZone) : null,
      status: loan.status,
      notes: loan.notes || "",
    },
    schedule,
    settlementQuote,
    payments: [...payments].reverse().map((p) => ({
      id: String(p._id),
      receiptNumber: p.receiptNumber,
      entryKind: p.entryKind,
      paymentType: p.paymentType,
      amountPaise: p.amountPaise,
      principalAllocatedPaise: p.principalAllocatedPaise,
      interestAllocatedPaise: p.interestAllocatedPaise,
      feeAllocatedPaise: p.feeAllocatedPaise,
      creditAppliedPaise: p.creditAppliedPaise,
      paymentDate: toBusinessDateKey(p.paymentDate, timeZone),
      method: p.method,
      reference: p.reference || "",
      notes: p.notes || "",
      reversedPaymentId: p.reversedPaymentId ? String(p.reversedPaymentId) : null,
      reversalReason: p.reversalReason || "",
      isReversed: reversedIds.has(String(p._id)),
      createdByName: p.createdByName,
      createdAt: p.createdAt.toISOString(),
    })),
  };
}

export async function getSettlementQuoteAction(loanId: string, asOfDate: string) {
  await requireAuth();
  await connectDB();

  const loan = await Loan.findById(loanId).lean();
  if (!loan) {
    return { ok: false as const, error: "Loan not found" };
  }
  const settings = await getBusinessSettings();
  const timeZone = settings.timezone || "Asia/Kolkata";

  const payments = await Payment.find({ loanId: loan._id })
    .sort({ paymentDate: 1, createdAt: 1 })
    .lean();

  const quote = calculateSettlementQuote({
    loan: {
      principalPaise: loan.principalPaise,
      ratePercent: loan.ratePercent,
      ratePeriod: loan.ratePeriod,
      collectionFrequency: loan.collectionFrequency,
      interestMethod: loan.interestMethod,
      dayCountConvention: loan.dayCountConvention,
      roundingMode: loan.roundingMode,
      gracePeriodDays: loan.gracePeriodDays,
      allocationOrder: loan.allocationOrder,
      earlySettlementRule: loan.earlySettlementRule,
      startDate: loan.startDate,
      tenurePeriods: loan.tenurePeriods,
      settledAt: loan.settledAt,
    },
    entries: payments.map((p) => ({
      _id: String(p._id),
      entryKind: p.entryKind,
      paymentType: p.paymentType,
      amountPaise: p.amountPaise,
      principalAllocatedPaise: p.principalAllocatedPaise,
      interestAllocatedPaise: p.interestAllocatedPaise,
      feeAllocatedPaise: p.feeAllocatedPaise,
      creditAppliedPaise: p.creditAppliedPaise,
      paymentDate: p.paymentDate,
    })),
    asOfDate,
    timeZone,
  });

  return { ok: true as const, quote };
}

export async function reconcileLoanAction(loanId: string) {
  const actor = await requireAuth();
  await connectDB();

  const loan = await Loan.findById(loanId);
  if (!loan) {
    return { ok: false as const, error: "Loan not found" };
  }
  const settings = await getBusinessSettings();
  const timeZone = settings.timezone || "Asia/Kolkata";
  const todayKey = toBusinessDateKey(new Date(), timeZone);
  const payments = await Payment.find({ loanId: loan._id })
    .sort({ paymentDate: 1, createdAt: 1 })
    .lean();

  const reconciled = reconcileLoanFromLedger({
    loan: {
      principalPaise: loan.principalPaise,
      ratePercent: loan.ratePercent,
      ratePeriod: loan.ratePeriod,
      collectionFrequency: loan.collectionFrequency,
      interestMethod: loan.interestMethod,
      dayCountConvention: loan.dayCountConvention,
      roundingMode: loan.roundingMode,
      gracePeriodDays: loan.gracePeriodDays,
      allocationOrder: loan.allocationOrder,
      earlySettlementRule: loan.earlySettlementRule,
      startDate: loan.startDate,
      tenurePeriods: loan.tenurePeriods,
      settledAt: loan.settledAt,
    },
    entries: payments.map((p) => ({
      _id: String(p._id),
      entryKind: p.entryKind,
      paymentType: p.paymentType,
      amountPaise: p.amountPaise,
      principalAllocatedPaise: p.principalAllocatedPaise,
      interestAllocatedPaise: p.interestAllocatedPaise,
      feeAllocatedPaise: p.feeAllocatedPaise,
      creditAppliedPaise: p.creditAppliedPaise,
      paymentDate: p.paymentDate,
    })),
    asOfDate: todayKey,
    timeZone,
    explicitSettled: loan.status === "settled",
  });

  loan.outstandingPrincipalPaise = reconciled.outstandingPrincipalPaise;
  loan.totalPrincipalPaidPaise = reconciled.totalPrincipalPaidPaise;
  loan.totalInterestPaidPaise = reconciled.totalInterestPaidPaise;
  loan.totalFeesAssessedPaise = reconciled.totalFeesAssessedPaise;
  loan.totalFeesPaidPaise = reconciled.totalFeesPaidPaise;
  loan.totalCreditsPaise = reconciled.totalCreditsPaise;
  loan.lastPaymentDate = reconciled.lastPaymentDate;
  loan.nextDueDate = reconciled.nextDueDate;
  loan.status = reconciled.status;
  await loan.save();

  await recordAuditLog({
    actor,
    action: "LOAN_RECONCILED",
    entityType: "loan",
    entityId: String(loan._id),
    summary: `Reconciled loan ${loan.loanNumber} balances against verified ledger`,
  });

  revalidatePath(`/loans/${loanId}`);
  revalidatePath("/loans");
  revalidatePath("/dashboard");
  return { ok: true as const };
}
