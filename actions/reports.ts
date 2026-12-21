"use server";

import { connectDB } from "@/lib/mongodb";
import { requireAuth } from "@/lib/auth";
import { Customer } from "@/models/Customer";
import { Loan } from "@/models/Loan";
import { Payment } from "@/models/Payment";
import { getBusinessSettings } from "@/lib/settings-helper";
import {
  calculateAccruedInterestUpToDate,
  generateInterestSchedule,
  summarizeLedger,
} from "@/lib/calculations/interest";
import {
  addMonthsUTC,
  diffDaysUTC,
  parseBusinessDateUTC,
  toBusinessDateKey,
} from "@/lib/timezone";

export async function getDashboardData(periodFilter: "this_month" | "this_year" | "all_time" = "this_month") {
  await requireAuth();
  await connectDB();

  const settings = await getBusinessSettings();
  const timeZone = settings.timezone || "Asia/Kolkata";
  const todayKey = toBusinessDateKey(new Date(), timeZone);
  const todayUTC = parseBusinessDateUTC(todayKey, timeZone);

  const [customers, loans, payments] = await Promise.all([
    Customer.find({}).lean(),
    Loan.find({}).lean(),
    Payment.find({}).sort({ paymentDate: 1, createdAt: 1 }).lean(),
  ]);

  const customerMap = new Map(customers.map((c) => [String(c._id), c]));
  const loanMap = new Map(loans.map((l) => [String(l._id), l]));

  const activeLoans = loans.filter((l) => l.status === "active" || l.status === "overdue");
  const activeCount = loans.filter((l) => l.status === "active").length;
  const overdueCount = loans.filter((l) => l.status === "overdue").length;
  const closedCount = loans.filter((l) => l.status === "closed" || l.status === "settled").length;

  const totalOutstandingPrincipalPaise = activeLoans.reduce(
    (sum, l) => sum + l.outstandingPrincipalPaise,
    0
  );

  // Period filter for Interest Collected KPI
  const currentMonthPrefix = todayKey.slice(0, 7); // YYYY-MM
  const currentYearPrefix = todayKey.slice(0, 4); // YYYY

  const interestCollectedPeriodPaise = payments.reduce((sum, p) => {
    const pKey = toBusinessDateKey(p.paymentDate, timeZone);
    if (periodFilter === "this_month" && !pKey.startsWith(currentMonthPrefix)) return sum;
    if (periodFilter === "this_year" && !pKey.startsWith(currentYearPrefix)) return sum;
    return sum + p.interestAllocatedPaise;
  }, 0);

  // Compute pending due & upcoming reminders from active/overdue loans
  const paymentsByLoan = new Map<string, typeof payments>();
  for (const p of payments) {
    const k = String(p.loanId);
    const arr = paymentsByLoan.get(k) ?? [];
    arr.push(p);
    paymentsByLoan.set(k, arr);
  }

  let pendingDuePaise = 0;
  const pendingDueCustomerIds = new Set<string>();
  const upcomingReminders: Array<{
    loanId: string;
    loanNumber: string;
    customerId: string;
    customerName: string;
    dueDate: string;
    amountPaise: number;
    daysLeft: number;
    isOverdue: boolean;
  }> = [];

  for (const l of activeLoans) {
    const entries = (paymentsByLoan.get(String(l._id)) ?? []).map((p) => ({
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
      loan: {
        principalPaise: l.principalPaise,
        ratePercent: l.ratePercent,
        ratePeriod: l.ratePeriod,
        collectionFrequency: l.collectionFrequency,
        interestMethod: l.interestMethod,
        dayCountConvention: l.dayCountConvention,
        roundingMode: l.roundingMode,
        gracePeriodDays: l.gracePeriodDays,
        allocationOrder: l.allocationOrder,
        earlySettlementRule: l.earlySettlementRule,
        startDate: l.startDate,
        tenurePeriods: l.tenurePeriods,
        settledAt: l.settledAt,
      },
      entries,
      asOfDate: todayKey,
      timeZone,
    });

    const dueOrOverdue = schedule.filter(
      (s) => s.unpaidInterestPaise > 0 && (s.status === "due" || s.status === "overdue")
    );
    for (const item of dueOrOverdue) {
      pendingDuePaise += item.unpaidInterestPaise;
      pendingDueCustomerIds.add(String(l.customerId));
    }

    const nextUnpaid = schedule.find((s) => s.unpaidInterestPaise > 0);
    if (nextUnpaid) {
      const dueUTC = parseBusinessDateUTC(nextUnpaid.dueDate, timeZone);
      const daysLeft = diffDaysUTC(todayUTC, dueUTC);
      const cust = customerMap.get(String(l.customerId));
      upcomingReminders.push({
        loanId: String(l._id),
        loanNumber: l.loanNumber,
        customerId: String(l.customerId),
        customerName: cust?.name || "Customer",
        dueDate: nextUnpaid.dueDate,
        amountPaise: nextUnpaid.unpaidInterestPaise,
        daysLeft,
        isOverdue: daysLeft < 0,
      });
    }
  }

  upcomingReminders.sort((a, b) => a.daysLeft - b.daysLeft);

  // Build 6-month Collection Overview chart data
  const monthlySeries: Array<{
    monthKey: string;
    label: string;
    principalRupees: number;
    interestRupees: number;
  }> = [];

  for (let offset = -5; offset <= 0; offset++) {
    const mDate = addMonthsUTC(
      new Date(Date.UTC(todayUTC.getUTCFullYear(), todayUTC.getUTCMonth(), 1)),
      offset
    );
    const y = mDate.getUTCFullYear();
    const m = String(mDate.getUTCMonth() + 1).padStart(2, "0");
    const prefix = `${y}-${m}`;
    const label = new Intl.DateTimeFormat("en-IN", {
      month: "short",
      timeZone: "UTC",
    }).format(mDate);

    let principalPaise = 0;
    let interestPaise = 0;
    for (const p of payments) {
      const pKey = toBusinessDateKey(p.paymentDate, timeZone);
      if (pKey.startsWith(prefix)) {
        principalPaise += p.principalAllocatedPaise;
        interestPaise += p.interestAllocatedPaise;
      }
    }

    monthlySeries.push({
      monthKey: prefix,
      label,
      principalRupees: Math.round(principalPaise / 100),
      interestRupees: Math.round(interestPaise / 100),
    });
  }

  const recentPayments = [...payments]
    .reverse()
    .slice(0, 6)
    .map((p) => ({
      id: String(p._id),
      receiptNumber: p.receiptNumber,
      loanNumber: loanMap.get(String(p.loanId))?.loanNumber || "—",
      customerName: customerMap.get(String(p.customerId))?.name || "Unknown",
      paymentType: p.paymentType,
      entryKind: p.entryKind,
      amountPaise: p.amountPaise,
      paymentDate: toBusinessDateKey(p.paymentDate, timeZone),
      method: p.method,
    }));

  return {
    businessName: settings.businessName,
    timezone: timeZone,
    kpis: {
      totalCustomers: customers.length,
      activeLoansCount: activeLoans.length,
      totalOutstandingPrincipalPaise,
      interestCollectedPeriodPaise,
      pendingDuePaise,
      pendingDueCustomerCount: pendingDueCustomerIds.size,
    },
    loanStatusDistribution: [
      { name: "Active", value: activeCount, color: "#16A34A" },
      { name: "Closed", value: closedCount, color: "#3B82F6" },
      { name: "Overdue", value: overdueCount, color: "#EF4444" },
    ],
    monthlySeries,
    upcomingReminders: upcomingReminders.slice(0, 6),
    recentPayments,
  };
}

export async function getReportData(params: {
  reportType: "collection" | "interest_income" | "outstanding" | "customer_statement";
  fromDate: string;
  toDate: string;
  customerId?: string;
}) {
  await requireAuth();
  await connectDB();

  const settings = await getBusinessSettings();
  const timeZone = settings.timezone || "Asia/Kolkata";
  const fromUTC = parseBusinessDateUTC(params.fromDate, timeZone);
  const toUTC = parseBusinessDateUTC(params.toDate, timeZone);

  const [customers, loans, allPayments] = await Promise.all([
    Customer.find({}).sort({ name: 1 }).lean(),
    Loan.find({}).sort({ startDate: -1 }).lean(),
    Payment.find({}).sort({ paymentDate: 1, createdAt: 1 }).lean(),
  ]);

  const customerMap = new Map(customers.map((c) => [String(c._id), c]));
  const loanMap = new Map(loans.map((l) => [String(l._id), l]));

  const filteredPayments = allPayments.filter((p) => {
    const pKey = toBusinessDateKey(p.paymentDate, timeZone);
    const pUTC = parseBusinessDateUTC(pKey, timeZone);
    const inRange =
      diffDaysUTC(fromUTC, pUTC) >= 0 && diffDaysUTC(pUTC, toUTC) >= 0;
    if (!inRange) return false;
    if (params.customerId && String(p.customerId) !== params.customerId) return false;
    return true;
  });

  const totals = filteredPayments.reduce(
    (acc, p) => {
      acc.totalCollectedPaise += p.amountPaise;
      acc.totalPrincipalPaise += p.principalAllocatedPaise;
      acc.totalInterestPaise += p.interestAllocatedPaise;
      acc.totalFeesPaise += p.feeAllocatedPaise;
      return acc;
    },
    {
      totalCollectedPaise: 0,
      totalPrincipalPaise: 0,
      totalInterestPaise: 0,
      totalFeesPaise: 0,
    }
  );

  // Daily breakdown for collection / interest income charts
  const dailyMap = new Map<
    string,
    { date: string; principalRupees: number; interestRupees: number; totalRupees: number }
  >();
  for (const p of filteredPayments) {
    const key = toBusinessDateKey(p.paymentDate, timeZone);
    const prev = dailyMap.get(key) ?? {
      date: key,
      principalRupees: 0,
      interestRupees: 0,
      totalRupees: 0,
    };
    prev.principalRupees += Math.round(p.principalAllocatedPaise / 100);
    prev.interestRupees += Math.round(p.interestAllocatedPaise / 100);
    prev.totalRupees += Math.round(p.amountPaise / 100);
    dailyMap.set(key, prev);
  }

  // Outstanding principal & unpaid interest across active/overdue loans
  const paymentsByLoan = new Map<string, typeof allPayments>();
  for (const p of allPayments) {
    const k = String(p.loanId);
    const arr = paymentsByLoan.get(k) ?? [];
    arr.push(p);
    paymentsByLoan.set(k, arr);
  }

  const todayKey = toBusinessDateKey(new Date(), timeZone);

  const outstandingRows = loans
    .filter((l) => l.status === "active" || l.status === "overdue")
    .filter((l) => (!params.customerId ? true : String(l.customerId) === params.customerId))
    .map((l) => {
      const cust = customerMap.get(String(l.customerId));
      const entries = (paymentsByLoan.get(String(l._id)) ?? []).map((p) => ({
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
      const ledger = summarizeLedger(entries);
      const accrued = calculateAccruedInterestUpToDate({
        loan: {
          principalPaise: l.principalPaise,
          ratePercent: l.ratePercent,
          ratePeriod: l.ratePeriod,
          collectionFrequency: l.collectionFrequency,
          interestMethod: l.interestMethod,
          dayCountConvention: l.dayCountConvention,
          roundingMode: l.roundingMode,
          gracePeriodDays: l.gracePeriodDays,
          allocationOrder: l.allocationOrder,
          earlySettlementRule: l.earlySettlementRule,
          startDate: l.startDate,
          tenurePeriods: l.tenurePeriods,
          settledAt: l.settledAt,
        },
        entries,
        asOfDate: todayKey,
        timeZone,
      });
      const unpaidInterestPaise = Math.max(0, accrued - ledger.totalInterestPaidPaise);
      return {
        loanId: String(l._id),
        loanNumber: l.loanNumber,
        customerName: cust?.name || "Unknown",
        customerPhone: cust?.phone || "",
        principalIssuedPaise: l.principalPaise,
        principalPaidPaise: ledger.totalPrincipalPaidPaise,
        outstandingPrincipalPaise: Math.max(0, l.principalPaise - ledger.totalPrincipalPaidPaise),
        interestPaidPaise: ledger.totalInterestPaidPaise,
        unpaidInterestPaise,
        rateLabel: `${l.ratePercent}% ${l.ratePeriod === "per_month" ? "/ mo" : "/ yr"}`,
        nextDueDate: toBusinessDateKey(l.nextDueDate, timeZone),
        status: l.status,
      };
    });

  return {
    business: {
      businessName: settings.businessName,
      businessAddress: settings.businessAddress,
      businessPhone: settings.businessPhone,
      timezone: timeZone,
    },
    customersList: customers.map((c) => ({
      id: String(c._id),
      name: c.name,
      phone: c.phone,
      customerCode: c.customerCode,
    })),
    totals,
    dailySeries: Array.from(dailyMap.values()),
    ledgerRows: filteredPayments.map((p) => ({
      id: String(p._id),
      receiptNumber: p.receiptNumber,
      loanNumber: loanMap.get(String(p.loanId))?.loanNumber || "—",
      customerName: customerMap.get(String(p.customerId))?.name || "Unknown",
      customerPhone: customerMap.get(String(p.customerId))?.phone || "",
      entryKind: p.entryKind,
      paymentType: p.paymentType,
      amountPaise: p.amountPaise,
      principalAllocatedPaise: p.principalAllocatedPaise,
      interestAllocatedPaise: p.interestAllocatedPaise,
      feeAllocatedPaise: p.feeAllocatedPaise,
      paymentDate: toBusinessDateKey(p.paymentDate, timeZone),
      method: p.method,
      reference: p.reference || "",
      notes: p.notes || "",
    })),
    outstandingRows,
  };
}
