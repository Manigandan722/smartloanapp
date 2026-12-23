"use server";

import { connectDB } from "@/lib/mongodb";
import { requirePermission } from "@/lib/auth";
import { Customer } from "@/models/Customer";
import { Loan } from "@/models/Loan";
import { Payment } from "@/models/Payment";
import { getBusinessSettings } from "@/lib/settings-helper";
import { getWalletSummaryStats } from "@/lib/wallet-helper";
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

export async function getDashboardData(
  periodFilter: "this_month" | "this_year" | "all_time" = "this_month"
) {
  await requirePermission("dashboard:view");
  await connectDB();

  const settings = await getBusinessSettings();
  const timeZone = settings.timezone || "Asia/Kolkata";
  const todayKey = toBusinessDateKey(new Date(), timeZone);
  const todayUTC = parseBusinessDateUTC(todayKey, timeZone);

  const monthStartUTC = new Date(
    Date.UTC(todayUTC.getUTCFullYear(), todayUTC.getUTCMonth(), 1)
  );
  const yearStartUTC = new Date(Date.UTC(todayUTC.getUTCFullYear(), 0, 1));
  const sixMonthsStartUTC = addMonthsUTC(monthStartUTC, -5);

  const interestMatchStage =
    periodFilter === "this_month"
      ? { paymentDate: { $gte: monthStartUTC } }
      : periodFilter === "this_year"
        ? { paymentDate: { $gte: yearStartUTC } }
        : {};

  const [
    totalCustomers,
    loanStatusStats,
    activeLoans,
    interestAgg,
    monthlyAgg,
    recentPaymentDocs,
    walletStats,
  ] = await Promise.all([
    Customer.countDocuments({}),
    Loan.aggregate<{
      _id: string;
      count: number;
      outstandingPrincipalPaise: number;
    }>([
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
          outstandingPrincipalPaise: { $sum: "$outstandingPrincipalPaise" },
        },
      },
    ]),
    Loan.find({ status: { $in: ["active", "overdue"] } })
      .select(
        "loanNumber customerId principalPaise ratePercent ratePeriod collectionFrequency interestMethod dayCountConvention roundingMode gracePeriodDays allocationOrder earlySettlementRule startDate tenurePeriods settledAt outstandingPrincipalPaise"
      )
      .lean(),
    Payment.aggregate<{ _id: null; total: number }>([
      ...(Object.keys(interestMatchStage).length > 0
        ? [{ $match: interestMatchStage }]
        : []),
      { $group: { _id: null, total: { $sum: "$interestAllocatedPaise" } } },
    ]),
    Payment.aggregate<{
      _id: string;
      principalPaise: number;
      interestPaise: number;
    }>([
      { $match: { paymentDate: { $gte: sixMonthsStartUTC } } },
      {
        $group: {
          _id: {
            $dateToString: {
              format: "%Y-%m",
              date: "$paymentDate",
              timezone: timeZone,
            },
          },
          principalPaise: { $sum: "$principalAllocatedPaise" },
          interestPaise: { $sum: "$interestAllocatedPaise" },
        },
      },
    ]),
    Payment.find({})
      .select(
        "receiptNumber loanId customerId paymentType entryKind amountPaise paymentDate method"
      )
      .sort({ paymentDate: -1, createdAt: -1 })
      .limit(6)
      .lean(),
    getWalletSummaryStats(),
  ]);

  const activeLoanIds = activeLoans.map((l) => l._id);
  const neededCustomerIds = [
    ...new Set([
      ...activeLoans.map((l) => String(l.customerId)),
      ...recentPaymentDocs.map((p) => String(p.customerId)),
    ]),
  ];
  const recentLoanIds = [
    ...new Set(recentPaymentDocs.map((p) => String(p.loanId))),
  ];

  const [activeLoanPayments, neededCustomers, recentLoanDocs] = await Promise.all([
    activeLoanIds.length > 0
      ? Payment.find({ loanId: { $in: activeLoanIds } })
          .select(
            "loanId entryKind paymentType amountPaise principalAllocatedPaise interestAllocatedPaise feeAllocatedPaise creditAppliedPaise paymentDate"
          )
          .sort({ paymentDate: 1, createdAt: 1 })
          .lean()
      : Promise.resolve([]),
    neededCustomerIds.length > 0
      ? Customer.find({ _id: { $in: neededCustomerIds } })
          .select("name")
          .lean()
      : Promise.resolve([]),
    recentLoanIds.length > 0
      ? Loan.find({ _id: { $in: recentLoanIds } }).select("loanNumber").lean()
      : Promise.resolve([]),
  ]);

  const customerMap = new Map(neededCustomers.map((c) => [String(c._id), c]));
  const loanMap = new Map(recentLoanDocs.map((l) => [String(l._id), l]));

  const statusMap = new Map(loanStatusStats.map((s) => [s._id, s]));
  const activeCount = statusMap.get("active")?.count ?? 0;
  const overdueCount = statusMap.get("overdue")?.count ?? 0;
  const closedCount =
    (statusMap.get("closed")?.count ?? 0) +
    (statusMap.get("settled")?.count ?? 0);

  const totalOutstandingPrincipalPaise =
    (statusMap.get("active")?.outstandingPrincipalPaise ?? 0) +
    (statusMap.get("overdue")?.outstandingPrincipalPaise ?? 0);

  const interestCollectedPeriodPaise = interestAgg[0]?.total ?? 0;

  // Group payments only for active/overdue loans
  const paymentsByLoan = new Map<string, typeof activeLoanPayments>();
  for (const p of activeLoanPayments) {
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
      (s) =>
        (s.unpaidInterestPaise > 0 || s.unpaidPrincipalPaise > 0) &&
        (s.status === "due" || s.status === "overdue")
    );
    for (const item of dueOrOverdue) {
      pendingDuePaise += item.unpaidInterestPaise + item.unpaidPrincipalPaise;
      pendingDueCustomerIds.add(String(l.customerId));
    }

    const nextUnpaid = schedule.find(
      (s) => s.unpaidInterestPaise > 0 || s.unpaidPrincipalPaise > 0
    );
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
        amountPaise: nextUnpaid.unpaidInterestPaise + nextUnpaid.unpaidPrincipalPaise,
        daysLeft,
        isOverdue: daysLeft < 0,
      });
    }
  }

  upcomingReminders.sort((a, b) => a.daysLeft - b.daysLeft);

  const monthlyMap = new Map(monthlyAgg.map((m) => [m._id, m]));
  const monthlySeries: Array<{
    monthKey: string;
    label: string;
    principalRupees: number;
    interestRupees: number;
  }> = [];

  for (let offset = -5; offset <= 0; offset++) {
    const mDate = addMonthsUTC(monthStartUTC, offset);
    const y = mDate.getUTCFullYear();
    const m = String(mDate.getUTCMonth() + 1).padStart(2, "0");
    const prefix = `${y}-${m}`;
    const label = new Intl.DateTimeFormat("en-IN", {
      month: "short",
      timeZone: "UTC",
    }).format(mDate);
    const aggRow = monthlyMap.get(prefix);

    monthlySeries.push({
      monthKey: prefix,
      label,
      principalRupees: Math.round((aggRow?.principalPaise ?? 0) / 100),
      interestRupees: Math.round((aggRow?.interestPaise ?? 0) / 100),
    });
  }

  const recentPayments = recentPaymentDocs.map((p) => ({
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
      totalCustomers,
      activeLoansCount: activeLoans.length,
      totalOutstandingPrincipalPaise,
      interestCollectedPeriodPaise,
      pendingDuePaise,
      pendingDueCustomerCount: pendingDueCustomerIds.size,
      walletBalancePaise: walletStats.balancePaise,
      walletTotalDepositedPaise: walletStats.totalCapitalDepositedPaise,
      walletTotalRepaidInPaise: walletStats.totalRepaymentsInPaise,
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
  await requirePermission("reports:view");
  await connectDB();

  const settings = await getBusinessSettings();
  const timeZone = settings.timezone || "Asia/Kolkata";
  const fromUTC = parseBusinessDateUTC(params.fromDate, timeZone);
  const toUTC = new Date(parseBusinessDateUTC(params.toDate, timeZone).getTime() + 86_399_999);

  const paymentFilter: Record<string, unknown> = {
    paymentDate: { $gte: fromUTC, $lte: toUTC },
  };
  if (params.customerId) {
    paymentFilter.customerId = params.customerId;
  }

  const activeLoanFilter: Record<string, unknown> = {
    status: { $in: ["active", "overdue"] },
  };
  if (params.customerId) {
    activeLoanFilter.customerId = params.customerId;
  }

  const [customers, activeLoans, filteredPayments] = await Promise.all([
    Customer.find({}).select("name phone customerCode").sort({ name: 1 }).lean(),
    Loan.find(activeLoanFilter)
      .select(
        "loanNumber customerId principalPaise ratePercent ratePeriod collectionFrequency interestMethod dayCountConvention roundingMode gracePeriodDays allocationOrder earlySettlementRule startDate tenurePeriods settledAt nextDueDate status"
      )
      .sort({ startDate: -1 })
      .lean(),
    Payment.find(paymentFilter)
      .select(
        "receiptNumber loanId customerId entryKind paymentType amountPaise principalAllocatedPaise interestAllocatedPaise feeAllocatedPaise paymentDate method reference notes"
      )
      .sort({ paymentDate: 1, createdAt: 1 })
      .lean(),
  ]);

  const customerMap = new Map(customers.map((c) => [String(c._id), c]));

  const activeLoanIds = activeLoans.map((l) => l._id);
  const ledgerLoanIds = [
    ...new Set([
      ...activeLoans.map((l) => String(l._id)),
      ...filteredPayments.map((p) => String(p.loanId)),
    ]),
  ];

  const [loanNumberDocs, activeLoanPayments] = await Promise.all([
    ledgerLoanIds.length > 0
      ? Loan.find({ _id: { $in: ledgerLoanIds } }).select("loanNumber").lean()
      : Promise.resolve([]),
    activeLoanIds.length > 0
      ? Payment.find({ loanId: { $in: activeLoanIds } })
          .select(
            "loanId entryKind paymentType amountPaise principalAllocatedPaise interestAllocatedPaise feeAllocatedPaise creditAppliedPaise paymentDate"
          )
          .sort({ paymentDate: 1, createdAt: 1 })
          .lean()
      : Promise.resolve([]),
  ]);

  const loanMap = new Map(loanNumberDocs.map((l) => [String(l._id), l]));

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

  const paymentsByLoan = new Map<string, typeof activeLoanPayments>();
  for (const p of activeLoanPayments) {
    const k = String(p.loanId);
    const arr = paymentsByLoan.get(k) ?? [];
    arr.push(p);
    paymentsByLoan.set(k, arr);
  }

  const todayKey = toBusinessDateKey(new Date(), timeZone);

  const outstandingRows = activeLoans.map((l) => {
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
