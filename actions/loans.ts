"use server";

import { revalidatePath } from "next/cache";
import { connectDB, withDbTransaction } from "@/lib/mongodb";
import { requireAnyPermission, requirePermission } from "@/lib/auth";
import { Customer } from "@/models/Customer";
import { Loan } from "@/models/Loan";
import { Payment } from "@/models/Payment";
import { getNextSequence } from "@/models/Counter";
import {
  createLoanSchema,
  modifyLoanSchema,
  type CreateLoanInput,
  type ModifyLoanInput,
} from "@/schemas/loan";
import { computeLoanDisbursement, rupeesToPaise } from "@/lib/calculations/money";
import {
  calculateAccruedInterestUpToDate,
  calculateMonthlyEmiPaise,
  calculatePeriodInterestPaise,
  calculateSettlementQuote,
  computeOverpaymentSummary,
  generateInterestSchedule,
  reconcileLoanFromLedger,
} from "@/lib/calculations/interest";
import { addMonthsUTC, parseBusinessDateUTC, toBusinessDateKey } from "@/lib/timezone";
import { getBusinessSettings } from "@/lib/settings-helper";
import { recordAuditLog } from "@/lib/audit";
import { postWalletEntry } from "@/lib/wallet-helper";

export async function listLoans(params?: { status?: string; search?: string }) {
  await requireAnyPermission(["loans:view", "payments:record"]);
  await connectDB();

  const settings = await getBusinessSettings();
  const timeZone = settings.timezone || "Asia/Kolkata";
  const todayKey = toBusinessDateKey(new Date(), timeZone);

  const filter: Record<string, unknown> = {};
  if (params?.status && params.status !== "all") {
    filter.status = params.status;
  }

  const loans = await Loan.find(filter)
    .select(
      "loanNumber customerId principalPaise documentFeePaise depositAmountPaise netDisbursedPaise outstandingPrincipalPaise totalPrincipalPaidPaise totalInterestPaidPaise totalCreditsPaise ratePercent ratePeriod collectionFrequency interestMethod collectionType dayCountConvention roundingMode gracePeriodDays lateFeeEnabled lateFeeType lateFeeValue allocationOrder earlySettlementRule emiAmountPaise tenurePeriods notes startDate nextDueDate status"
    )
    .sort({ createdAt: -1 })
    .lean();
  if (loans.length === 0) return [];

  const customerIds = [...new Set(loans.map((l) => l.customerId))];
  const customers = await Customer.find({ _id: { $in: customerIds } })
    .select("name phone customerCode")
    .lean();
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
          l.interestMethod === "simple_reducing" || l.interestMethod === "emi_reducing"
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

      const emiAmountPaise =
        l.collectionType === "emi" ||
        l.interestMethod === "emi_reducing" ||
        l.interestMethod === "emi_flat"
          ? l.emiAmountPaise ||
            calculateMonthlyEmiPaise({
              principalPaise: l.principalPaise,
              ratePercent: l.ratePercent,
              ratePeriod: l.ratePeriod,
              tenureMonths: l.tenurePeriods || 12,
              roundingMode: l.roundingMode,
              interestMethod: l.interestMethod,
            })
          : 0;

      const disbursement = computeLoanDisbursement({
        principalPaise: l.principalPaise,
        documentFeePaise: l.documentFeePaise ?? 0,
        depositAmountPaise: l.depositAmountPaise ?? 0,
      });

      return {
        id: String(l._id),
        loanNumber: l.loanNumber,
        customerId: String(l.customerId),
        customerName: cust?.name || "Unknown",
        customerPhone: cust?.phone || "",
        customerCode: cust?.customerCode || "",
        principalPaise: l.principalPaise,
        documentFeePaise: disbursement.documentFeePaise,
        depositAmountPaise: disbursement.depositAmountPaise,
        netDisbursedPaise:
          l.netDisbursedPaise != null && l.netDisbursedPaise > 0
            ? l.netDisbursedPaise
            : disbursement.netDisbursedPaise,
        outstandingPrincipalPaise: l.outstandingPrincipalPaise,
        totalPrincipalPaidPaise: l.totalPrincipalPaidPaise,
        totalInterestPaidPaise: l.totalInterestPaidPaise,
        totalCreditsPaise: l.totalCreditsPaise ?? 0,
        scheduledPeriodInterestPaise,
        emiAmountPaise,
        tenurePeriods: l.tenurePeriods,
        ratePercent: l.ratePercent,
        ratePeriod: l.ratePeriod,
        collectionFrequency: l.collectionFrequency,
        interestMethod: l.interestMethod,
        collectionType: l.collectionType,
        dayCountConvention: l.dayCountConvention,
        roundingMode: l.roundingMode,
        gracePeriodDays: l.gracePeriodDays,
        lateFeeEnabled: l.lateFeeEnabled,
        lateFeeType: l.lateFeeType,
        lateFeeValue: l.lateFeeValue,
        allocationOrder: l.allocationOrder,
        earlySettlementRule: l.earlySettlementRule,
        notes: l.notes || "",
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
  const actor = await requirePermission("loans:create");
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
  const documentFeePaise = rupeesToPaise(parsed.data.documentFeeRupees ?? 0);
  const depositAmountPaise = rupeesToPaise(parsed.data.depositAmountRupees ?? 0);
  const disbursement = computeLoanDisbursement({
    principalPaise,
    documentFeePaise,
    depositAmountPaise,
  });
  if (disbursement.totalDeductionsPaise >= principalPaise) {
    return {
      ok: false as const,
      error:
        "Document fees + deposit amount must be less than the loan principal amount",
    };
  }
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

  const alreadyPaidPrincipalPaise = rupeesToPaise(
    parsed.data.alreadyPaidPrincipalRupees ?? 0
  );
  const alreadyPaidInterestPaise = rupeesToPaise(
    parsed.data.alreadyPaidInterestRupees ?? 0
  );
  const totalAlreadyPaidPaise = alreadyPaidPrincipalPaise + alreadyPaidInterestPaise;
  if (alreadyPaidPrincipalPaise > principalPaise) {
    return {
      ok: false as const,
      error: "Already paid principal cannot exceed loan principal amount",
    };
  }

  const isEmi =
    parsed.data.collectionType === "emi" ||
    parsed.data.interestMethod === "emi_reducing" ||
    parsed.data.interestMethod === "emi_flat";
  const effectiveMethod =
    parsed.data.interestMethod === "emi_flat"
      ? "emi_flat"
      : isEmi
        ? "emi_reducing"
        : parsed.data.interestMethod;
  const effectiveCollectionType = isEmi ? "emi" : parsed.data.collectionType;
  const emiAmountPaise = isEmi
    ? calculateMonthlyEmiPaise({
        principalPaise,
        ratePercent: parsed.data.ratePercent,
        ratePeriod: parsed.data.ratePeriod,
        tenureMonths: parsed.data.tenurePeriods || 12,
        roundingMode: parsed.data.roundingMode,
        interestMethod: effectiveMethod,
      })
    : undefined;

  try {
    const created = await withDbTransaction(async (session) => {
      const [loan] = await Loan.create(
        [
          {
            loanNumber,
            customerId: customer._id,
            principalPaise,
            documentFeePaise: disbursement.documentFeePaise,
            depositAmountPaise: disbursement.depositAmountPaise,
            netDisbursedPaise: disbursement.netDisbursedPaise,
            ratePercent: parsed.data.ratePercent,
            ratePeriod: parsed.data.ratePeriod,
            collectionFrequency: parsed.data.collectionFrequency,
            interestMethod: effectiveMethod,
            collectionType: effectiveCollectionType,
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
            emiAmountPaise,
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
          },
        ],
        session ? { session } : undefined
      );

      // Deduct net loan disbursed from Business Wallet (enforces available balance)
      await postWalletEntry({
        actor,
        entryType: "loan_disbursement",
        signedAmountPaise: -disbursement.netDisbursedPaise,
        transactionDate: startUTC,
        method: "cash",
        reference: loan.loanNumber,
        notes: `Loan disbursed to ${customer.name} (Principal ₹${(principalPaise / 100).toFixed(0)}${
          disbursement.totalDeductionsPaise > 0
            ? ` - Doc Fee ₹${(disbursement.documentFeePaise / 100).toFixed(0)} - Deposit ₹${(disbursement.depositAmountPaise / 100).toFixed(0)}`
            : ""
        })`,
        loanId: loan._id,
        customerId: customer._id,
        enforceSufficientFunds: true,
        session,
      });

      if (totalAlreadyPaidPaise > 0) {
        const paidDateStr = parsed.data.alreadyPaidDate || parsed.data.startDate;
        const paidDateUTC = parseBusinessDateUTC(paidDateStr, timeZone);
        const rcpYear = paidDateUTC.getUTCFullYear();
        const rcpSeq = await getNextSequence(`receipt_${rcpYear}`, session);
        const prefix = settings.receiptPrefix || "SLM-RCP";
        const receiptNumber = `${prefix}-${rcpYear}-${String(rcpSeq).padStart(4, "0")}`;

        const paymentType =
          alreadyPaidPrincipalPaise > 0 && alreadyPaidInterestPaise === 0
            ? "principal"
            : alreadyPaidInterestPaise > 0 && alreadyPaidPrincipalPaise === 0
              ? "interest"
              : "partial";

        const [priorPayment] = await Payment.create(
          [
            {
              receiptNumber,
              loanId: loan._id,
              customerId: customer._id,
              entryKind: "payment",
              paymentType,
              amountPaise: totalAlreadyPaidPaise,
              principalAllocatedPaise: alreadyPaidPrincipalPaise,
              interestAllocatedPaise: alreadyPaidInterestPaise,
              feeAllocatedPaise: 0,
              creditAppliedPaise: 0,
              paymentDate: paidDateUTC,
              method: parsed.data.alreadyPaidMethod || "cash",
              reference: "PRIOR-PAID",
              notes: "Prior / already paid amount recorded at loan creation",
              createdBy: actor.id,
              createdByName: actor.name,
            },
          ],
          session ? { session } : undefined
        );

        await postWalletEntry({
          actor,
          entryType: "loan_repayment",
          signedAmountPaise: totalAlreadyPaidPaise,
          transactionDate: paidDateUTC,
          method: parsed.data.alreadyPaidMethod || "cash",
          reference: receiptNumber,
          notes: `Prior payment recorded at loan creation from ${customer.name} (${loan.loanNumber})`,
          loanId: loan._id,
          paymentId: priorPayment._id,
          customerId: customer._id,
          session,
        });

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
          },
          entries: [
            {
              entryKind: "payment",
              paymentType,
              amountPaise: totalAlreadyPaidPaise,
              principalAllocatedPaise: alreadyPaidPrincipalPaise,
              interestAllocatedPaise: alreadyPaidInterestPaise,
              feeAllocatedPaise: 0,
              creditAppliedPaise: 0,
              paymentDate: paidDateUTC,
            },
          ],
          asOfDate: toBusinessDateKey(new Date(), timeZone),
          timeZone,
        });

        loan.outstandingPrincipalPaise = reconciled.outstandingPrincipalPaise;
        loan.totalPrincipalPaidPaise = reconciled.totalPrincipalPaidPaise;
        loan.totalInterestPaidPaise = reconciled.totalInterestPaidPaise;
        loan.lastPaymentDate = reconciled.lastPaymentDate;
        loan.nextDueDate = reconciled.nextDueDate;
        loan.status = reconciled.status;
        await loan.save({ session: session ?? undefined });
      }

      await recordAuditLog({
        actor,
        action: "LOAN_CREATED",
        entityType: "loan",
        entityId: String(loan._id),
        summary: `Issued loan ${loan.loanNumber} to ${customer.name} for ₹${parsed.data.principalRupees} at ${parsed.data.ratePercent}% ${parsed.data.ratePeriod === "per_month" ? "per month" : "per year"}${
          disbursement.totalDeductionsPaise > 0
            ? ` (doc fee ₹${(disbursement.documentFeePaise / 100).toFixed(2)}, deposit ₹${(disbursement.depositAmountPaise / 100).toFixed(2)}, net given ₹${(disbursement.netDisbursedPaise / 100).toFixed(2)})`
            : ""
        }${
          totalAlreadyPaidPaise > 0
            ? ` (reduced by already paid ₹${(totalAlreadyPaidPaise / 100).toFixed(2)})`
            : ""
        }`,
        metadata: {
          principalPaise,
          documentFeePaise: disbursement.documentFeePaise,
          depositAmountPaise: disbursement.depositAmountPaise,
          netDisbursedPaise: disbursement.netDisbursedPaise,
          alreadyPaidPrincipalPaise,
          alreadyPaidInterestPaise,
          outstandingPrincipalPaise: loan.outstandingPrincipalPaise,
          ratePercent: parsed.data.ratePercent,
          ratePeriod: parsed.data.ratePeriod,
          collectionFrequency: parsed.data.collectionFrequency,
          interestMethod: effectiveMethod,
          dayCountConvention: parsed.data.dayCountConvention,
        },
        session,
      });

      return loan;
    });

    revalidatePath("/loans");
    revalidatePath("/payments");
    revalidatePath("/dashboard");
    revalidatePath("/wallet");
    revalidatePath(`/customers/${customer._id}`);
    return { ok: true as const, id: String(created._id), loanNumber };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Failed to create loan",
    };
  }
}

export async function modifyLoan(input: ModifyLoanInput) {
  const actor = await requirePermission("loans:modify");
  const parsed = modifyLoanSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message || "Invalid loan modification data",
    };
  }

  const settings = await getBusinessSettings();
  const timeZone = settings.timezone || "Asia/Kolkata";
  const todayKey = toBusinessDateKey(new Date(), timeZone);

  try {
    const result = await withDbTransaction(async (session) => {
      const loan = await Loan.findById(parsed.data.loanId).session(session ?? null);
      if (!loan) {
        throw new Error("Loan not found");
      }

      const existingPayments = await Payment.find({ loanId: loan._id })
        .sort({ paymentDate: 1, createdAt: 1 })
        .session(session ?? null)
        .lean();

      const existingEntries = existingPayments.map((p) => ({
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

      const newPrincipalPaise = rupeesToPaise(parsed.data.principalRupees);
      const newDocumentFeePaise = rupeesToPaise(parsed.data.documentFeeRupees ?? 0);
      const newDepositAmountPaise = rupeesToPaise(parsed.data.depositAmountRupees ?? 0);
      const newDisbursement = computeLoanDisbursement({
        principalPaise: newPrincipalPaise,
        documentFeePaise: newDocumentFeePaise,
        depositAmountPaise: newDepositAmountPaise,
      });
      if (newDisbursement.totalDeductionsPaise >= newPrincipalPaise) {
        throw new Error(
          "Document fees + deposit amount must be less than the loan principal amount"
        );
      }
      const additionalPaidPrincipalPaise = rupeesToPaise(
        parsed.data.additionalPaidPrincipalRupees ?? 0
      );
      const additionalPaidInterestPaise = rupeesToPaise(
        parsed.data.additionalPaidInterestRupees ?? 0
      );
      const totalAdditionalPaidPaise =
        additionalPaidPrincipalPaise + additionalPaidInterestPaise;

      const existingPrincipalPaid = existingEntries.reduce(
        (sum, e) => sum + e.principalAllocatedPaise,
        0
      );

      if (newPrincipalPaise < existingPrincipalPaid + additionalPaidPrincipalPaise) {
        throw new Error(
          `Modified principal (₹${parsed.data.principalRupees}) cannot be less than total principal already paid (₹${((existingPrincipalPaid + additionalPaidPrincipalPaise) / 100).toFixed(2)})`
        );
      }

      const startUTC = parseBusinessDateUTC(parsed.data.startDate, timeZone);
      const monthsStep = parsed.data.collectionFrequency === "monthly" ? 1 : 12;
      const maturityDate = parsed.data.tenurePeriods
        ? addMonthsUTC(startUTC, parsed.data.tenurePeriods * monthsStep)
        : undefined;

      const lateFeeValue =
        parsed.data.lateFeeEnabled && parsed.data.lateFeeType === "flat_paise"
          ? rupeesToPaise(parsed.data.lateFeeValue)
          : parsed.data.lateFeeEnabled
            ? parsed.data.lateFeeValue
            : 0;

      const isEmi =
        parsed.data.collectionType === "emi" ||
        parsed.data.interestMethod === "emi_reducing" ||
        parsed.data.interestMethod === "emi_flat";
      const effectiveMethod =
        parsed.data.interestMethod === "emi_flat"
          ? "emi_flat"
          : isEmi
            ? "emi_reducing"
            : parsed.data.interestMethod;
      const effectiveCollectionType = isEmi ? "emi" : parsed.data.collectionType;
      const emiAmountPaise = isEmi
        ? calculateMonthlyEmiPaise({
            principalPaise: newPrincipalPaise,
            ratePercent: parsed.data.ratePercent,
            ratePeriod: parsed.data.ratePeriod,
            tenureMonths: parsed.data.tenurePeriods || 12,
            roundingMode: parsed.data.roundingMode,
            interestMethod: effectiveMethod,
          })
        : undefined;

      const previousSnapshot = {
        principalPaise: loan.principalPaise,
        documentFeePaise: loan.documentFeePaise ?? 0,
        depositAmountPaise: loan.depositAmountPaise ?? 0,
        netDisbursedPaise:
          loan.netDisbursedPaise ??
          computeLoanDisbursement({
            principalPaise: loan.principalPaise,
            documentFeePaise: loan.documentFeePaise ?? 0,
            depositAmountPaise: loan.depositAmountPaise ?? 0,
          }).netDisbursedPaise,
        outstandingPrincipalPaise: loan.outstandingPrincipalPaise,
        ratePercent: loan.ratePercent,
        ratePeriod: loan.ratePeriod,
        collectionFrequency: loan.collectionFrequency,
        interestMethod: loan.interestMethod,
        collectionType: loan.collectionType,
        tenurePeriods: loan.tenurePeriods,
      };

      const allEntries = [...existingEntries];
      let adjustmentReceiptNumber: string | null = null;

      if (totalAdditionalPaidPaise > 0) {
        const paidDateStr = parsed.data.additionalPaidDate || todayKey;
        const paidDateUTC = parseBusinessDateUTC(paidDateStr, timeZone);
        const rcpYear = paidDateUTC.getUTCFullYear();
        const rcpSeq = await getNextSequence(`receipt_${rcpYear}`, session);
        const prefix = settings.receiptPrefix || "SLM-RCP";
        adjustmentReceiptNumber = `${prefix}-${rcpYear}-${String(rcpSeq).padStart(4, "0")}`;

        const paymentType =
          additionalPaidPrincipalPaise > 0 && additionalPaidInterestPaise === 0
            ? "principal"
            : additionalPaidInterestPaise > 0 && additionalPaidPrincipalPaise === 0
              ? "interest"
              : "partial";

        const [newEntry] = await Payment.create(
          [
            {
              receiptNumber: adjustmentReceiptNumber,
              loanId: loan._id,
              customerId: loan.customerId,
              entryKind: "payment",
              paymentType,
              amountPaise: totalAdditionalPaidPaise,
              principalAllocatedPaise: additionalPaidPrincipalPaise,
              interestAllocatedPaise: additionalPaidInterestPaise,
              feeAllocatedPaise: 0,
              creditAppliedPaise: 0,
              paymentDate: paidDateUTC,
              method: parsed.data.additionalPaidMethod || "cash",
              reference: "LOAN-MODIFY-REDUCTION",
              notes: `Already paid amount recorded during loan modify: ${parsed.data.modificationReason}`,
              createdBy: actor.id,
              createdByName: actor.name,
            },
          ],
          session ? { session } : undefined
        );

        await postWalletEntry({
          actor,
          entryType: "loan_repayment",
          signedAmountPaise: totalAdditionalPaidPaise,
          transactionDate: paidDateUTC,
          method: parsed.data.additionalPaidMethod || "cash",
          reference: adjustmentReceiptNumber,
          notes: `Payment recorded during loan modify (${loan.loanNumber})`,
          loanId: loan._id,
          paymentId: newEntry._id,
          customerId: loan.customerId,
          session,
        });

        allEntries.push({
          _id: String(newEntry._id),
          entryKind: newEntry.entryKind,
          paymentType: newEntry.paymentType,
          amountPaise: newEntry.amountPaise,
          principalAllocatedPaise: newEntry.principalAllocatedPaise,
          interestAllocatedPaise: newEntry.interestAllocatedPaise,
          feeAllocatedPaise: newEntry.feeAllocatedPaise,
          creditAppliedPaise: newEntry.creditAppliedPaise,
          excessCreditPaise: 0,
          paymentDate: newEntry.paymentDate,
        });
      }

      const deltaDisbursedPaise =
        newDisbursement.netDisbursedPaise - previousSnapshot.netDisbursedPaise;
      if (deltaDisbursedPaise !== 0) {
        await postWalletEntry({
          actor,
          entryType: "loan_disbursement_adjustment",
          signedAmountPaise: -deltaDisbursedPaise,
          transactionDate: parseBusinessDateUTC(todayKey, timeZone),
          method: "cash",
          reference: loan.loanNumber,
          notes: `Loan disbursement adjusted on modify (${parsed.data.modificationReason})`,
          loanId: loan._id,
          customerId: loan.customerId,
          enforceSufficientFunds: deltaDisbursedPaise > 0,
          session,
        });
      }

      loan.principalPaise = newPrincipalPaise;
      loan.documentFeePaise = newDisbursement.documentFeePaise;
      loan.depositAmountPaise = newDisbursement.depositAmountPaise;
      loan.netDisbursedPaise = newDisbursement.netDisbursedPaise;
      loan.ratePercent = parsed.data.ratePercent;
      loan.ratePeriod = parsed.data.ratePeriod;
      loan.collectionFrequency = parsed.data.collectionFrequency;
      loan.interestMethod = effectiveMethod;
      loan.collectionType = effectiveCollectionType;
      loan.dayCountConvention = parsed.data.dayCountConvention;
      loan.roundingMode = parsed.data.roundingMode;
      loan.gracePeriodDays = parsed.data.gracePeriodDays;
      loan.lateFeeEnabled = parsed.data.lateFeeEnabled;
      loan.lateFeeType = parsed.data.lateFeeEnabled ? parsed.data.lateFeeType : "none";
      loan.lateFeeValue = lateFeeValue;
      loan.allocationOrder = parsed.data.allocationOrder;
      loan.earlySettlementRule = parsed.data.earlySettlementRule;
      loan.conventionConfirmed = true;
      loan.conventionConfirmedAt = new Date();
      loan.startDate = startUTC;
      loan.tenurePeriods = parsed.data.tenurePeriods;
      loan.emiAmountPaise = emiAmountPaise;
      loan.maturityDate = maturityDate;
      loan.notes = parsed.data.notes || "";
      loan.updatedBy = actor.id as unknown as typeof loan.updatedBy;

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
        entries: allEntries,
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
      await loan.save({ session: session ?? undefined });

      await recordAuditLog({
        actor,
        action: "LOAN_MODIFIED",
        entityType: "loan",
        entityId: String(loan._id),
        summary: `Modified loan ${loan.loanNumber}: ${parsed.data.modificationReason}${
          adjustmentReceiptNumber
            ? ` (reduced by already paid ₹${(totalAdditionalPaidPaise / 100).toFixed(2)}, receipt ${adjustmentReceiptNumber})`
            : ""
        }`,
        metadata: {
          previous: previousSnapshot,
          next: {
            principalPaise: loan.principalPaise,
            documentFeePaise: loan.documentFeePaise,
            depositAmountPaise: loan.depositAmountPaise,
            netDisbursedPaise: loan.netDisbursedPaise,
            outstandingPrincipalPaise: loan.outstandingPrincipalPaise,
            ratePercent: loan.ratePercent,
            ratePeriod: loan.ratePeriod,
            collectionFrequency: loan.collectionFrequency,
            interestMethod: loan.interestMethod,
            collectionType: loan.collectionType,
            tenurePeriods: loan.tenurePeriods,
          },
          additionalPaidPrincipalPaise,
          additionalPaidInterestPaise,
          adjustmentReceiptNumber,
          reason: parsed.data.modificationReason,
        },
        session,
      });

      return {
        id: String(loan._id),
        loanNumber: loan.loanNumber,
        customerId: String(loan.customerId),
        adjustmentReceiptNumber,
      };
    });

    revalidatePath("/loans");
    revalidatePath(`/loans/${result.id}`);
    revalidatePath(`/customers/${result.customerId}`);
    revalidatePath("/payments");
    revalidatePath("/dashboard");
    revalidatePath("/wallet");
    revalidatePath("/reminders");
    revalidatePath("/reports");
    return { ok: true as const, ...result };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Failed to modify loan",
    };
  }
}

export async function getLoanDetail(loanId: string, settlementAsOfDate?: string) {
  await requirePermission("loans:view");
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
    excessCreditPaise: p.excessCreditPaise ?? 0,
    paymentDate: p.paymentDate,
  }));

  const schedule = generateInterestSchedule({
    loan: calcLoan,
    entries,
    asOfDate: todayKey,
    timeZone,
  });

  const overpaymentSummary = computeOverpaymentSummary({
    loan: calcLoan,
    entries,
    schedule,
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

  const loanDisbursement = computeLoanDisbursement({
    principalPaise: loan.principalPaise,
    documentFeePaise: loan.documentFeePaise ?? 0,
    depositAmountPaise: loan.depositAmountPaise ?? 0,
  });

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
      documentFeePaise: loanDisbursement.documentFeePaise,
      depositAmountPaise: loanDisbursement.depositAmountPaise,
      netDisbursedPaise:
        loan.netDisbursedPaise != null && loan.netDisbursedPaise > 0
          ? loan.netDisbursedPaise
          : loanDisbursement.netDisbursedPaise,
      outstandingPrincipalPaise: Math.max(
        0,
        loan.principalPaise - overpaymentSummary.totalPrincipalPaidPaise
      ),
      totalPrincipalPaidPaise: overpaymentSummary.totalPrincipalPaidPaise,
      totalInterestPaidPaise: overpaymentSummary.effectiveInterestPaidPaise,
      scheduledTotalInterestPaise: overpaymentSummary.scheduledTotalInterestPaise,
      totalCashPaidPaise: overpaymentSummary.totalCashPaidPaise,
      totalFeesAssessedPaise: overpaymentSummary.totalFeesAssessedPaise,
      totalFeesPaidPaise: overpaymentSummary.totalFeesPaidPaise,
      totalCreditsPaise: overpaymentSummary.effectiveCreditsPaise,
      accruedUnpaidInterestTodayPaise:
        loan.status === "settled" || loan.status === "closed"
          ? 0
          : Math.max(0, totalAccruedToday - overpaymentSummary.totalInterestPaidPaise),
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
      tenurePeriods: loan.tenurePeriods ?? null,
      emiAmountPaise:
        loan.collectionType === "emi" ||
        loan.interestMethod === "emi_reducing" ||
        loan.interestMethod === "emi_flat"
          ? loan.emiAmountPaise ||
            calculateMonthlyEmiPaise({
              principalPaise: loan.principalPaise,
              ratePercent: loan.ratePercent,
              ratePeriod: loan.ratePeriod,
              tenureMonths: loan.tenurePeriods || 12,
              roundingMode: loan.roundingMode,
              interestMethod: loan.interestMethod,
            })
          : null,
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
      excessCreditPaise: p.excessCreditPaise ?? 0,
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
  await requirePermission("loans:view");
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
      excessCreditPaise: p.excessCreditPaise ?? 0,
      paymentDate: p.paymentDate,
    })),
    asOfDate,
    timeZone,
  });

  return { ok: true as const, quote };
}

export async function reconcileLoanAction(loanId: string) {
  const actor = await requirePermission("loans:modify");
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
      excessCreditPaise: p.excessCreditPaise ?? 0,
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
