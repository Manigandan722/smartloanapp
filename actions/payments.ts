"use server";

import { revalidatePath } from "next/cache";
import { connectDB, withDbTransaction } from "@/lib/mongodb";
import { requireAnyPermission, requirePermission } from "@/lib/auth";
import { Loan } from "@/models/Loan";
import { Customer } from "@/models/Customer";
import { Payment } from "@/models/Payment";
import { Reminder } from "@/models/Reminder";
import { getNextSequence } from "@/models/Counter";
import {
  recordPaymentSchema,
  reversePaymentSchema,
  type RecordPaymentInput,
  type ReversePaymentInput,
} from "@/schemas/payment";
import { rupeesToPaise } from "@/lib/calculations/money";
import {
  allocatePayment,
  calculateAccruedInterestUpToDate,
  calculateSettlementQuote,
  generateInterestSchedule,
  reconcileLoanFromLedger,
  summarizeLedger,
  type LedgerEntryForCalc,
} from "@/lib/calculations/interest";
import { parseBusinessDateUTC, toBusinessDateKey } from "@/lib/timezone";
import { getBusinessSettings } from "@/lib/settings-helper";
import { recordAuditLog } from "@/lib/audit";
import { postWalletEntry } from "@/lib/wallet-helper";

export async function listPayments(search?: string) {
  await requireAnyPermission(["payments:view", "payments:record"]);
  await connectDB();

  const settings = await getBusinessSettings();
  const timeZone = settings.timezone || "Asia/Kolkata";

  const payments = await Payment.find({})
    .select(
      "receiptNumber loanId customerId entryKind paymentType amountPaise principalAllocatedPaise interestAllocatedPaise feeAllocatedPaise creditAppliedPaise paymentDate method reference notes reversedPaymentId reversalReason createdByName createdAt"
    )
    .sort({ paymentDate: -1, createdAt: -1 })
    .limit(250)
    .lean();

  if (payments.length === 0) return [];

  const customerIds = [...new Set(payments.map((p) => p.customerId))];
  const loanIds = [...new Set(payments.map((p) => p.loanId))];
  const paymentIds = payments.map((p) => p._id);

  const [customers, loans, reversals] = await Promise.all([
    Customer.find({ _id: { $in: customerIds } }).select("name phone").lean(),
    Loan.find({ _id: { $in: loanIds } }).select("loanNumber").lean(),
    Payment.find({
      entryKind: "reversal",
      reversedPaymentId: { $in: paymentIds },
    })
      .select("reversedPaymentId")
      .lean(),
  ]);

  const customerMap = new Map(customers.map((c) => [String(c._id), c]));
  const loanMap = new Map(loans.map((l) => [String(l._id), l]));

  const reversedIds = new Set(
    reversals
      .filter((p) => p.reversedPaymentId)
      .map((p) => String(p.reversedPaymentId))
  );

  const q = search?.trim().toLowerCase();

  return payments
    .map((p) => {
      const cust = customerMap.get(String(p.customerId));
      const loan = loanMap.get(String(p.loanId));
      return {
        id: String(p._id),
        receiptNumber: p.receiptNumber,
        loanId: String(p.loanId),
        loanNumber: loan?.loanNumber || "—",
        customerId: String(p.customerId),
        customerName: cust?.name || "Unknown",
        customerPhone: cust?.phone || "",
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
      };
    })
    .filter((row) => {
      if (!q) return true;
      return (
        row.receiptNumber.toLowerCase().includes(q) ||
        row.loanNumber.toLowerCase().includes(q) ||
        row.customerName.toLowerCase().includes(q) ||
        row.customerPhone.toLowerCase().includes(q)
      );
    });
}

export async function recordPayment(input: RecordPaymentInput) {
  const actor = await requirePermission("payments:record");
  const parsed = recordPaymentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || "Invalid payment data" };
  }

  const settings = await getBusinessSettings();
  const timeZone = settings.timezone || "Asia/Kolkata";
  const amountPaise = rupeesToPaise(parsed.data.amountRupees);
  const paymentDateUTC = parseBusinessDateUTC(parsed.data.paymentDate, timeZone);

  try {
    const result = await withDbTransaction(async (session) => {
      const loan = await Loan.findById(parsed.data.loanId).session(session ?? null);
      if (!loan) {
        throw new Error("Loan not found");
      }
      if (loan.status === "settled" || loan.status === "closed") {
        throw new Error(`Loan ${loan.loanNumber} is already ${loan.status}`);
      }

      const customer = await Customer.findById(loan.customerId).session(session ?? null);
      if (!customer) {
        throw new Error("Customer not found");
      }

      const existingPayments = await Payment.find({ loanId: loan._id })
        .sort({ paymentDate: 1, createdAt: 1 })
        .session(session ?? null)
        .lean();

      const entries: LedgerEntryForCalc[] = existingPayments.map((p) => ({
        _id: String(p._id),
        entryKind: p.entryKind,
        paymentType: p.paymentType,
        amountPaise: p.amountPaise,
        principalAllocatedPaise: p.principalAllocatedPaise,
        interestAllocatedPaise: p.interestAllocatedPaise,
        feeAllocatedPaise: p.feeAllocatedPaise,
        creditAppliedPaise: p.creditAppliedPaise,
        excessCreditPaise: p.excessCreditPaise ?? 0,
        paymentDate: p.paymentDate,
      }));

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

      const ledger = summarizeLedger(entries);
      const outstandingPrincipalPaise = Math.max(
        0,
        loan.principalPaise - ledger.totalPrincipalPaidPaise
      );

      let entryKind: "payment" | "fee_charge" | "credit_note" = "payment";
      let principalAllocatedPaise = 0;
      let interestAllocatedPaise = 0;
      let feeAllocatedPaise = 0;
      let creditAppliedPaise = 0;
      let excessCreditPaise = 0;

      if (parsed.data.paymentType === "fee") {
        // Explicit agreed fee payment (or if fee assessed & paid simultaneously)
        feeAllocatedPaise = amountPaise;
      } else if (parsed.data.paymentType === "credit") {
        entryKind = "credit_note";
      } else if (parsed.data.paymentType === "settlement") {
        const quote = calculateSettlementQuote({
          loan: calcLoan,
          entries,
          asOfDate: parsed.data.paymentDate,
          timeZone,
        });
        if (amountPaise < quote.totalSettlementPaise) {
          throw new Error(
            `Settlement amount must cover full quote of ₹${(quote.totalSettlementPaise / 100).toFixed(2)}`
          );
        }
        feeAllocatedPaise = quote.agreedFeesDuePaise;
        interestAllocatedPaise = quote.accruedUnpaidInterestPaise;
        principalAllocatedPaise = quote.outstandingPrincipalPaise;
        creditAppliedPaise = quote.creditsAvailablePaise;
        // Any excess paid above exact settlement goes into interest rounding/adjustment
        const allocatedSum =
          feeAllocatedPaise + interestAllocatedPaise + principalAllocatedPaise - creditAppliedPaise;
        if (amountPaise > allocatedSum) {
          interestAllocatedPaise += amountPaise - allocatedSum;
        }
      } else {
        const accruedTotal = calculateAccruedInterestUpToDate({
          loan: calcLoan,
          entries,
          asOfDate: parsed.data.paymentDate,
          timeZone,
        });
        let accruedUnpaidInterestPaise = Math.max(
          0,
          accruedTotal - ledger.totalInterestPaidPaise
        );

        const schedule = generateInterestSchedule({
          loan: calcLoan,
          entries,
          asOfDate: parsed.data.paymentDate,
          timeZone,
        });
        const remainingScheduledInterestPaise = loan.tenurePeriods
          ? schedule.reduce((sum, s) => sum + s.unpaidInterestPaise, 0)
          : undefined;

        if (
          parsed.data.paymentType === "emi" &&
          (loan.interestMethod === "emi_reducing" || loan.interestMethod === "emi_flat")
        ) {
          const nextUnpaidPeriod = schedule.find(
            (s) => s.unpaidInterestPaise > 0 || s.unpaidPrincipalPaise > 0
          );
          if (nextUnpaidPeriod) {
            accruedUnpaidInterestPaise = Math.max(
              accruedUnpaidInterestPaise,
              nextUnpaidPeriod.unpaidInterestPaise
            );
          }
        }

        const agreedFeesDuePaise = Math.max(
          0,
          ledger.totalFeesAssessedPaise - ledger.totalFeesPaidPaise
        );

        const customAlloc =
          parsed.data.customInterestRupees !== undefined ||
          parsed.data.customPrincipalRupees !== undefined ||
          parsed.data.customFeeRupees !== undefined
            ? {
                interestPaise: rupeesToPaise(parsed.data.customInterestRupees ?? 0),
                principalPaise: rupeesToPaise(parsed.data.customPrincipalRupees ?? 0),
                feePaise: rupeesToPaise(parsed.data.customFeeRupees ?? 0),
              }
            : undefined;

        const alloc = allocatePayment({
          paymentType: parsed.data.paymentType,
          amountPaise,
          outstandingPrincipalPaise,
          accruedUnpaidInterestPaise,
          remainingScheduledInterestPaise,
          agreedFeesDuePaise,
          allocationOrder:
            parsed.data.paymentType === "emi"
              ? "fees_interest_principal"
              : loan.allocationOrder,
          customAllocation: customAlloc,
        });

        principalAllocatedPaise = alloc.principalAllocatedPaise;
        interestAllocatedPaise = alloc.interestAllocatedPaise;
        feeAllocatedPaise = alloc.feeAllocatedPaise;
        excessCreditPaise = alloc.unallocatedCreditPaise;
      }

      const year = paymentDateUTC.getUTCFullYear();
      const seq = await getNextSequence(`receipt_${year}`, session);
      const prefix = settings.receiptPrefix || "SLM-RCP";
      const receiptNumber = `${prefix}-${year}-${String(seq).padStart(4, "0")}`;

      const [newPayment] = await Payment.create(
        [
          {
            receiptNumber,
            loanId: loan._id,
            customerId: customer._id,
            entryKind,
            paymentType: parsed.data.paymentType,
            amountPaise,
            principalAllocatedPaise,
            interestAllocatedPaise,
            feeAllocatedPaise,
            creditAppliedPaise,
            excessCreditPaise,
            paymentDate: paymentDateUTC,
            method: parsed.data.method,
            reference: parsed.data.reference || "",
            notes: parsed.data.notes || "",
            createdBy: actor.id,
            createdByName: actor.name,
          },
        ],
        session ? { session } : undefined
      );

      const updatedEntries: LedgerEntryForCalc[] = [
        ...entries,
        {
          _id: String(newPayment._id),
          entryKind,
          paymentType: parsed.data.paymentType,
          amountPaise,
          principalAllocatedPaise,
          interestAllocatedPaise,
          feeAllocatedPaise,
          creditAppliedPaise,
          excessCreditPaise,
          paymentDate: paymentDateUTC,
        },
      ];

      const isSettled = parsed.data.paymentType === "settlement";
      const reconciled = reconcileLoanFromLedger({
        loan: {
          ...calcLoan,
          settledAt: isSettled ? paymentDateUTC : loan.settledAt,
        },
        entries: updatedEntries,
        asOfDate: toBusinessDateKey(new Date(), timeZone),
        timeZone,
        explicitSettled: isSettled,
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
      if (isSettled) {
        loan.settledAt = paymentDateUTC;
      }
      loan.updatedBy = actor.id as unknown as typeof loan.updatedBy;
      await loan.save({ session: session ?? undefined });

      if (reconciled.status === "settled" || reconciled.status === "closed") {
        await Reminder.updateMany(
          { loanId: loan._id, status: { $in: ["scheduled", "due", "overdue", "sent"] } },
          { $set: { status: "paid" } },
          session ? { session } : undefined
        );
      }

      if (entryKind === "payment") {
        await postWalletEntry({
          actor,
          entryType: "loan_repayment",
          signedAmountPaise: amountPaise,
          transactionDate: paymentDateUTC,
          method: parsed.data.method,
          reference: receiptNumber,
          notes: `${parsed.data.paymentType.toUpperCase()} collected from ${customer.name} (${loan.loanNumber})`,
          loanId: loan._id,
          paymentId: newPayment._id,
          customerId: customer._id,
          session,
        });
      }

      await recordAuditLog({
        actor,
        action: isSettled ? "LOAN_SETTLED" : "PAYMENT_RECORDED",
        entityType: "payment",
        entityId: String(newPayment._id),
        summary: `Recorded ${parsed.data.paymentType} payment ${receiptNumber} of ₹${parsed.data.amountRupees} on ${loan.loanNumber}`,
        metadata: {
          loanNumber: loan.loanNumber,
          receiptNumber,
          amountPaise,
          principalAllocatedPaise,
          interestAllocatedPaise,
          feeAllocatedPaise,
        },
        session,
      });

      return {
        paymentId: String(newPayment._id),
        receiptNumber,
        loanId: String(loan._id),
        customerId: String(customer._id),
      };
    });

    revalidatePath("/payments");
    revalidatePath("/loans");
    revalidatePath(`/loans/${result.loanId}`);
    revalidatePath(`/customers/${result.customerId}`);
    revalidatePath("/dashboard");
    revalidatePath("/wallet");
    revalidatePath("/reminders");
    revalidatePath("/reports");
    return { ok: true as const, ...result };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Failed to record payment",
    };
  }
}

export async function reversePayment(input: ReversePaymentInput) {
  const actor = await requirePermission("payments:reverse");
  const parsed = reversePaymentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || "Invalid reversal data" };
  }

  const settings = await getBusinessSettings();
  const timeZone = settings.timezone || "Asia/Kolkata";
  const reversalDateUTC = parseBusinessDateUTC(parsed.data.reversalDate, timeZone);

  try {
    const result = await withDbTransaction(async (session) => {
      const original = await Payment.findById(parsed.data.paymentId).session(session ?? null);
      if (!original) {
        throw new Error("Original payment entry not found");
      }
      if (original.entryKind === "reversal") {
        throw new Error("Cannot reverse a reversal entry");
      }

      const existingReversal = await Payment.findOne({
        reversedPaymentId: original._id,
        entryKind: "reversal",
      }).session(session ?? null);
      if (existingReversal) {
        throw new Error(
          `Payment ${original.receiptNumber} has already been reversed by ${existingReversal.receiptNumber}`
        );
      }

      const loan = await Loan.findById(original.loanId).session(session ?? null);
      if (!loan) {
        throw new Error("Associated loan not found");
      }

      const year = reversalDateUTC.getUTCFullYear();
      const seq = await getNextSequence(`receipt_${year}`, session);
      const prefix = settings.receiptPrefix || "SLM-RCP";
      const receiptNumber = `${prefix}-REV-${year}-${String(seq).padStart(4, "0")}`;

      const [reversalDoc] = await Payment.create(
        [
          {
            receiptNumber,
            loanId: original.loanId,
            customerId: original.customerId,
            entryKind: "reversal",
            paymentType: "reversal",
            amountPaise: -original.amountPaise,
            principalAllocatedPaise: -original.principalAllocatedPaise,
            interestAllocatedPaise: -original.interestAllocatedPaise,
            feeAllocatedPaise: -original.feeAllocatedPaise,
            creditAppliedPaise: -original.creditAppliedPaise,
            excessCreditPaise: -(original.excessCreditPaise ?? 0),
            paymentDate: reversalDateUTC,
            method: original.method,
            reference: `REV-OF-${original.receiptNumber}`,
            notes: `Reversal of ${original.receiptNumber}: ${parsed.data.reason}`,
            reversedPaymentId: original._id,
            reversalReason: parsed.data.reason,
            createdBy: actor.id,
            createdByName: actor.name,
          },
        ],
        session ? { session } : undefined
      );

      const allPayments = await Payment.find({ loanId: loan._id })
        .sort({ paymentDate: 1, createdAt: 1 })
        .session(session ?? null)
        .lean();

      const wasSettlementReversed = original.paymentType === "settlement";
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
          settledAt: wasSettlementReversed ? null : loan.settledAt,
        },
        entries: allPayments.map((p) => ({
          _id: String(p._id),
          entryKind: p.entryKind,
          paymentType: p.paymentType,
          amountPaise: p.amountPaise,
          principalAllocatedPaise: p.principalAllocatedPaise,
          interestAllocatedPaise: p.interestAllocatedPaise,
          feeAllocatedPaise: p.feeAllocatedPaise,
          creditAppliedPaise: p.creditAppliedPaise,
          excessCreditPaise: p.excessCreditPaise ?? 0,
          paymentDate: p.paymentDate,
        })),
        asOfDate: toBusinessDateKey(new Date(), timeZone),
        timeZone,
        explicitSettled: wasSettlementReversed ? false : loan.status === "settled",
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
      if (wasSettlementReversed) {
        loan.settledAt = null;
      }
      await loan.save({ session: session ?? undefined });

      if (original.entryKind === "payment") {
        await postWalletEntry({
          actor,
          entryType: "repayment_reversal",
          signedAmountPaise: -original.amountPaise,
          transactionDate: reversalDateUTC,
          method: original.method,
          reference: receiptNumber,
          notes: `Reversal of ${original.receiptNumber} (${loan.loanNumber}): ${parsed.data.reason}`,
          loanId: loan._id,
          paymentId: reversalDoc._id,
          customerId: original.customerId,
          enforceSufficientFunds: false,
          session,
        });
      }

      await recordAuditLog({
        actor,
        action: "PAYMENT_REVERSED",
        entityType: "payment",
        entityId: String(reversalDoc._id),
        summary: `Posted reversal ${receiptNumber} for ${original.receiptNumber}: ${parsed.data.reason}`,
        metadata: {
          originalPaymentId: String(original._id),
          originalReceiptNumber: original.receiptNumber,
          reason: parsed.data.reason,
        },
        session,
      });

      return {
        reversalId: String(reversalDoc._id),
        receiptNumber,
        loanId: String(loan._id),
        customerId: String(loan.customerId),
      };
    });

    revalidatePath("/payments");
    revalidatePath("/loans");
    revalidatePath(`/loans/${result.loanId}`);
    revalidatePath(`/customers/${result.customerId}`);
    revalidatePath("/dashboard");
    revalidatePath("/wallet");
    revalidatePath("/reports");
    return { ok: true as const, ...result };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Failed to reverse payment",
    };
  }
}
