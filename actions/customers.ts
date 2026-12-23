"use server";

import { revalidatePath } from "next/cache";
import { connectDB } from "@/lib/mongodb";
import { requireAnyPermission, requirePermission } from "@/lib/auth";
import { Customer } from "@/models/Customer";
import { Loan } from "@/models/Loan";
import { Payment } from "@/models/Payment";
import { getNextSequence } from "@/models/Counter";
import { customerSchema, type CustomerInput } from "@/schemas/customer";
import { recordAuditLog } from "@/lib/audit";
import { getBusinessSettings } from "@/lib/settings-helper";
import { computeLoanDisbursement } from "@/lib/calculations/money";
import { calculateAccruedInterestUpToDate, summarizeLedger } from "@/lib/calculations/interest";
import { toBusinessDateKey } from "@/lib/timezone";

export async function listCustomers(search?: string) {
  await requireAnyPermission(["customers:view", "loans:view", "loans:create", "reports:view"]);
  await connectDB();

  const filter: Record<string, unknown> = {};
  if (search && search.trim()) {
    const q = search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { name: { $regex: q, $options: "i" } },
      { phone: { $regex: q, $options: "i" } },
      { customerCode: { $regex: q, $options: "i" } },
    ];
  }

  const customers = await Customer.find(filter)
    .select("customerCode name phone alternatePhone address occupation referenceName notes status createdAt")
    .sort({ createdAt: -1 })
    .lean();

  if (customers.length === 0) return [];

  const customerIds = customers.map((c) => c._id);

  const loanStats = await Loan.aggregate<{
    _id: unknown;
    totalLoansCount: number;
    activeLoansCount: number;
    activePrincipalPaise: number;
    overdueCount: number;
  }>([
    { $match: { customerId: { $in: customerIds } } },
    {
      $group: {
        _id: "$customerId",
        totalLoansCount: { $sum: 1 },
        activeLoansCount: {
          $sum: { $cond: [{ $in: ["$status", ["active", "overdue"]] }, 1, 0] },
        },
        activePrincipalPaise: {
          $sum: {
            $cond: [
              { $in: ["$status", ["active", "overdue"]] },
              "$outstandingPrincipalPaise",
              0,
            ],
          },
        },
        overdueCount: {
          $sum: { $cond: [{ $eq: ["$status", "overdue"] }, 1, 0] },
        },
      },
    },
  ]);

  const statsMap = new Map(loanStats.map((s) => [String(s._id), s]));

  return customers.map((c) => {
    const stat = statsMap.get(String(c._id));
    return {
      id: String(c._id),
      customerCode: c.customerCode,
      name: c.name,
      phone: c.phone,
      alternatePhone: c.alternatePhone || "",
      address: c.address,
      occupation: c.occupation || "",
      referenceName: c.referenceName || "",
      notes: c.notes || "",
      status: c.status,
      totalLoansCount: stat?.totalLoansCount ?? 0,
      activeLoansCount: stat?.activeLoansCount ?? 0,
      activePrincipalPaise: stat?.activePrincipalPaise ?? 0,
      hasOverdue: (stat?.overdueCount ?? 0) > 0,
      createdAt: c.createdAt.toISOString(),
    };
  });
}

export async function getCustomerProfile(customerId: string) {
  await requirePermission("customers:view");
  await connectDB();

  const customer = await Customer.findById(customerId).lean();
  if (!customer) return null;

  const settings = await getBusinessSettings();
  const timeZone = settings.timezone || "Asia/Kolkata";
  const todayKey = toBusinessDateKey(new Date(), timeZone);

  const loans = await Loan.find({ customerId: customer._id })
    .sort({ startDate: -1, createdAt: -1 })
    .lean();
  const payments = await Payment.find({ customerId: customer._id })
    .sort({ paymentDate: -1, createdAt: -1 })
    .lean();

  const paymentsByLoan = new Map<string, typeof payments>();
  for (const p of payments) {
    const k = String(p.loanId);
    const arr = paymentsByLoan.get(k) ?? [];
    arr.push(p);
    paymentsByLoan.set(k, arr);
  }

  let totalIssuedPaise = 0;
  let totalOutstandingPaise = 0;
  let totalPrincipalPaidPaise = 0;
  let totalInterestPaidPaise = 0;
  let totalUnpaidInterestPaise = 0;

  const mappedLoans = loans.map((l) => {
    const loanPayments = paymentsByLoan.get(String(l._id)) ?? [];
    const entries = loanPayments.map((e) => ({
      _id: String(e._id),
      entryKind: e.entryKind,
      paymentType: e.paymentType,
      amountPaise: e.amountPaise,
      principalAllocatedPaise: e.principalAllocatedPaise,
      interestAllocatedPaise: e.interestAllocatedPaise,
      feeAllocatedPaise: e.feeAllocatedPaise,
      creditAppliedPaise: e.creditAppliedPaise,
      paymentDate: e.paymentDate,
    }));
    const ledger = summarizeLedger(entries);
    const accruedTotal = calculateAccruedInterestUpToDate({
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
      asOfDate: l.settledAt ? toBusinessDateKey(l.settledAt, timeZone) : todayKey,
      timeZone,
    });
    const unpaidInterestPaise =
      l.status === "settled" || l.status === "closed"
        ? 0
        : Math.max(0, accruedTotal - ledger.totalInterestPaidPaise);

    totalIssuedPaise += l.principalPaise;
    totalOutstandingPaise += l.outstandingPrincipalPaise;
    totalPrincipalPaidPaise += ledger.totalPrincipalPaidPaise;
    totalInterestPaidPaise += ledger.totalInterestPaidPaise;
    totalUnpaidInterestPaise += unpaidInterestPaise;

    const disbursement = computeLoanDisbursement({
      principalPaise: l.principalPaise,
      documentFeePaise: l.documentFeePaise ?? 0,
      depositAmountPaise: l.depositAmountPaise ?? 0,
    });

    return {
      id: String(l._id),
      loanNumber: l.loanNumber,
      principalPaise: l.principalPaise,
      documentFeePaise: disbursement.documentFeePaise,
      depositAmountPaise: disbursement.depositAmountPaise,
      netDisbursedPaise:
        l.netDisbursedPaise != null && l.netDisbursedPaise > 0
          ? l.netDisbursedPaise
          : disbursement.netDisbursedPaise,
      outstandingPrincipalPaise: l.outstandingPrincipalPaise,
      totalPrincipalPaidPaise: ledger.totalPrincipalPaidPaise,
      totalInterestPaidPaise: ledger.totalInterestPaidPaise,
      unpaidInterestPaise,
      ratePercent: l.ratePercent,
      ratePeriod: l.ratePeriod,
      collectionFrequency: l.collectionFrequency,
      interestMethod: l.interestMethod,
      collectionType: l.collectionType,
      startDate: l.startDate.toISOString(),
      nextDueDate: l.nextDueDate.toISOString(),
      status: l.status,
    };
  });

  const loanNumberMap = new Map(loans.map((l) => [String(l._id), l.loanNumber]));

  return {
    customer: {
      id: String(customer._id),
      customerCode: customer.customerCode,
      name: customer.name,
      phone: customer.phone,
      alternatePhone: customer.alternatePhone || "",
      address: customer.address,
      occupation: customer.occupation || "",
      referenceName: customer.referenceName || "",
      notes: customer.notes || "",
      status: customer.status,
      createdAt: customer.createdAt.toISOString(),
    },
    summary: {
      totalIssuedPaise,
      totalOutstandingPaise,
      totalPrincipalPaidPaise,
      totalInterestPaidPaise,
      totalUnpaidInterestPaise,
    },
    loans: mappedLoans,
    payments: payments.map((p) => ({
      id: String(p._id),
      receiptNumber: p.receiptNumber,
      loanId: String(p.loanId),
      loanNumber: loanNumberMap.get(String(p.loanId)) || "—",
      entryKind: p.entryKind,
      paymentType: p.paymentType,
      amountPaise: p.amountPaise,
      principalAllocatedPaise: p.principalAllocatedPaise,
      interestAllocatedPaise: p.interestAllocatedPaise,
      feeAllocatedPaise: p.feeAllocatedPaise,
      paymentDate: p.paymentDate.toISOString(),
      method: p.method,
      reference: p.reference || "",
      notes: p.notes || "",
      createdByName: p.createdByName,
      createdAt: p.createdAt.toISOString(),
    })),
  };
}

export async function createCustomer(input: CustomerInput) {
  const actor = await requirePermission("customers:manage");
  const parsed = customerSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || "Invalid data" };
  }

  await connectDB();
  const seq = await getNextSequence("customer");
  const customerCode = `CUST-${String(seq).padStart(4, "0")}`;

  const doc = await Customer.create({
    ...parsed.data,
    customerCode,
    createdBy: actor.id,
    updatedBy: actor.id,
  });

  await recordAuditLog({
    actor,
    action: "CUSTOMER_CREATED",
    entityType: "customer",
    entityId: String(doc._id),
    summary: `Created customer ${doc.name} (${doc.customerCode})`,
  });

  revalidatePath("/customers");
  revalidatePath("/dashboard");
  return { ok: true as const, id: String(doc._id), customerCode };
}

export async function updateCustomer(customerId: string, input: CustomerInput) {
  const actor = await requirePermission("customers:manage");
  const parsed = customerSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || "Invalid data" };
  }

  await connectDB();
  const updated = await Customer.findByIdAndUpdate(
    customerId,
    { ...parsed.data, updatedBy: actor.id },
    { new: true }
  );
  if (!updated) {
    return { ok: false as const, error: "Customer not found" };
  }

  await recordAuditLog({
    actor,
    action: "CUSTOMER_UPDATED",
    entityType: "customer",
    entityId: customerId,
    summary: `Updated customer ${updated.name} (${updated.customerCode})`,
  });

  revalidatePath("/customers");
  revalidatePath(`/customers/${customerId}`);
  revalidatePath("/dashboard");
  return { ok: true as const };
}
