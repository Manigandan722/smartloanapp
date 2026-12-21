"use server";

import { revalidatePath } from "next/cache";
import { connectDB } from "@/lib/mongodb";
import { requireAuth } from "@/lib/auth";
import { Customer } from "@/models/Customer";
import { Loan } from "@/models/Loan";
import { Payment } from "@/models/Payment";
import { getNextSequence } from "@/models/Counter";
import { customerSchema, type CustomerInput } from "@/schemas/customer";
import { recordAuditLog } from "@/lib/audit";
import { getBusinessSettings } from "@/lib/settings-helper";
import { calculateAccruedInterestUpToDate, summarizeLedger } from "@/lib/calculations/interest";
import { toBusinessDateKey } from "@/lib/timezone";

export async function listCustomers(search?: string) {
  await requireAuth();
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

  const customers = await Customer.find(filter).sort({ createdAt: -1 }).lean();
  const customerIds = customers.map((c) => c._id);

  const loans = await Loan.find({ customerId: { $in: customerIds } }).lean();
  const loansByCustomer = new Map<string, typeof loans>();
  for (const l of loans) {
    const k = String(l.customerId);
    const arr = loansByCustomer.get(k) ?? [];
    arr.push(l);
    loansByCustomer.set(k, arr);
  }

  return customers.map((c) => {
    const custLoans = loansByCustomer.get(String(c._id)) ?? [];
    const activeLoans = custLoans.filter((l) => l.status === "active" || l.status === "overdue");
    const activePrincipalPaise = activeLoans.reduce(
      (sum, l) => sum + l.outstandingPrincipalPaise,
      0
    );
    const hasOverdue = custLoans.some((l) => l.status === "overdue");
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
      totalLoansCount: custLoans.length,
      activeLoansCount: activeLoans.length,
      activePrincipalPaise,
      hasOverdue,
      createdAt: c.createdAt.toISOString(),
    };
  });
}

export async function getCustomerProfile(customerId: string) {
  await requireAuth();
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

    return {
      id: String(l._id),
      loanNumber: l.loanNumber,
      principalPaise: l.principalPaise,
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
  const actor = await requireAuth();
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
  const actor = await requireAuth();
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
