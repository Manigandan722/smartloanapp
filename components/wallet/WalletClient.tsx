"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Wallet,
  Plus,
  MinusCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Search,
  Landmark,
} from "lucide-react";
import {
  walletAdjustmentSchema,
  type WalletAdjustmentInput,
} from "@/schemas/wallet";
import {
  useWalletAdjustmentMutation,
  useWalletQuery,
} from "@/hooks/useLoanManagerQueries";
import { useHasPermission } from "@/components/providers/UserProvider";
import { useDebounce } from "@/hooks/useDebounce";
import { formatINR } from "@/lib/calculations/money";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Table, Td, Th } from "@/components/ui/table";
import { FetchingIndicator } from "@/components/ui/skeleton";

export interface WalletEntryRow {
  id: string;
  entryNumber: string;
  entryType:
    | "capital_deposit"
    | "capital_withdrawal"
    | "loan_disbursement"
    | "loan_disbursement_adjustment"
    | "loan_repayment"
    | "repayment_reversal";
  direction: "credit" | "debit";
  amountPaise: number;
  signedAmountPaise: number;
  balanceAfterPaise: number;
  transactionDate: string;
  method: string;
  reference: string;
  notes: string;
  loanId: string | null;
  loanNumber: string | null;
  customerId: string | null;
  customerName: string | null;
  createdByName: string;
  createdAt: string;
}

export interface WalletPayload {
  summary: {
    balancePaise: number;
    totalCapitalDepositedPaise: number;
    totalCapitalWithdrawnPaise: number;
    totalDisbursedOutPaise: number;
    totalRepaymentsInPaise: number;
  };
  entries: WalletEntryRow[];
}

const ENTRY_TYPE_LABELS: Record<WalletEntryRow["entryType"], string> = {
  capital_deposit: "Capital Deposit",
  capital_withdrawal: "Capital Withdrawal",
  loan_disbursement: "Loan Given Out",
  loan_disbursement_adjustment: "Loan Modify Adj.",
  loan_repayment: "Repayment / Interest In",
  repayment_reversal: "Payment Reversal",
};

export function WalletClient({
  initialData,
  todayKey,
  openDepositByDefault,
}: {
  initialData: WalletPayload;
  todayKey: string;
  openDepositByDefault?: boolean;
}) {
  const router = useRouter();
  const canManageWallet = useHasPermission("wallet:manage");
  const [search, setSearch] = React.useState("");
  const debouncedSearch = useDebounce(search, 250);
  const [typeFilter, setTypeFilter] = React.useState("all");
  const [modalAction, setModalAction] = React.useState<
    "capital_deposit" | "capital_withdrawal" | null
  >(openDepositByDefault && canManageWallet ? "capital_deposit" : null);
  const [serverError, setServerError] = React.useState("");

  const { data = initialData, isFetching } = useWalletQuery(
    typeFilter,
    debouncedSearch,
    initialData,
    typeFilter === "all" && debouncedSearch === ""
  );
  const walletMutation = useWalletAdjustmentMutation();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<WalletAdjustmentInput>({
    resolver: zodResolver(walletAdjustmentSchema),
    defaultValues: {
      action: openDepositByDefault ? "capital_deposit" : "capital_deposit",
      amountRupees: 100000,
      transactionDate: todayKey,
      method: "cash",
      reference: "",
      notes: "",
    },
  });

  const openModal = React.useCallback(
    (action: "capital_deposit" | "capital_withdrawal") => {
      setServerError("");
      reset({
        action,
        amountRupees: action === "capital_deposit" ? 100000 : 10000,
        transactionDate: todayKey,
        method: "cash",
        reference: "",
        notes: "",
      });
      setModalAction(action);
    },
    [reset, todayKey]
  );

  const onSubmit = React.useCallback(
    async (values: WalletAdjustmentInput) => {
      setServerError("");
      const res = await walletMutation.mutateAsync(values);
      if (!res.ok) {
        setServerError(res.error);
        return;
      }
      setModalAction(null);
      router.refresh();
    },
    [router, walletMutation]
  );

  const filteredEntries = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.entries.filter((e) => {
      if (typeFilter !== "all" && e.entryType !== typeFilter) return false;
      if (!q) return true;
      return (
        e.entryNumber.toLowerCase().includes(q) ||
        (e.loanNumber || "").toLowerCase().includes(q) ||
        (e.customerName || "").toLowerCase().includes(q) ||
        e.reference.toLowerCase().includes(q) ||
        e.notes.toLowerCase().includes(q)
      );
    });
  }, [data.entries, search, typeFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Wallet &amp; Cash Drawer
          </h1>
          <p className="text-sm text-slate-500">
            Track available cash in drawer. Loans can only be issued up to available wallet balance, and all customer repayments &amp; interest automatically add back here.
          </p>
        </div>
        {canManageWallet && (
          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="outline" onClick={() => openModal("capital_withdrawal")}>
              <MinusCircle className="h-4 w-4 text-slate-600" />
              Withdraw Cash
            </Button>
            <Button onClick={() => openModal("capital_deposit")}>
              <Plus className="h-4 w-4" />
              Add / Deposit Cash
            </Button>
          </div>
        )}
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardContent className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-emerald-900">
                Available Wallet Cash
              </p>
              <p className="text-xl font-bold text-emerald-950 mt-0.5 tabular-nums">
                {formatINR(data.summary.balancePaise)}
              </p>
              <p className="text-[11px] text-emerald-700">Max loan you can give now</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <p className="text-xs text-slate-500">Total Capital Deposited</p>
            <p className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
              {formatINR(data.summary.totalCapitalDepositedPaise)}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Withdrawn: {formatINR(data.summary.totalCapitalWithdrawnPaise)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <p className="text-xs text-slate-500">Net Loan Cash Disbursed</p>
            <p className="text-xl font-bold text-red-700 mt-1 tabular-nums">
              {formatINR(data.summary.totalDisbursedOutPaise)}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Paid out to customers (after fees &amp; deposits)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <p className="text-xs text-slate-500">Repayments &amp; Interest Added</p>
            <p className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">
              {formatINR(data.summary.totalRepaymentsInPaise)}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Principal + interest returned to wallet
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Wallet Ledger */}
      <Card>
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <div className="relative w-full sm:max-w-xs">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search entry #, loan #, customer..."
                className="pl-9"
              />
            </div>
            <div className="w-48">
              <Select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
              >
                <option value="all">All Wallet Entries</option>
                <option value="capital_deposit">Capital Deposits</option>
                <option value="capital_withdrawal">Capital Withdrawals</option>
                <option value="loan_disbursement">Loan Disbursements</option>
                <option value="loan_repayment">Repayments &amp; Interest In</option>
                <option value="repayment_reversal">Payment Reversals</option>
              </Select>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <FetchingIndicator isFetching={isFetching} label="Refreshing wallet..." />
            <Link href="/loans?new=1">
              <Button variant="outline" size="sm">
                <Landmark className="h-3.5 w-3.5" />
                Issue Loan
              </Button>
            </Link>
          </div>
        </div>

        <Table>
          <thead>
            <tr>
              <Th>Entry #</Th>
              <Th>Date</Th>
              <Th>Type</Th>
              <Th>Customer / Loan</Th>
              <Th>Mode &amp; Notes</Th>
              <Th>Amount</Th>
              <Th>Wallet Balance After</Th>
            </tr>
          </thead>
          <tbody>
            {filteredEntries.length === 0 ? (
              <tr>
                <Td colSpan={7} className="py-10 text-center text-slate-500">
                  No wallet entries yet. Click <strong>Add / Deposit Cash</strong> to fund your cash drawer before issuing loans.
                </Td>
              </tr>
            ) : (
              filteredEntries.map((row) => {
                const isCredit = row.signedAmountPaise >= 0;
                return (
                  <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                    <Td className="font-mono text-xs font-semibold text-slate-900">
                      {row.entryNumber}
                    </Td>
                    <Td className="text-xs whitespace-nowrap">{row.transactionDate}</Td>
                    <Td>
                      <Badge
                        variant={
                          row.entryType === "capital_deposit"
                            ? "success"
                            : row.entryType === "loan_repayment"
                              ? "info"
                              : row.entryType === "loan_disbursement"
                                ? "warning"
                                : "neutral"
                        }
                      >
                        {isCredit ? (
                          <ArrowDownLeft className="h-3 w-3" />
                        ) : (
                          <ArrowUpRight className="h-3 w-3" />
                        )}
                        {ENTRY_TYPE_LABELS[row.entryType]}
                      </Badge>
                    </Td>
                    <Td className="text-xs">
                      {row.loanId && row.loanNumber ? (
                        <div>
                          <Link
                            href={`/loans/${row.loanId}`}
                            className="font-mono font-semibold text-emerald-700 hover:underline"
                          >
                            {row.loanNumber}
                          </Link>
                          {row.customerName && (
                            <span className="block text-slate-500">
                              {row.customerName}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-500">Owner / Business</span>
                      )}
                    </Td>
                    <Td className="text-xs text-slate-600 max-w-xs">
                      <span className="uppercase font-medium text-slate-700">
                        {row.method.replace("_", " ")}
                      </span>
                      {row.reference && (
                        <span className="ml-1.5 font-mono text-[11px] text-slate-400">
                          ({row.reference})
                        </span>
                      )}
                      {row.notes && (
                        <span className="block text-[11px] text-slate-500 truncate">
                          {row.notes}
                        </span>
                      )}
                    </Td>
                    <Td
                      className={`font-bold tabular-nums ${
                        isCredit ? "text-emerald-700" : "text-red-700"
                      }`}
                    >
                      {isCredit ? "+" : "−"}
                      {formatINR(row.amountPaise)}
                    </Td>
                    <Td className="font-semibold tabular-nums text-slate-900">
                      {formatINR(row.balanceAfterPaise)}
                    </Td>
                  </tr>
                );
              })
            )}
          </tbody>
        </Table>
      </Card>

      {/* Deposit / Withdraw Modal */}
      <Modal
        open={Boolean(modalAction)}
        onClose={() => setModalAction(null)}
        title={
          modalAction === "capital_deposit"
            ? "Add / Deposit Cash to Wallet"
            : "Withdraw Cash from Wallet"
        }
        subtitle={
          modalAction === "capital_deposit"
            ? "Add available cash into your drawer/wallet so you can issue loans up to this balance."
            : `Available balance to withdraw: ${formatINR(data.summary.balancePaise)}`
        }
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {serverError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {serverError}
            </div>
          )}

          <input type="hidden" {...register("action")} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="wal-amount">Amount (₹) *</Label>
              <Input
                id="wal-amount"
                type="number"
                step="1"
                min={1}
                {...register("amountRupees")}
              />
              {errors.amountRupees && (
                <p className="mt-1 text-xs text-red-600">
                  {errors.amountRupees.message}
                </p>
              )}
            </div>
            <div>
              <Label htmlFor="wal-date">Date *</Label>
              <Input
                id="wal-date"
                type="date"
                {...register("transactionDate")}
              />
              {errors.transactionDate && (
                <p className="mt-1 text-xs text-red-600">
                  {errors.transactionDate.message}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="wal-method">Mode</Label>
              <Select id="wal-method" {...register("method")}>
                <option value="cash">Cash in Drawer</option>
                <option value="bank_transfer">Bank Account / Transfer</option>
                <option value="upi">UPI</option>
                <option value="cheque">Cheque</option>
                <option value="other">Other</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="wal-ref">Reference (Optional)</Label>
              <Input
                id="wal-ref"
                placeholder="e.g. Opening Capital / Cash Deposit"
                {...register("reference")}
              />
            </div>
          </div>

          <div>
            <Label htmlFor="wal-notes">Notes</Label>
            <Textarea
              id="wal-notes"
              placeholder="Optional description..."
              {...register("notes")}
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalAction(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting
                ? "Saving..."
                : modalAction === "capital_deposit"
                  ? "Add Cash to Wallet"
                  : "Withdraw Cash"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
