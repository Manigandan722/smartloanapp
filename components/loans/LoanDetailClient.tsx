"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calculator,
  CheckCircle2,
  Download,
  Pencil,
  RefreshCw,
  RotateCcw,
  ReceiptIndianRupee,
} from "lucide-react";
import { ModifyLoanModal } from "@/components/loans/ModifyLoanModal";
import {
  useReconcileLoanMutation,
  useRecordPaymentMutation,
  useReversePaymentMutation,
  useSettlementQuoteQuery,
} from "@/hooks/useLoanManagerQueries";
import { useHasPermission } from "@/components/providers/UserProvider";
import { formatINR } from "@/lib/calculations/money";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Table, Td, Th } from "@/components/ui/table";
import type { InterestSchedulePeriod, SettlementQuote } from "@/types";

interface LoanDetailProps {
  todayKey: string;
  data: {
    business: {
      businessName: string;
      businessAddress: string;
      businessPhone: string;
      businessEmail: string;
      timezone: string;
    };
    loan: {
      id: string;
      loanNumber: string;
      customerId: string;
      customerName: string;
      customerPhone: string;
      customerAddress: string;
      customerCode: string;
      principalPaise: number;
      documentFeePaise?: number;
      depositAmountPaise?: number;
      netDisbursedPaise?: number;
      outstandingPrincipalPaise: number;
      totalPrincipalPaidPaise: number;
      totalInterestPaidPaise: number;
      scheduledTotalInterestPaise?: number;
      totalCashPaidPaise?: number;
      totalFeesAssessedPaise: number;
      totalFeesPaidPaise: number;
      totalCreditsPaise: number;
      accruedUnpaidInterestTodayPaise: number;
      ratePercent: number;
      ratePeriod: string;
      collectionFrequency: string;
      interestMethod: string;
      collectionType: string;
      dayCountConvention: string;
      roundingMode: string;
      gracePeriodDays: number;
      lateFeeEnabled: boolean;
      lateFeeType: string;
      lateFeeValue: number;
      allocationOrder: string;
      earlySettlementRule: string;
      tenurePeriods?: number | null;
      emiAmountPaise?: number | null;
      startDate: string;
      nextDueDate: string;
      settledAt: string | null;
      status: string;
      notes: string;
    };
    schedule: InterestSchedulePeriod[];
    settlementQuote: SettlementQuote;
    payments: Array<{
      id: string;
      receiptNumber: string;
      entryKind: string;
      paymentType: string;
      amountPaise: number;
      principalAllocatedPaise: number;
      interestAllocatedPaise: number;
      feeAllocatedPaise: number;
      creditAppliedPaise: number;
      excessCreditPaise?: number;
      paymentDate: string;
      method: string;
      reference: string;
      notes: string;
      reversedPaymentId: string | null;
      reversalReason: string;
      isReversed: boolean;
      createdByName: string;
    }>;
  };
}

export function LoanDetailClient({ data, todayKey }: LoanDetailProps) {
  const router = useRouter();
  const [quoteDate, setQuoteDate] = React.useState(data.settlementQuote.asOfDate);

  const { data: quote = data.settlementQuote, isFetching: quoteLoading } =
    useSettlementQuoteQuery(
      data.loan.id,
      quoteDate,
      data.settlementQuote,
      quoteDate === data.settlementQuote.asOfDate
    );

  const reconcileMutation = useReconcileLoanMutation();
  const recordPaymentMutation = useRecordPaymentMutation();
  const reversePaymentMutation = useReversePaymentMutation();

  const [settleOpen, setSettleOpen] = React.useState(false);
  const [settleMethod, setSettleMethod] = React.useState<"cash" | "upi" | "bank_transfer" | "cheque" | "other">("bank_transfer");
  const [settleRef, setSettleRef] = React.useState("");
  const [settleNotes, setSettleNotes] = React.useState("");
  const [settleBusy, setSettleBusy] = React.useState(false);
  const [settleError, setSettleError] = React.useState("");

  const isEmiLoan =
    data.loan.collectionType === "emi" ||
    data.loan.interestMethod === "emi_reducing" ||
    data.loan.interestMethod === "emi_flat";

  const [payOpen, setPayOpen] = React.useState(false);
  const [payType, setPayType] = React.useState<
    "interest" | "principal" | "partial" | "emi"
  >(isEmiLoan ? "emi" : "interest");
  const [payAmount, setPayAmount] = React.useState("");
  const [payDate, setPayDate] = React.useState(todayKey);
  const [payMethod, setPayMethod] = React.useState<"cash" | "upi" | "bank_transfer" | "cheque" | "other">("upi");
  const [payRef, setPayRef] = React.useState("");
  const [payNotes, setPayNotes] = React.useState("");
  const [payBusy, setPayBusy] = React.useState(false);
  const [payError, setPayError] = React.useState("");

  const [revTarget, setRevTarget] = React.useState<{
    id: string;
    receiptNumber: string;
    amountPaise: number;
  } | null>(null);
  const [revReason, setRevReason] = React.useState("");
  const [revBusy, setRevBusy] = React.useState(false);
  const [revError, setRevError] = React.useState("");
  const [modifyOpen, setModifyOpen] = React.useState(false);

  const canModifyLoan = useHasPermission("loans:modify");
  const canRecordPayment = useHasPermission("payments:record");
  const canReversePayment = useHasPermission("payments:reverse");

  const reconciling = reconcileMutation.isPending;

  const refreshQuote = React.useCallback((newDate: string) => {
    setQuoteDate(newDate);
  }, []);

  const handleReconcile = React.useCallback(async () => {
    await reconcileMutation.mutateAsync(data.loan.id);
    router.refresh();
  }, [data.loan.id, reconcileMutation, router]);

  const handleRecordPayment = React.useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setPayError("");
      setPayBusy(true);
      const res = await recordPaymentMutation.mutateAsync({
        loanId: data.loan.id,
        paymentType: payType,
        amountRupees: Number(payAmount),
        paymentDate: payDate,
        method: payMethod,
        reference: payRef,
        notes: payNotes,
      });
      setPayBusy(false);
      if (!res.ok) {
        setPayError(res.error);
        return;
      }
      setPayOpen(false);
      setPayAmount("");
      setPayRef("");
      setPayNotes("");
      router.refresh();
    },
    [
      data.loan.id,
      payAmount,
      payDate,
      payMethod,
      payNotes,
      payRef,
      payType,
      recordPaymentMutation,
      router,
    ]
  );

  const handleConfirmSettlement = React.useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setSettleError("");
      setSettleBusy(true);
      const res = await recordPaymentMutation.mutateAsync({
        loanId: data.loan.id,
        paymentType: "settlement",
        amountRupees: quote.totalSettlementPaise / 100,
        paymentDate: quoteDate,
        method: settleMethod,
        reference: settleRef,
        notes: settleNotes || `Full settlement as of ${quoteDate}`,
      });
      setSettleBusy(false);
      if (!res.ok) {
        setSettleError(res.error);
        return;
      }
      setSettleOpen(false);
      router.refresh();
    },
    [
      data.loan.id,
      quote.totalSettlementPaise,
      quoteDate,
      recordPaymentMutation,
      router,
      settleMethod,
      settleNotes,
      settleRef,
    ]
  );

  const handleConfirmReversal = React.useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!revTarget) return;
      setRevError("");
      setRevBusy(true);
      const res = await reversePaymentMutation.mutateAsync({
        paymentId: revTarget.id,
        reason: revReason,
        reversalDate: todayKey,
      });
      setRevBusy(false);
      if (!res.ok) {
        setRevError(res.error);
        return;
      }
      setRevTarget(null);
      setRevReason("");
      router.refresh();
    },
    [revReason, revTarget, reversePaymentMutation, router, todayKey]
  );

  const isClosed = data.loan.status === "settled" || data.loan.status === "closed";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <Link href="/loans">
            <Button variant="outline" size="icon" aria-label="Back to loans">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl font-bold text-slate-900 font-mono">
                {data.loan.loanNumber}
              </h1>
              <Badge
                variant={
                  data.loan.status === "overdue"
                    ? "danger"
                    : data.loan.status === "active"
                      ? "success"
                      : "info"
                }
              >
                {data.loan.status.toUpperCase()}
              </Badge>
            </div>
            <p className="text-sm text-slate-600 mt-0.5">
              Borrower:{" "}
              <Link
                href={`/customers/${data.loan.customerId}`}
                className="font-semibold text-emerald-700 hover:underline"
              >
                {data.loan.customerName}
              </Link>{" "}
              ({data.loan.customerPhone})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canModifyLoan && (
            <>
              <Button variant="outline" onClick={() => setModifyOpen(true)}>
                <Pencil className="h-4 w-4" />
                Modify Loan
              </Button>
              <Button variant="outline" onClick={handleReconcile} disabled={reconciling}>
                <RefreshCw className={`h-4 w-4 ${reconciling ? "animate-spin" : ""}`} />
                Reconcile Ledger
              </Button>
            </>
          )}
          {!isClosed && canRecordPayment && (
            <>
              <Button variant="secondary" onClick={() => setSettleOpen(true)}>
                <CheckCircle2 className="h-4 w-4" />
                Settlement Quote
              </Button>
              <Button
                onClick={() => {
                  const firstUnpaid = data.schedule.find(
                    (s) => s.unpaidInterestPaise > 0 || s.unpaidPrincipalPaise > 0
                  );
                  if (firstUnpaid) {
                    const dueAmt = isEmiLoan
                      ? firstUnpaid.unpaidInterestPaise + firstUnpaid.unpaidPrincipalPaise
                      : firstUnpaid.unpaidInterestPaise;
                    setPayAmount(String(dueAmt / 100));
                  }
                  setPayType(isEmiLoan ? "emi" : "interest");
                  setPayOpen(true);
                }}
              >
                <ReceiptIndianRupee className="h-4 w-4" />
                Record Payment
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Balance Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent>
            <p className="text-xs text-slate-500">Original Principal</p>
            <p className="text-xl font-bold text-slate-900 mt-1">
              {formatINR(data.loan.principalPaise)}
            </p>
            {((data.loan.documentFeePaise ?? 0) > 0 ||
              (data.loan.depositAmountPaise ?? 0) > 0) ? (
              <p className="text-[11px] text-emerald-700 font-medium mt-0.5">
                Net Given:{" "}
                {formatINR(
                  data.loan.netDisbursedPaise ??
                    data.loan.principalPaise -
                      (data.loan.documentFeePaise ?? 0) -
                      (data.loan.depositAmountPaise ?? 0)
                )}{" "}
                (Doc {formatINR(data.loan.documentFeePaise ?? 0)} + Dep{" "}
                {formatINR(data.loan.depositAmountPaise ?? 0)})
              </p>
            ) : (
              <p className="text-[11px] text-slate-400 mt-0.5">
                Issued {data.loan.startDate}
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-slate-500">Outstanding Principal</p>
            <p className="text-xl font-bold text-emerald-700 mt-1">
              {formatINR(data.loan.outstandingPrincipalPaise)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Principal paid: {formatINR(data.loan.totalPrincipalPaidPaise)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-slate-500">Accrued Unpaid Interest</p>
            <p className="text-xl font-bold text-amber-700 mt-1">
              {formatINR(data.loan.accruedUnpaidInterestTodayPaise)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Interest paid: {formatINR(data.loan.totalInterestPaidPaise)}
              {data.loan.scheduledTotalInterestPaise
                ? ` / ${formatINR(data.loan.scheduledTotalInterestPaise)}`
                : ""}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-slate-500">
              {data.loan.totalCreditsPaise > 0
                ? isClosed
                  ? "Extra / Refundable Credit"
                  : "Extra / Advance Credit"
                : isEmiLoan
                  ? "Monthly EMI / Next Due"
                  : "Next Due Date"}
            </p>
            <p
              className={`text-xl font-bold mt-1 ${
                data.loan.totalCreditsPaise > 0 ? "text-blue-700" : "text-slate-900"
              }`}
            >
              {data.loan.totalCreditsPaise > 0
                ? formatINR(data.loan.totalCreditsPaise)
                : isClosed
                  ? "Settled"
                  : data.loan.nextDueDate}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {data.loan.totalCreditsPaise > 0
                ? isClosed
                  ? "Overpaid beyond principal + interest"
                  : `Deducted in settlement · Next due: ${data.loan.nextDueDate}`
                : isEmiLoan && data.loan.emiAmountPaise
                  ? `EMI ${formatINR(data.loan.emiAmountPaise)} × ${data.loan.tenurePeriods || data.schedule.length} mo`
                  : `${data.loan.ratePercent}% ${
                      data.loan.ratePeriod === "per_month" ? "per month" : "per year"
                    } (${data.loan.collectionFrequency})`}
            </p>
          </CardContent>
        </Card>
      </div>

      {data.loan.totalCreditsPaise > 0 && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-950">
          <span>
            <strong>Extra Paid Balance: {formatINR(data.loan.totalCreditsPaise)}</strong>{" "}
            {isClosed
              ? `(Total Paid ${formatINR(data.loan.totalCashPaidPaise ?? 0)} vs ${formatINR(
                  data.loan.principalPaise + (data.loan.scheduledTotalInterestPaise ?? data.loan.totalInterestPaidPaise)
                )} total due — refundable to customer).`
              : "is held as Advance Credit and automatically reduces your Settlement Quote."}
          </span>
          {!isClosed && (
            <Button variant="secondary" size="sm" onClick={() => setSettleOpen(true)}>
              Settle with Credit ({formatINR(quote.totalSettlementPaise)})
            </Button>
          )}
        </div>
      )}

      {/* Terms + Settlement Quote Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Agreed Terms &amp; Calculation Rules</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-y-3 gap-x-4 text-xs">
            <div>
              <span className="text-slate-400 block">Rate &amp; Period</span>
              <span className="font-semibold text-slate-800">
                {data.loan.ratePercent}%{" "}
                {data.loan.ratePeriod === "per_month" ? "per month" : "per year"}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Collection Frequency</span>
              <span className="font-semibold text-slate-800 capitalize">
                {data.loan.collectionFrequency} ({data.loan.collectionType.replace(/_/g, " ")})
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Interest Method</span>
              <span className="font-semibold text-slate-800">
                {data.loan.interestMethod === "emi_flat"
                  ? `EMI — Flat Rate (${data.loan.tenurePeriods || data.schedule.length} Months)`
                  : data.loan.interestMethod === "emi_reducing"
                    ? `EMI — Reducing Balance (${data.loan.tenurePeriods || data.schedule.length} Months)`
                    : data.loan.interestMethod === "simple_reducing"
                      ? "Simple on Reducing Principal"
                      : "Simple on Original Principal"}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Day-Count &amp; Rounding</span>
              <span className="font-semibold text-slate-800">
                {data.loan.dayCountConvention.replace("_", "/")} &middot;{" "}
                {data.loan.roundingMode.replace("_", " ")}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Allocation Order</span>
              <span className="font-semibold text-slate-800">
                {data.loan.allocationOrder.replace(/_/g, " → ")}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Early Settlement &amp; Grace</span>
              <span className="font-semibold text-slate-800">
                {data.loan.earlySettlementRule.replace(/_/g, " ")} &middot;{" "}
                {data.loan.gracePeriodDays}d grace
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Upfront Deductions</span>
              <span className="font-semibold text-slate-800">
                Doc Fee {formatINR(data.loan.documentFeePaise ?? 0)} &middot; Deposit{" "}
                {formatINR(data.loan.depositAmountPaise ?? 0)}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Net Given to Customer</span>
              <span className="font-semibold text-emerald-700">
                {formatINR(
                  data.loan.netDisbursedPaise ??
                    data.loan.principalPaise -
                      (data.loan.documentFeePaise ?? 0) -
                      (data.loan.depositAmountPaise ?? 0)
                )}{" "}
                (Issued {data.loan.startDate})
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-6 border-emerald-200 bg-emerald-50/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-emerald-700" />
              Dated Settlement Quote
            </CardTitle>
            <div className="w-40">
              <Input
                type="date"
                value={quoteDate}
                onChange={(e) => refreshQuote(e.target.value)}
                aria-label="Settlement quote date"
              />
            </div>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Outstanding Principal</span>
              <span className="font-semibold tabular-nums">
                {formatINR(quote.outstandingPrincipalPaise)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">+ Accrued Unpaid Interest</span>
              <span className="font-semibold tabular-nums">
                {formatINR(quote.accruedUnpaidInterestPaise)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">+ Agreed Fees Due</span>
              <span className="font-semibold tabular-nums">
                {formatINR(quote.agreedFeesDuePaise)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">&minus; Credits / Advances</span>
              <span className="font-semibold tabular-nums text-emerald-700">
                {formatINR(quote.creditsAvailablePaise)}
              </span>
            </div>
            <div className="border-t border-emerald-200 pt-2 flex justify-between items-center">
              <span className="font-bold text-slate-900">
                Total Settlement ({quote.asOfDate})
              </span>
              <span className="text-lg font-bold text-emerald-800 tabular-nums">
                {quoteLoading ? "Calculating..." : formatINR(quote.totalSettlementPaise)}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">{quote.breakdownNote}</p>
          </CardContent>
        </Card>
      </div>

      {/* Interest / EMI Schedule */}
      <Card>
        <CardHeader>
          <CardTitle>
            {isEmiLoan
              ? `EMI Amortization Schedule (${data.schedule.length} Months)`
              : "Interest Collection Schedule"}
          </CardTitle>
        </CardHeader>
        <Table>
          <thead>
            <tr>
              <Th>#</Th>
              <Th>Period</Th>
              <Th>Due Date</Th>
              <Th>Principal Basis</Th>
              {isEmiLoan && <Th>Principal Part</Th>}
              <Th>Interest Part</Th>
              {isEmiLoan && <Th>Total EMI</Th>}
              <Th>Paid</Th>
              <Th>Unpaid</Th>
              {isEmiLoan && <Th>Balance</Th>}
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {data.schedule.map((row) => {
              const totalPaid = row.paidInterestPaise + row.paidPrincipalPaise;
              const totalUnpaid = row.unpaidInterestPaise + row.unpaidPrincipalPaise;
              return (
                <tr key={row.periodNumber} className="hover:bg-slate-50/70">
                  <Td className="font-mono text-xs">{row.periodNumber}</Td>
                  <Td className="text-xs text-slate-500">
                    {row.periodStart} → {row.dueDate} ({row.daysInPeriod}d)
                  </Td>
                  <Td className="text-xs font-medium">{row.dueDate}</Td>
                  <Td className="tabular-nums text-xs">{formatINR(row.principalBasisPaise)}</Td>
                  {isEmiLoan && (
                    <Td className="tabular-nums text-xs text-blue-700 font-medium">
                      {formatINR(row.scheduledPrincipalPaise)}
                    </Td>
                  )}
                  <Td className="tabular-nums font-medium">{formatINR(row.scheduledInterestPaise)}</Td>
                  {isEmiLoan && (
                    <Td className="tabular-nums font-semibold text-slate-900">
                      {formatINR(row.totalInstallmentPaise)}
                    </Td>
                  )}
                  <Td className="tabular-nums text-emerald-700">{formatINR(totalPaid)}</Td>
                  <Td className="tabular-nums font-semibold text-slate-900">
                    {formatINR(totalUnpaid)}
                  </Td>
                  {isEmiLoan && (
                    <Td className="tabular-nums text-xs text-slate-500">
                      {formatINR(row.closingBalancePaise)}
                    </Td>
                  )}
                  <Td>
                    <Badge
                      variant={
                        row.status === "paid"
                          ? "success"
                          : row.status === "overdue"
                            ? "danger"
                            : row.status === "due" || row.status === "partial"
                              ? "warning"
                              : "neutral"
                      }
                    >
                      {row.status.toUpperCase()}
                    </Badge>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>

      {/* Immutable Payment Ledger */}
      <Card>
        <CardHeader>
          <CardTitle>Immutable Payment Ledger ({data.payments.length})</CardTitle>
        </CardHeader>
        <Table>
          <thead>
            <tr>
              <Th>Receipt #</Th>
              <Th>Date</Th>
              <Th>Type</Th>
              <Th>Amount</Th>
              <Th>Allocation (Int / Prin / Fee)</Th>
              <Th>Mode &amp; Ref</Th>
              <Th className="text-right">Actions</Th>
            </tr>
          </thead>
          <tbody>
            {data.payments.length === 0 ? (
              <tr>
                <Td colSpan={7} className="py-8 text-center text-slate-500">
                  No transactions posted on this loan yet.
                </Td>
              </tr>
            ) : (
              data.payments.map((p) => (
                <tr key={p.id} className={p.isReversed ? "bg-slate-50/80 opacity-75" : ""}>
                  <Td className="font-mono text-xs font-semibold">
                    {p.receiptNumber}
                    {p.isReversed && (
                      <span className="block text-[10px] text-red-600 font-sans">REVERSED</span>
                    )}
                  </Td>
                  <Td className="text-xs whitespace-nowrap">{p.paymentDate}</Td>
                  <Td>
                    <Badge
                      variant={
                        p.entryKind === "reversal"
                          ? "danger"
                          : p.paymentType === "settlement" || p.paymentType === "principal"
                            ? "info"
                            : "success"
                      }
                    >
                      {p.paymentType.toUpperCase()}
                    </Badge>
                  </Td>
                  <Td
                    className={`font-semibold tabular-nums ${
                      p.amountPaise < 0 ? "text-red-600" : "text-slate-900"
                    }`}
                  >
                    {formatINR(p.amountPaise)}
                  </Td>
                  <Td className="text-xs text-slate-600 tabular-nums">
                    {formatINR(p.interestAllocatedPaise)} / {formatINR(p.principalAllocatedPaise)} /{" "}
                    {formatINR(p.feeAllocatedPaise)}
                    {(p.excessCreditPaise ?? 0) > 0 && (
                      <span className="block text-[11px] font-semibold text-blue-700">
                        + Extra Credit: {formatINR(p.excessCreditPaise ?? 0)}
                      </span>
                    )}
                  </Td>
                  <Td className="text-xs">
                    <span className="uppercase font-medium">{p.method.replace("_", " ")}</span>
                    {p.reference && <span className="block text-slate-400">{p.reference}</span>}
                  </Td>
                  <Td className="text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={async () => {
                          const { downloadPaymentReceiptPDF } = await import(
                            "@/lib/exports/pdf"
                          );
                          downloadPaymentReceiptPDF({
                            businessName: data.business.businessName,
                            businessAddress: data.business.businessAddress,
                            businessPhone: data.business.businessPhone,
                            receiptNumber: p.receiptNumber,
                            paymentDate: p.paymentDate,
                            customerName: data.loan.customerName,
                            customerPhone: data.loan.customerPhone,
                            loanNumber: data.loan.loanNumber,
                            paymentType: p.paymentType,
                            method: p.method,
                            reference: p.reference,
                            amountPaise: p.amountPaise,
                            principalAllocatedPaise: p.principalAllocatedPaise,
                            interestAllocatedPaise: p.interestAllocatedPaise,
                            feeAllocatedPaise: p.feeAllocatedPaise,
                            notes: p.notes,
                            recordedBy: p.createdByName,
                          });
                        }}
                      >
                        <Download className="h-3.5 w-3.5" />
                        Receipt
                      </Button>
                      {p.entryKind !== "reversal" && !p.isReversed && canReversePayment && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setRevTarget({
                              id: p.id,
                              receiptNumber: p.receiptNumber,
                              amountPaise: p.amountPaise,
                            });
                            setRevError("");
                          }}
                          title="Post Reversal Entry"
                        >
                          <RotateCcw className="h-3.5 w-3.5 text-red-600" />
                        </Button>
                      )}
                    </div>
                  </Td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
      </Card>

      {/* Record Payment Modal */}
      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title={`Record Payment — ${data.loan.loanNumber}`}
        subtitle={`Customer: ${data.loan.customerName} | Outstanding Principal: ${formatINR(data.loan.outstandingPrincipalPaise)}`}
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          {payError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {payError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="pay-type">Payment Type</Label>
              <Select
                id="pay-type"
                value={payType}
                onChange={(e) =>
                  setPayType(
                    e.target.value as "interest" | "principal" | "partial" | "emi"
                  )
                }
              >
                {isEmiLoan && (
                  <option value="emi">EMI Installment (Interest + Principal)</option>
                )}
                <option value="interest">Interest Only</option>
                <option value="principal">Principal Repayment</option>
                <option value="partial">Partial / Mixed Allocation</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="pay-amt">Amount (₹)</Label>
              <Input
                id="pay-amt"
                type="number"
                step="0.01"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="pay-date">Payment Date</Label>
              <Input
                id="pay-date"
                type="date"
                required
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="pay-method">Payment Method</Label>
              <Select
                id="pay-method"
                value={payMethod}
                onChange={(e) =>
                  setPayMethod(e.target.value as "cash" | "upi" | "bank_transfer" | "cheque" | "other")
                }
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cheque">Cheque</option>
                <option value="other">Other</option>
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="pay-ref">Reference / UTR / Cheque #</Label>
            <Input
              id="pay-ref"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="Optional transaction reference"
            />
          </div>

          <div>
            <Label htmlFor="pay-notes">Notes / Remarks</Label>
            <Textarea
              id="pay-notes"
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
              placeholder="e.g. December interest payment"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <Button type="button" variant="outline" onClick={() => setPayOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={payBusy}>
              {payBusy ? "Recording..." : "Save Payment & Issue Receipt"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Settlement Modal */}
      <Modal
        open={settleOpen}
        onClose={() => setSettleOpen(false)}
        title={`Settle Loan — ${data.loan.loanNumber}`}
        subtitle={`Dated Settlement Quote as of ${quoteDate}`}
      >
        <form onSubmit={handleConfirmSettlement} className="space-y-4">
          {settleError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {settleError}
            </div>
          )}

          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span>Outstanding Principal</span>
              <span className="font-semibold">{formatINR(quote.outstandingPrincipalPaise)}</span>
            </div>
            <div className="flex justify-between">
              <span>Accrued Unpaid Interest</span>
              <span className="font-semibold">{formatINR(quote.accruedUnpaidInterestPaise)}</span>
            </div>
            <div className="flex justify-between">
              <span>Agreed Fees Due</span>
              <span className="font-semibold">{formatINR(quote.agreedFeesDuePaise)}</span>
            </div>
            <div className="flex justify-between">
              <span>Credits / Advances</span>
              <span className="font-semibold text-emerald-700">
                &minus; {formatINR(quote.creditsAvailablePaise)}
              </span>
            </div>
            <div className="border-t border-emerald-200 pt-2 flex justify-between font-bold text-base text-emerald-950">
              <span>Final Settlement Amount</span>
              <span>{formatINR(quote.totalSettlementPaise)}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="settle-date">Settlement Date</Label>
              <Input
                id="settle-date"
                type="date"
                value={quoteDate}
                onChange={(e) => refreshQuote(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="settle-method">Payment Method</Label>
              <Select
                id="settle-method"
                value={settleMethod}
                onChange={(e) =>
                  setSettleMethod(e.target.value as "cash" | "upi" | "bank_transfer" | "cheque" | "other")
                }
              >
                <option value="bank_transfer">Bank Transfer</option>
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
                <option value="cheque">Cheque</option>
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="settle-ref">Transaction Reference</Label>
            <Input
              id="settle-ref"
              value={settleRef}
              onChange={(e) => setSettleRef(e.target.value)}
              placeholder="UTR / Reference number"
            />
          </div>

          <div>
            <Label htmlFor="settle-notes">Settlement Notes</Label>
            <Textarea
              id="settle-notes"
              value={settleNotes}
              onChange={(e) => setSettleNotes(e.target.value)}
              placeholder="Full and final settlement agreed with borrower"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <Button type="button" variant="outline" onClick={() => setSettleOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={settleBusy || quoteLoading}>
              {settleBusy ? "Settling Loan..." : "Confirm Full Settlement"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reversal Modal */}
      <Modal
        open={Boolean(revTarget)}
        onClose={() => setRevTarget(null)}
        title={`Reverse Payment ${revTarget?.receiptNumber || ""}`}
        subtitle="Ledger entries are immutable. This creates an offsetting reversal entry and recalculates balances."
      >
        <form onSubmit={handleConfirmReversal} className="space-y-4">
          {revError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {revError}
            </div>
          )}
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
            Reversing amount:{" "}
            <strong className="text-slate-900">
              {revTarget ? formatINR(revTarget.amountPaise) : "₹0"}
            </strong>
          </div>
          <div>
            <Label htmlFor="rev-reason">Reason for Reversal *</Label>
            <Textarea
              id="rev-reason"
              required
              minLength={5}
              value={revReason}
              onChange={(e) => setRevReason(e.target.value)}
              placeholder="e.g. Cheque bounced / Duplicate entry posted by mistake"
            />
          </div>
          <div className="flex justify-end gap-2.5">
            <Button type="button" variant="outline" onClick={() => setRevTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={revBusy}>
              {revBusy ? "Posting Reversal..." : "Post Immutable Reversal"}
            </Button>
          </div>
        </form>
      </Modal>

      <ModifyLoanModal
        open={modifyOpen}
        onClose={() => setModifyOpen(false)}
        todayKey={todayKey}
        loan={{
          id: data.loan.id,
          loanNumber: data.loan.loanNumber,
          customerName: data.loan.customerName,
          principalPaise: data.loan.principalPaise,
          documentFeePaise: data.loan.documentFeePaise ?? 0,
          depositAmountPaise: data.loan.depositAmountPaise ?? 0,
          outstandingPrincipalPaise: data.loan.outstandingPrincipalPaise,
          totalPrincipalPaidPaise: data.loan.totalPrincipalPaidPaise,
          totalInterestPaidPaise: data.loan.totalInterestPaidPaise,
          ratePercent: data.loan.ratePercent,
          ratePeriod: data.loan.ratePeriod as "per_month" | "per_year",
          collectionFrequency: data.loan.collectionFrequency as "monthly" | "yearly",
          interestMethod: data.loan.interestMethod as
            | "simple_original"
            | "simple_reducing"
            | "emi_reducing"
            | "emi_flat",
          collectionType: data.loan.collectionType as
            | "interest_only"
            | "interest_and_principal"
            | "emi",
          dayCountConvention: data.loan.dayCountConvention as
            | "30_360"
            | "actual_365"
            | "actual_actual",
          roundingMode: data.loan.roundingMode as "nearest_rupee" | "exact_paise",
          gracePeriodDays: data.loan.gracePeriodDays,
          lateFeeEnabled: data.loan.lateFeeEnabled,
          lateFeeType: data.loan.lateFeeType as "none" | "flat_paise" | "percent_per_month",
          lateFeeValue: data.loan.lateFeeValue,
          allocationOrder: data.loan.allocationOrder as
            | "fees_interest_principal"
            | "interest_first"
            | "principal_first",
          earlySettlementRule: data.loan.earlySettlementRule as
            | "pro_rata_days"
            | "full_period"
            | "no_penalty",
          tenurePeriods: data.loan.tenurePeriods,
          startDate: data.loan.startDate,
          notes: data.loan.notes,
        }}
      />
    </div>
  );
}
