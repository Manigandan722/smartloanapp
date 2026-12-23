"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  Plus,
  Download,
  RotateCcw,
  Calculator,
} from "lucide-react";
import {
  usePaymentsQuery,
  useRecordPaymentMutation,
  useReversePaymentMutation,
  useSettlementQuoteQuery,
} from "@/hooks/useLoanManagerQueries";
import { useHasPermission } from "@/components/providers/UserProvider";
import { useDebounce } from "@/hooks/useDebounce";
import { formatINR } from "@/lib/calculations/money";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Table, Td, Th } from "@/components/ui/table";
import { FetchingIndicator } from "@/components/ui/skeleton";

export interface PaymentRow {
  id: string;
  receiptNumber: string;
  loanId: string;
  loanNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  entryKind: string;
  paymentType: string;
  amountPaise: number;
  principalAllocatedPaise: number;
  interestAllocatedPaise: number;
  feeAllocatedPaise: number;
  paymentDate: string;
  method: string;
  reference: string;
  notes: string;
  isReversed: boolean;
  createdByName: string;
}

export interface ActiveLoanOption {
  id: string;
  loanNumber: string;
  customerName: string;
  outstandingPrincipalPaise: number;
  scheduledPeriodInterestPaise: number;
  collectionType?: string;
  emiAmountPaise?: number;
}

export function PaymentsClient({
  initialPayments,
  activeLoans,
  business,
  todayKey,
  openNewByDefault,
}: {
  initialPayments: PaymentRow[];
  activeLoans: ActiveLoanOption[];
  business: { businessName: string; businessAddress: string; businessPhone: string };
  todayKey: string;
  openNewByDefault?: boolean;
}) {
  const router = useRouter();
  const canRecordPayment = useHasPermission("payments:record");
  const canReversePayment = useHasPermission("payments:reverse");
  const [search, setSearch] = React.useState("");
  const debouncedSearch = useDebounce(search, 250);
  const [modalOpen, setModalOpen] = React.useState(
    Boolean(openNewByDefault && canRecordPayment)
  );

  const { data: payments = initialPayments, isFetching } = usePaymentsQuery(
    debouncedSearch,
    initialPayments,
    debouncedSearch === ""
  );
  const recordPaymentMutation = useRecordPaymentMutation();
  const reversePaymentMutation = useReversePaymentMutation();

  const [loanId, setLoanId] = React.useState(activeLoans[0]?.id || "");
  const [paymentType, setPaymentType] = React.useState<
    "interest" | "principal" | "partial" | "emi" | "settlement" | "fee" | "credit"
  >(activeLoans[0]?.collectionType === "emi" ? "emi" : "interest");
  const [amountRupees, setAmountRupees] = React.useState("");
  const [paymentDate, setPaymentDate] = React.useState(todayKey);
  const [method, setMethod] = React.useState<"cash" | "upi" | "bank_transfer" | "cheque" | "other">("cash");
  const [reference, setReference] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [quoteInfo, setQuoteInfo] = React.useState<string>("");

  const [revTarget, setRevTarget] = React.useState<PaymentRow | null>(null);
  const [revReason, setRevReason] = React.useState("");
  const [revBusy, setRevBusy] = React.useState(false);
  const [revError, setRevError] = React.useState("");

  const selectedLoan = React.useMemo(
    () => activeLoans.find((l) => l.id === loanId),
    [activeLoans, loanId]
  );

  const { data: settlementQuote } = useSettlementQuoteQuery(
    modalOpen && paymentType === "settlement" ? loanId : "",
    paymentDate,
    undefined,
    false
  );

  React.useEffect(() => {
    if (!modalOpen || !loanId) return;
    if (paymentType === "settlement") {
      if (settlementQuote) {
        setAmountRupees(String(settlementQuote.totalSettlementPaise / 100));
        setQuoteInfo(
          `Settlement Quote: Principal ${formatINR(settlementQuote.outstandingPrincipalPaise)} + Interest ${formatINR(settlementQuote.accruedUnpaidInterestPaise)} + Fees ${formatINR(settlementQuote.agreedFeesDuePaise)} - Credits ${formatINR(settlementQuote.creditsAvailablePaise)}`
        );
      }
    } else {
      setQuoteInfo("");
      if (paymentType === "emi" && selectedLoan?.emiAmountPaise && !amountRupees) {
        setAmountRupees(String(selectedLoan.emiAmountPaise / 100));
      } else if (paymentType === "interest" && selectedLoan && !amountRupees) {
        setAmountRupees(String(selectedLoan.scheduledPeriodInterestPaise / 100));
      }
    }
  }, [modalOpen, loanId, paymentType, selectedLoan, amountRupees, settlementQuote]);

  const handleSubmit = React.useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setError("");
      setBusy(true);
      const res = await recordPaymentMutation.mutateAsync({
        loanId,
        paymentType,
        amountRupees: Number(amountRupees),
        paymentDate,
        method,
        reference,
        notes,
      });
      setBusy(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setModalOpen(false);
      setAmountRupees("");
      setReference("");
      setNotes("");
      router.refresh();
    },
    [
      amountRupees,
      loanId,
      method,
      notes,
      paymentDate,
      paymentType,
      recordPaymentMutation,
      reference,
      router,
    ]
  );

  const handleReverse = React.useCallback(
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

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return payments;
    return payments.filter(
      (p) =>
        p.customerName.toLowerCase().includes(q) ||
        p.loanNumber.toLowerCase().includes(q) ||
        p.receiptNumber.toLowerCase().includes(q)
    );
  }, [payments, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Payments</h1>
          <p className="text-sm text-slate-500">
            Immutable collection ledger with automatic allocation, PDF receipts, and reversal entries
          </p>
        </div>
        {canRecordPayment && (
          <Button
            onClick={() => {
              setError("");
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Record Payment
          </Button>
        )}
      </div>

      <Card>
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by customer, loan #, or receipt #..."
              className="pl-9"
            />
          </div>
          <div className="flex items-center gap-2.5">
            <FetchingIndicator isFetching={isFetching} label="Fetching payments..." />
            <p className="text-xs text-slate-500">
              Showing {filtered.length} ledger entr{filtered.length === 1 ? "y" : "ies"}
            </p>
          </div>
        </div>

        <Table>
          <thead>
            <tr>
              <Th>Receipt #</Th>
              <Th>Customer</Th>
              <Th>Loan #</Th>
              <Th>Payment Type</Th>
              <Th>Amount</Th>
              <Th>Date</Th>
              <Th>Mode</Th>
              <Th className="text-right">Actions</Th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <Td colSpan={8} className="py-10 text-center text-slate-500">
                  No payments found. Click &ldquo;Record Payment&rdquo; to post a collection.
                </Td>
              </tr>
            ) : (
              filtered.map((p) => (
                <tr key={p.id} className={p.isReversed ? "bg-slate-50/70 opacity-75" : "hover:bg-slate-50/70"}>
                  <Td className="font-mono text-xs font-semibold text-slate-800">
                    {p.receiptNumber}
                    {p.isReversed && (
                      <span className="block text-[10px] text-red-600 font-sans">REVERSED</span>
                    )}
                  </Td>
                  <Td>
                    <Link
                      href={`/customers/${p.customerId}`}
                      className="font-semibold text-slate-900 hover:text-emerald-700"
                    >
                      {p.customerName}
                    </Link>
                  </Td>
                  <Td>
                    <Link
                      href={`/loans/${p.loanId}`}
                      className="font-mono text-xs text-emerald-700 hover:underline"
                    >
                      {p.loanNumber}
                    </Link>
                  </Td>
                  <Td>
                    <Badge
                      variant={
                        p.entryKind === "reversal"
                          ? "danger"
                          : p.paymentType === "principal" || p.paymentType === "settlement"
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
                  <Td className="text-xs whitespace-nowrap">{p.paymentDate}</Td>
                  <Td className="text-xs uppercase font-medium">
                    {p.method.replace("_", " ")}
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
                            businessName: business.businessName,
                            businessAddress: business.businessAddress,
                            businessPhone: business.businessPhone,
                            receiptNumber: p.receiptNumber,
                            paymentDate: p.paymentDate,
                            customerName: p.customerName,
                            customerPhone: p.customerPhone,
                            loanNumber: p.loanNumber,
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
                        title="Download Receipt PDF"
                      >
                        <Download className="h-3.5 w-3.5" />
                        PDF
                      </Button>
                      {p.entryKind !== "reversal" && !p.isReversed && canReversePayment && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            setRevError("");
                            setRevTarget(p);
                          }}
                          title="Reverse entry"
                        >
                          <RotateCcw className="h-4 w-4 text-red-600" />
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
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record Payment"
        subtitle="Creates an immutable ledger record, generates a unique receipt number, and updates balances."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {error}
            </div>
          )}

          <div>
            <Label htmlFor="rec-loan">Select Active / Overdue Loan *</Label>
            <Select
              id="rec-loan"
              value={loanId}
              onChange={(e) => {
                setLoanId(e.target.value);
                setAmountRupees("");
              }}
              required
            >
              <option value="">Choose a loan</option>
              {activeLoans.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.loanNumber} — {l.customerName} (Out: {formatINR(l.outstandingPrincipalPaise)})
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="rec-type">Payment Type *</Label>
              <Select
                id="rec-type"
                value={paymentType}
                onChange={(e) => {
                  setPaymentType(
                    e.target.value as
                      | "interest"
                      | "principal"
                      | "partial"
                      | "emi"
                      | "settlement"
                      | "fee"
                      | "credit"
                  );
                  setAmountRupees("");
                }}
              >
                <option value="interest">Interest Payment</option>
                <option value="emi">EMI Installment (Interest + Principal)</option>
                <option value="principal">Principal Repayment</option>
                <option value="partial">Partial Payment (Auto-Allocate)</option>
                <option value="settlement">Full Loan Settlement</option>
                <option value="credit">Advance / Credit Note</option>
                <option value="fee">Agreed Fee Payment</option>
              </Select>
            </div>

            <div>
              <Label htmlFor="rec-amount">Amount (₹) *</Label>
              <Input
                id="rec-amount"
                type="number"
                step="0.01"
                required
                value={amountRupees}
                onChange={(e) => setAmountRupees(e.target.value)}
                placeholder="e.g. 2000"
              />
            </div>
          </div>

          {quoteInfo && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 flex items-start gap-2">
              <Calculator className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" />
              <span>{quoteInfo}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="rec-date">Payment Date *</Label>
              <Input
                id="rec-date"
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
              />
            </div>

            <div>
              <Label htmlFor="rec-method">Payment Method *</Label>
              <Select
                id="rec-method"
                value={method}
                onChange={(e) =>
                  setMethod(e.target.value as "cash" | "upi" | "bank_transfer" | "cheque" | "other")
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
            <Label htmlFor="rec-ref">Reference / UTR / Cheque No.</Label>
            <Input
              id="rec-ref"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="Optional reference"
            />
          </div>

          <div>
            <Label htmlFor="rec-notes">Notes</Label>
            <Textarea
              id="rec-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional remarks..."
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || activeLoans.length === 0}>
              {busy ? "Posting..." : "Save Payment"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reversal Modal */}
      <Modal
        open={Boolean(revTarget)}
        onClose={() => setRevTarget(null)}
        title={`Reverse Entry ${revTarget?.receiptNumber || ""}`}
        subtitle="Original ledger entries are never deleted. An offsetting reversal record will be posted."
      >
        <form onSubmit={handleReverse} className="space-y-4">
          {revError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {revError}
            </div>
          )}
          <div>
            <Label htmlFor="rev-reason">Reversal Reason *</Label>
            <Textarea
              id="rev-reason"
              required
              minLength={5}
              value={revReason}
              onChange={(e) => setRevReason(e.target.value)}
              placeholder="Describe why this receipt is being reversed..."
            />
          </div>
          <div className="flex justify-end gap-2.5">
            <Button type="button" variant="outline" onClick={() => setRevTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={revBusy}>
              {revBusy ? "Reversing..." : "Post Reversal Entry"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
