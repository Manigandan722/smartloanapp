"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Search, Eye, Calculator, ShieldCheck, Pencil, Wallet } from "lucide-react";
import { ModifyLoanModal, type EditableLoanData } from "@/components/loans/ModifyLoanModal";
import { createLoanSchema, type CreateLoanInput } from "@/schemas/loan";
import {
  useCreateLoanMutation,
  useLoansQuery,
  useWalletQuery,
} from "@/hooks/useLoanManagerQueries";
import { useHasPermission } from "@/components/providers/UserProvider";
import { useDebounce } from "@/hooks/useDebounce";
import { computeLoanDisbursement, formatINR, rupeesToPaise } from "@/lib/calculations/money";
import {
  calculateEmiSummary,
  calculatePeriodInterestPaise,
} from "@/lib/calculations/interest";
import { addMonthsUTC, formatUTCDateKey, parseBusinessDateUTC } from "@/lib/timezone";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Table, Td, Th } from "@/components/ui/table";
import { FetchingIndicator } from "@/components/ui/skeleton";

export interface LoanRow {
  id: string;
  loanNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerCode: string;
  principalPaise: number;
  documentFeePaise?: number;
  depositAmountPaise?: number;
  netDisbursedPaise?: number;
  outstandingPrincipalPaise: number;
  totalPrincipalPaidPaise: number;
  totalInterestPaidPaise: number;
  totalCreditsPaise?: number;
  scheduledPeriodInterestPaise: number;
  emiAmountPaise?: number;
  tenurePeriods?: number;
  ratePercent: number;
  ratePeriod: "per_month" | "per_year";
  collectionFrequency: "monthly" | "yearly";
  interestMethod: "simple_original" | "simple_reducing" | "emi_reducing" | "emi_flat";
  collectionType: "interest_only" | "interest_and_principal" | "emi";
  dayCountConvention: "30_360" | "actual_365" | "actual_actual";
  roundingMode: "nearest_rupee" | "exact_paise";
  gracePeriodDays: number;
  lateFeeEnabled: boolean;
  lateFeeType: "none" | "flat_paise" | "percent_per_month";
  lateFeeValue: number;
  allocationOrder: "fees_interest_principal" | "interest_first" | "principal_first";
  earlySettlementRule: "pro_rata_days" | "full_period" | "no_penalty";
  notes: string;
  startDate: string;
  nextDueDate: string;
  status: "active" | "overdue" | "closed" | "settled";
}

export interface CustomerOption {
  id: string;
  name: string;
  phone: string;
  customerCode: string;
}

export interface DefaultLoanSettings {
  defaultRatePeriod: "per_month" | "per_year";
  defaultCollectionFrequency: "monthly" | "yearly";
  defaultInterestMethod: "simple_original" | "simple_reducing" | "emi_reducing" | "emi_flat";
  defaultDayCountConvention: "30_360" | "actual_365" | "actual_actual";
  defaultRoundingMode: "nearest_rupee" | "exact_paise";
  defaultGracePeriodDays: number;
  defaultAllocationOrder: "fees_interest_principal" | "interest_first" | "principal_first";
  defaultEarlySettlementRule: "pro_rata_days" | "full_period" | "no_penalty";
}

export function LoansClient({
  initialLoans,
  customers,
  defaults,
  todayKey,
  initialWalletBalancePaise = 0,
  openNewByDefault,
  preselectedCustomerId,
}: {
  initialLoans: LoanRow[];
  customers: CustomerOption[];
  defaults: DefaultLoanSettings;
  todayKey: string;
  initialWalletBalancePaise?: number;
  openNewByDefault?: boolean;
  preselectedCustomerId?: string;
}) {
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const debouncedSearch = useDebounce(search, 250);
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [modalOpen, setModalOpen] = React.useState(Boolean(openNewByDefault));
  const [editingLoan, setEditingLoan] = React.useState<EditableLoanData | null>(null);
  const [serverError, setServerError] = React.useState("");

  const canCreateLoan = useHasPermission("loans:create");
  const canModifyLoan = useHasPermission("loans:modify");
  const canViewWallet = useHasPermission("wallet:view");
  const { data: loans = initialLoans, isFetching } = useLoansQuery(
    statusFilter,
    debouncedSearch,
    initialLoans,
    statusFilter === "all" && debouncedSearch === ""
  );
  const { data: walletData } = useWalletQuery(
    "all",
    "",
    undefined,
    false,
    canViewWallet
  );
  const availableWalletPaise =
    walletData?.summary.balancePaise ?? initialWalletBalancePaise;
  const createLoanMutation = useCreateLoanMutation();

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateLoanInput>({
    resolver: zodResolver(createLoanSchema),
    defaultValues: {
      customerId: preselectedCustomerId || "",
      principalRupees: 100000,
      documentFeeRupees: 0,
      depositAmountRupees: 0,
      ratePercent: 2,
      ratePeriod: defaults.defaultRatePeriod,
      collectionFrequency:
        defaults.defaultInterestMethod === "emi_reducing" ||
        defaults.defaultInterestMethod === "emi_flat"
          ? "monthly"
          : defaults.defaultCollectionFrequency,
      interestMethod: defaults.defaultInterestMethod,
      collectionType:
        defaults.defaultInterestMethod === "emi_reducing" ||
        defaults.defaultInterestMethod === "emi_flat"
          ? "emi"
          : "interest_only",
      dayCountConvention: defaults.defaultDayCountConvention,
      roundingMode: defaults.defaultRoundingMode,
      gracePeriodDays: defaults.defaultGracePeriodDays,
      lateFeeEnabled: false,
      lateFeeType: "none",
      lateFeeValue: 0,
      allocationOrder: defaults.defaultAllocationOrder,
      earlySettlementRule: defaults.defaultEarlySettlementRule,
      startDate: todayKey,
      tenurePeriods: 12,
      alreadyPaidPrincipalRupees: 0,
      alreadyPaidInterestRupees: 0,
      alreadyPaidMethod: "cash",
      alreadyPaidDate: todayKey,
      notes: "",
      conventionConfirmed: false,
    },
  });

  const watched = watch();
  const isEmiMode =
    watched.collectionType === "emi" ||
    watched.interestMethod === "emi_reducing" ||
    watched.interestMethod === "emi_flat";

  const livePreview = React.useMemo(() => {
    try {
      const pPaise = rupeesToPaise(Number(watched.principalRupees) || 0);
      const rate = Number(watched.ratePercent) || 0;
      const start = parseBusinessDateUTC(watched.startDate || todayKey);
      const monthsStep = watched.collectionFrequency === "monthly" ? 1 : 12;
      const firstDue = addMonthsUTC(start, monthsStep);

      if (
        watched.collectionType === "emi" ||
        watched.interestMethod === "emi_reducing" ||
        watched.interestMethod === "emi_flat"
      ) {
        const tenure = Math.max(1, Number(watched.tenurePeriods) || 12);
        const emiMethod =
          watched.interestMethod === "emi_flat" ? "emi_flat" : "emi_reducing";
        const emi = calculateEmiSummary({
          loan: {
            principalPaise: pPaise,
            ratePercent: rate,
            ratePeriod: watched.ratePeriod,
            collectionFrequency: "monthly",
            interestMethod: emiMethod,
            dayCountConvention: watched.dayCountConvention,
            roundingMode: watched.roundingMode,
            gracePeriodDays: Number(watched.gracePeriodDays) || 0,
            allocationOrder: watched.allocationOrder,
            earlySettlementRule: watched.earlySettlementRule,
            startDate: watched.startDate || todayKey,
            tenurePeriods: tenure,
          },
          entries: [],
          asOfDate: todayKey,
        });
        return {
          isEmi: true,
          periodInterestPaise: emi.schedule[0]?.scheduledInterestPaise ?? 0,
          monthlyEmiPaise: emi.monthlyEmiPaise,
          totalInterestPaise: emi.totalInterestPaise,
          totalPayablePaise: emi.totalPayablePaise,
          schedule: emi.schedule,
          firstDueDate: formatUTCDateKey(firstDue),
        };
      }

      const periodInterestPaise = calculatePeriodInterestPaise({
        principalPaise: pPaise,
        ratePercent: rate,
        ratePeriod: watched.ratePeriod,
        collectionFrequency: watched.collectionFrequency,
        dayCountConvention: watched.dayCountConvention,
        roundingMode: watched.roundingMode,
        periodStart: start,
        periodEnd: firstDue,
      });
      return {
        isEmi: false,
        periodInterestPaise,
        monthlyEmiPaise: 0,
        totalInterestPaise: 0,
        totalPayablePaise: 0,
        schedule: [],
        firstDueDate: formatUTCDateKey(firstDue),
      };
    } catch {
      return {
        isEmi: false,
        periodInterestPaise: 0,
        monthlyEmiPaise: 0,
        totalInterestPaise: 0,
        totalPayablePaise: 0,
        schedule: [],
        firstDueDate: "—",
      };
    }
  }, [
    watched.principalRupees,
    watched.ratePercent,
    watched.ratePeriod,
    watched.collectionFrequency,
    watched.collectionType,
    watched.interestMethod,
    watched.tenurePeriods,
    watched.gracePeriodDays,
    watched.allocationOrder,
    watched.earlySettlementRule,
    watched.dayCountConvention,
    watched.roundingMode,
    watched.startDate,
    todayKey,
  ]);

  const liveDisbursement = React.useMemo(
    () =>
      computeLoanDisbursement({
        principalPaise: rupeesToPaise(Number(watched.principalRupees) || 0),
        documentFeePaise: rupeesToPaise(Number(watched.documentFeeRupees) || 0),
        depositAmountPaise: rupeesToPaise(Number(watched.depositAmountRupees) || 0),
      }),
    [watched.principalRupees, watched.documentFeeRupees, watched.depositAmountRupees]
  );

  const openModal = React.useCallback(() => {
    setServerError("");
    reset({
      customerId: preselectedCustomerId || "",
      principalRupees: 100000,
      documentFeeRupees: 0,
      depositAmountRupees: 0,
      ratePercent: 2,
      ratePeriod: defaults.defaultRatePeriod,
      collectionFrequency:
        defaults.defaultInterestMethod === "emi_reducing" ||
        defaults.defaultInterestMethod === "emi_flat"
          ? "monthly"
          : defaults.defaultCollectionFrequency,
      interestMethod: defaults.defaultInterestMethod,
      collectionType:
        defaults.defaultInterestMethod === "emi_reducing" ||
        defaults.defaultInterestMethod === "emi_flat"
          ? "emi"
          : "interest_only",
      dayCountConvention: defaults.defaultDayCountConvention,
      roundingMode: defaults.defaultRoundingMode,
      gracePeriodDays: defaults.defaultGracePeriodDays,
      lateFeeEnabled: false,
      lateFeeType: "none",
      lateFeeValue: 0,
      allocationOrder: defaults.defaultAllocationOrder,
      earlySettlementRule: defaults.defaultEarlySettlementRule,
      startDate: todayKey,
      tenurePeriods: 12,
      alreadyPaidPrincipalRupees: 0,
      alreadyPaidInterestRupees: 0,
      alreadyPaidMethod: "cash",
      alreadyPaidDate: todayKey,
      notes: "",
      conventionConfirmed: false,
    });
    setModalOpen(true);
  }, [defaults, preselectedCustomerId, reset, todayKey]);

  const openModify = React.useCallback((l: LoanRow) => {
    setEditingLoan({
      id: l.id,
      loanNumber: l.loanNumber,
      customerName: l.customerName,
      principalPaise: l.principalPaise,
      documentFeePaise: l.documentFeePaise ?? 0,
      depositAmountPaise: l.depositAmountPaise ?? 0,
      outstandingPrincipalPaise: l.outstandingPrincipalPaise,
      totalPrincipalPaidPaise: l.totalPrincipalPaidPaise,
      totalInterestPaidPaise: l.totalInterestPaidPaise,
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
      tenurePeriods: l.tenurePeriods,
      startDate: l.startDate,
      notes: l.notes,
    });
  }, []);

  const onSubmit = React.useCallback(
    async (values: CreateLoanInput) => {
      setServerError("");
      const res = await createLoanMutation.mutateAsync(values);
      if (!res.ok) {
        setServerError(res.error);
        return;
      }
      setModalOpen(false);
      router.push(`/loans/${res.id}`);
      router.refresh();
    },
    [createLoanMutation, router]
  );

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return loans.filter((l) => {
      if (statusFilter !== "all" && l.status !== statusFilter) return false;
      if (!q) return true;
      return (
        l.loanNumber.toLowerCase().includes(q) ||
        l.customerName.toLowerCase().includes(q) ||
        l.customerPhone.toLowerCase().includes(q)
      );
    });
  }, [loans, search, statusFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Loans</h1>
          <p className="text-sm text-slate-500">
            Issue loans with explicit interest rate periods, collection schedules, and calculation rules
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {canViewWallet && (
            <Link href="/wallet?deposit=1">
              <Button variant="outline">
                <Wallet className="h-4 w-4 text-emerald-700" />
                Wallet: {formatINR(availableWalletPaise)}
              </Button>
            </Link>
          )}
          {canCreateLoan && (
            <Button onClick={openModal}>
              <Plus className="h-4 w-4" />
              Add Loan
            </Button>
          )}
        </div>
      </div>

      <Card>
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <div className="relative w-full sm:max-w-xs">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search loan # or customer..."
                className="pl-9"
              />
            </div>
            <div className="w-40">
              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="overdue">Overdue</option>
                <option value="settled">Settled</option>
                <option value="closed">Closed</option>
              </Select>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <FetchingIndicator isFetching={isFetching} label="Fetching loans..." />
            <p className="text-xs text-slate-500">
              {filtered.length} loan{filtered.length === 1 ? "" : "s"}
            </p>
          </div>
        </div>

        <Table>
          <thead>
            <tr>
              <Th>Loan #</Th>
              <Th>Customer</Th>
              <Th>Issued Principal</Th>
              <Th>Outstanding</Th>
              <Th>Interest Terms</Th>
              <Th>Scheduled Interest</Th>
              <Th>Next Due</Th>
              <Th>Status</Th>
              <Th className="text-right">Action</Th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <Td colSpan={9} className="py-10 text-center text-slate-500">
                  No loans match the selected filters.
                </Td>
              </tr>
            ) : (
              filtered.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/70 transition-colors">
                  <Td className="font-mono text-xs font-semibold text-slate-900">
                    {l.loanNumber}
                  </Td>
                  <Td>
                    <Link
                      href={`/customers/${l.customerId}`}
                      className="font-semibold text-slate-900 hover:text-emerald-700"
                    >
                      {l.customerName}
                    </Link>
                    <p className="text-xs text-slate-400">{l.customerPhone}</p>
                  </Td>
                  <Td className="tabular-nums">
                    <span>{formatINR(l.principalPaise)}</span>
                    {((l.documentFeePaise ?? 0) > 0 || (l.depositAmountPaise ?? 0) > 0) && (
                      <span className="block text-[10px] text-emerald-700 font-medium">
                        Given:{" "}
                        {formatINR(
                          l.netDisbursedPaise ??
                            l.principalPaise -
                              (l.documentFeePaise ?? 0) -
                              (l.depositAmountPaise ?? 0)
                        )}
                      </span>
                    )}
                  </Td>
                  <Td className="font-semibold tabular-nums text-slate-900">
                    {formatINR(l.outstandingPrincipalPaise)}
                  </Td>
                  <Td className="text-xs">
                    <span className="font-semibold text-slate-800">
                      {l.ratePercent}% {l.ratePeriod === "per_month" ? "per month" : "per year"}
                    </span>
                    <span className="block text-slate-500">
                      {l.collectionType === "emi"
                        ? `${l.interestMethod === "emi_flat" ? "EMI Flat" : "EMI Reducing"} (${
                            l.tenurePeriods || 12
                          } mo)`
                        : `${l.collectionFrequency} · ${
                            l.interestMethod === "simple_reducing" ? "Reducing" : "Original"
                          }`}
                    </span>
                  </Td>
                  <Td className="tabular-nums text-emerald-700 font-medium">
                    {l.collectionType === "emi" && l.emiAmountPaise ? (
                      <>
                        {formatINR(l.emiAmountPaise)}
                        <span className="block text-[10px] text-slate-400">EMI / month</span>
                      </>
                    ) : (
                      <>
                        {formatINR(l.scheduledPeriodInterestPaise)}
                        <span className="block text-[10px] text-slate-400">
                          per {l.collectionFrequency === "monthly" ? "month" : "year"}
                        </span>
                      </>
                    )}
                  </Td>
                  <Td className="text-xs whitespace-nowrap">{l.nextDueDate}</Td>
                  <Td>
                    <div className="flex flex-col items-start gap-1">
                      <Badge
                        variant={
                          l.status === "overdue"
                            ? "danger"
                            : l.status === "active"
                              ? "success"
                              : "info"
                        }
                      >
                        {l.status.toUpperCase()}
                      </Badge>
                      {(l.totalCreditsPaise ?? 0) > 0 && (
                        <Badge variant="warning">
                          Extra Credit: {formatINR(l.totalCreditsPaise ?? 0)}
                        </Badge>
                      )}
                    </div>
                  </Td>
                  <Td className="text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {canModifyLoan && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openModify(l)}
                          title="Modify loan or deduct already paid amount"
                        >
                          <Pencil className="h-3.5 w-3.5 text-slate-600" />
                          Modify
                        </Button>
                      )}
                      <Link href={`/loans/${l.id}`}>
                        <Button variant="outline" size="sm">
                          <Eye className="h-3.5 w-3.5" />
                          Details
                        </Button>
                      </Link>
                    </div>
                  </Td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
      </Card>

      {/* Add Loan Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add New Loan"
        subtitle="Define principal, rate period, collection frequency, and agreed calculation conventions."
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          {/* Live Wallet / Cash Drawer Check */}
          <div
            className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
              liveDisbursement.netDisbursedPaise > availableWalletPaise
                ? "border-red-300 bg-red-50 text-red-900"
                : "border-emerald-200 bg-emerald-50/70 text-emerald-950"
            }`}
          >
            <div className="flex items-start gap-2">
              <Wallet className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">
                  Available Wallet / Drawer Cash: {formatINR(availableWalletPaise)}
                </p>
                {liveDisbursement.netDisbursedPaise > availableWalletPaise ? (
                  <p className="text-red-700 mt-0.5">
                    Insufficient wallet balance! You need{" "}
                    <strong>{formatINR(liveDisbursement.netDisbursedPaise)}</strong> to give this loan, so you cannot exceed{" "}
                    <strong>{formatINR(availableWalletPaise)}</strong>.
                  </p>
                ) : (
                  <p className="text-emerald-800 mt-0.5">
                    Remaining in wallet after disbursement:{" "}
                    <strong>
                      {formatINR(availableWalletPaise - liveDisbursement.netDisbursedPaise)}
                    </strong>
                  </p>
                )}
              </div>
            </div>
            <Link href="/wallet?deposit=1" className="shrink-0">
              <Button type="button" variant="outline" size="sm">
                + Add Cash to Wallet
              </Button>
            </Link>
          </div>

          {serverError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {serverError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="loan-customer">Customer *</Label>
              <Select id="loan-customer" {...register("customerId")}>
                <option value="">Select Customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone})
                  </option>
                ))}
              </Select>
              {errors.customerId && (
                <p className="mt-1 text-xs text-red-600">{errors.customerId.message}</p>
              )}
            </div>

            <div>
              <Label htmlFor="loan-principal">Loan Principal Amount (₹) *</Label>
              <Input
                id="loan-principal"
                type="number"
                step="1"
                {...register("principalRupees")}
              />
              {errors.principalRupees && (
                <p className="mt-1 text-xs text-red-600">{errors.principalRupees.message}</p>
              )}
            </div>
          </div>

          {/* Document Fees & Deposit Deduction -> Net Given to Customer */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-bold text-emerald-950">
                Upfront Deductions (Document Fees &amp; Deposit)
              </span>
              <span className="text-xs font-bold text-emerald-800">
                Net Given to Customer: {formatINR(liveDisbursement.netDisbursedPaise)}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <Label htmlFor="loan-doc-fee">Document Fees (₹)</Label>
                <Input
                  id="loan-doc-fee"
                  type="number"
                  step="1"
                  min={0}
                  {...register("documentFeeRupees")}
                />
                {errors.documentFeeRupees && (
                  <p className="mt-1 text-xs text-red-600">
                    {errors.documentFeeRupees.message}
                  </p>
                )}
              </div>
              <div>
                <Label htmlFor="loan-deposit">Deposit Amount (₹)</Label>
                <Input
                  id="loan-deposit"
                  type="number"
                  step="1"
                  min={0}
                  {...register("depositAmountRupees")}
                />
                {errors.depositAmountRupees && (
                  <p className="mt-1 text-xs text-red-600">
                    {errors.depositAmountRupees.message}
                  </p>
                )}
              </div>
              <div className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs">
                <span className="text-slate-500 block">
                  Principal &minus; Fees &minus; Deposit
                </span>
                <span className="font-bold text-emerald-800 text-sm">
                  {formatINR(liveDisbursement.netDisbursedPaise)} Given
                </span>
              </div>
            </div>
          </div>

          {/* Rate Period vs Collection Frequency */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <Label htmlFor="loan-rate">Interest Rate (%) *</Label>
              <Input
                id="loan-rate"
                type="number"
                step="0.01"
                {...register("ratePercent")}
              />
              {errors.ratePercent && (
                <p className="mt-1 text-xs text-red-600">{errors.ratePercent.message}</p>
              )}
            </div>

            <div>
              <Label htmlFor="loan-rate-period">Rate Period *</Label>
              <Select id="loan-rate-period" {...register("ratePeriod")}>
                <option value="per_month">Per Month (% / month)</option>
                <option value="per_year">Per Year (% / annum)</option>
              </Select>
            </div>

            <div>
              <Label htmlFor="loan-freq">Collection Frequency *</Label>
              <Select
                id="loan-freq"
                disabled={isEmiMode}
                {...register("collectionFrequency")}
              >
                <option value="monthly">Monthly Collection</option>
                <option value="yearly">Yearly Collection</option>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <Label htmlFor="loan-start">Start Date *</Label>
              <Input id="loan-start" type="date" {...register("startDate")} />
              {errors.startDate && (
                <p className="mt-1 text-xs text-red-600">{errors.startDate.message}</p>
              )}
            </div>

            <div>
              <Label htmlFor="loan-ctype">Collection Type *</Label>
              <Select
                id="loan-ctype"
                {...register("collectionType", {
                  onChange: (e) => {
                    if (e.target.value === "emi") {
                      setValue("collectionFrequency", "monthly");
                      if (
                        watched.interestMethod !== "emi_reducing" &&
                        watched.interestMethod !== "emi_flat"
                      ) {
                        setValue("interestMethod", "emi_reducing");
                      }
                      if (!watched.tenurePeriods) setValue("tenurePeriods", 12);
                    } else if (
                      watched.interestMethod === "emi_reducing" ||
                      watched.interestMethod === "emi_flat"
                    ) {
                      setValue("interestMethod", "simple_reducing");
                    }
                  },
                })}
              >
                <option value="interest_only">Monthly/Yearly Interest Only</option>
                <option value="interest_and_principal">Interest + Principal</option>
                <option value="emi">EMI (Equal Monthly Installments)</option>
              </Select>
            </div>

            <div>
              <Label htmlFor="loan-method">Principal / EMI Basis *</Label>
              <Select
                id="loan-method"
                {...register("interestMethod", {
                  onChange: (e) => {
                    if (
                      e.target.value === "emi_reducing" ||
                      e.target.value === "emi_flat"
                    ) {
                      setValue("collectionType", "emi");
                      setValue("collectionFrequency", "monthly");
                      if (!watched.tenurePeriods) setValue("tenurePeriods", 12);
                    } else if (watched.collectionType === "emi") {
                      setValue("collectionType", "interest_and_principal");
                    }
                  },
                })}
              >
                <option value="simple_reducing">Simple (Reducing Principal)</option>
                <option value="simple_original">Simple (Original Principal)</option>
                <option value="emi_reducing">EMI — Reducing Balance</option>
                <option value="emi_flat">EMI — Flat Rate ((Principal + Interest) / Mo)</option>
              </Select>
            </div>
          </div>

          {/* EMI / Tenure Month Quick Presets */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <Label htmlFor="loan-tenure" className="mb-0">
                  {isEmiMode ? "EMI Tenure (Months) *" : "Loan Tenure / Months (Optional)"}
                </Label>
                <p className="text-[11px] text-slate-500">
                  Choose a preset (3, 6, 12, or 24 months) or enter any custom number of months.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: "3 Months", value: 3 },
                  { label: "6 Months", value: 6 },
                  { label: "1 Year (12 Mo)", value: 12 },
                  { label: "24 Months", value: 24 },
                ].map((preset) => {
                  const active = Number(watched.tenurePeriods) === preset.value;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() =>
                        setValue("tenurePeriods", preset.value, { shouldValidate: true })
                      }
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold border transition cursor-pointer ${
                        active
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:border-emerald-400"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
                <div className="w-24">
                  <Input
                    id="loan-tenure"
                    type="number"
                    min={1}
                    max={360}
                    placeholder="Months"
                    {...register("tenurePeriods")}
                  />
                </div>
              </div>
            </div>
            {errors.tenurePeriods && (
              <p className="text-xs text-red-600">{errors.tenurePeriods.message}</p>
            )}
          </div>

          {/* Calculation Rules */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Agreed Calculation &amp; Repayment Conventions
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label htmlFor="loan-daycount">Day-Count Rule</Label>
                <Select id="loan-daycount" {...register("dayCountConvention")}>
                  <option value="30_360">30/360 Standard</option>
                  <option value="actual_365">Actual / 365</option>
                  <option value="actual_actual">Actual / Actual (Leap-Year)</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="loan-round">Rounding</Label>
                <Select id="loan-round" {...register("roundingMode")}>
                  <option value="nearest_rupee">Nearest Rupee (₹1)</option>
                  <option value="exact_paise">Exact Paise (₹0.01)</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="loan-grace">Grace Period (Days)</Label>
                <Input id="loan-grace" type="number" min={0} {...register("gracePeriodDays")} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="loan-alloc">Allocation Order</Label>
                <Select id="loan-alloc" {...register("allocationOrder")}>
                  <option value="fees_interest_principal">Fees → Interest → Principal</option>
                  <option value="interest_first">Interest → Fees → Principal</option>
                  <option value="principal_first">Principal → Interest → Fees</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="loan-early">Early Settlement Rule</Label>
                <Select id="loan-early" {...register("earlySettlementRule")}>
                  <option value="pro_rata_days">Pro-Rata Exact Days</option>
                  <option value="full_period">Full Current Period</option>
                  <option value="no_penalty">No Penalty (Exact Days)</option>
                </Select>
              </div>
            </div>

            <div className="pt-1 border-t border-slate-200/80">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                  {...register("lateFeeEnabled")}
                />
                Apply agreed late fee (only if lawful, disclosed &amp; mutually agreed)
              </label>

              {watched.lateFeeEnabled && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                  <div>
                    <Label htmlFor="late-type">Late Fee Type</Label>
                    <Select id="late-type" {...register("lateFeeType")}>
                      <option value="flat_paise">Flat Amount (₹)</option>
                      <option value="percent_per_month">% per Month</option>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="late-val">
                      Late Fee Value ({watched.lateFeeType === "flat_paise" ? "₹" : "%"})
                    </Label>
                    <Input id="late-val" type="number" step="0.01" {...register("lateFeeValue")} />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Live Calculation Preview */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Calculator className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="text-xs text-emerald-900">
                  <p className="font-bold">
                    {livePreview.isEmi
                      ? `EMI Calculation Preview (${watched.tenurePeriods || 12} Months)`
                      : "Calculation Preview (Period 1)"}
                  </p>
                  <p className="text-emerald-800 mt-0.5">
                    Rate: <strong>{watched.ratePercent || 0}%</strong>{" "}
                    {watched.ratePeriod === "per_month" ? "per month" : "per year"} &middot;
                    Collected <strong>{watched.collectionFrequency}</strong> &middot;{" "}
                    {watched.interestMethod === "emi_flat"
                      ? "Flat-rate EMI ((Principal + Total Interest) / Months)"
                      : watched.interestMethod === "emi_reducing"
                        ? "Reducing-balance EMI"
                        : watched.interestMethod === "simple_reducing"
                          ? "Reducing principal"
                          : "Original principal"}
                  </p>
                </div>
              </div>
              <div className="text-left sm:text-right shrink-0">
                <p className="text-base font-bold text-emerald-900">
                  {livePreview.isEmi
                    ? `${formatINR(livePreview.monthlyEmiPaise)} / mo`
                    : formatINR(livePreview.periodInterestPaise)}
                </p>
                <p className="text-[11px] text-emerald-700">
                  First Due: {livePreview.firstDueDate}
                </p>
              </div>
            </div>

            {livePreview.isEmi && livePreview.schedule.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-emerald-200/80">
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-lg bg-white/80 px-3 py-2 border border-emerald-100">
                    <span className="text-slate-500 block">Monthly EMI</span>
                    <span className="font-bold text-slate-900">
                      {formatINR(livePreview.monthlyEmiPaise)}
                    </span>
                  </div>
                  <div className="rounded-lg bg-white/80 px-3 py-2 border border-emerald-100">
                    <span className="text-slate-500 block">Total Interest</span>
                    <span className="font-bold text-amber-700">
                      {formatINR(livePreview.totalInterestPaise)}
                    </span>
                  </div>
                  <div className="rounded-lg bg-white/80 px-3 py-2 border border-emerald-100">
                    <span className="text-slate-500 block">Total Payable</span>
                    <span className="font-bold text-emerald-800">
                      {formatINR(livePreview.totalPayablePaise)}
                    </span>
                  </div>
                </div>

                <div className="max-h-44 overflow-y-auto rounded-lg border border-emerald-200 bg-white">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-emerald-900/5 text-slate-600 sticky top-0">
                      <tr>
                        <th className="px-2.5 py-1.5 font-semibold">Mo</th>
                        <th className="px-2.5 py-1.5 font-semibold">Due Date</th>
                        <th className="px-2.5 py-1.5 font-semibold">Principal</th>
                        <th className="px-2.5 py-1.5 font-semibold">Interest</th>
                        <th className="px-2.5 py-1.5 font-semibold">Total EMI</th>
                        <th className="px-2.5 py-1.5 font-semibold">Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {livePreview.schedule.map((row) => (
                        <tr key={row.periodNumber}>
                          <td className="px-2.5 py-1 font-mono">{row.periodNumber}</td>
                          <td className="px-2.5 py-1">{row.dueDate}</td>
                          <td className="px-2.5 py-1">{formatINR(row.scheduledPrincipalPaise)}</td>
                          <td className="px-2.5 py-1 text-amber-700">
                            {formatINR(row.scheduledInterestPaise)}
                          </td>
                          <td className="px-2.5 py-1 font-semibold">
                            {formatINR(row.totalInstallmentPaise)}
                          </td>
                          <td className="px-2.5 py-1 text-slate-500">
                            {formatINR(row.closingBalancePaise)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Optional Prior / Already Paid Reduction */}
          <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-blue-950 flex items-center gap-1.5">
                <Wallet className="h-4 w-4 text-blue-700" />
                Already Paid Amount (Optional — Reduces Remaining Loan)
              </span>
              {Number(watched.alreadyPaidPrincipalRupees) > 0 && (
                <span className="text-xs font-bold text-blue-800">
                  Remaining Principal:{" "}
                  {formatINR(
                    Math.max(
                      0,
                      rupeesToPaise(Number(watched.principalRupees) || 0) -
                        rupeesToPaise(Number(watched.alreadyPaidPrincipalRupees) || 0)
                    )
                  )}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <Label htmlFor="add-already-prin">Already Paid Principal (₹)</Label>
                <Input
                  id="add-already-prin"
                  type="number"
                  step="0.01"
                  min={0}
                  {...register("alreadyPaidPrincipalRupees")}
                />
                {errors.alreadyPaidPrincipalRupees && (
                  <p className="mt-1 text-xs text-red-600">
                    {errors.alreadyPaidPrincipalRupees.message}
                  </p>
                )}
              </div>
              <div>
                <Label htmlFor="add-already-int">Already Paid Interest (₹)</Label>
                <Input
                  id="add-already-int"
                  type="number"
                  step="0.01"
                  min={0}
                  {...register("alreadyPaidInterestRupees")}
                />
              </div>
              <div>
                <Label htmlFor="add-already-date">Paid Date</Label>
                <Input id="add-already-date" type="date" {...register("alreadyPaidDate")} />
              </div>
              <div>
                <Label htmlFor="add-already-method">Mode</Label>
                <Select id="add-already-method" {...register("alreadyPaidMethod")}>
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="cheque">Cheque</option>
                  <option value="other">Other</option>
                </Select>
              </div>
            </div>
          </div>

          <div>
            <Label htmlFor="loan-notes">Loan Notes</Label>
            <Textarea id="loan-notes" placeholder="Optional agreement notes..." {...register("notes")} />
          </div>

          {/* Explicit Convention Confirmation */}
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
            <label className="flex items-start gap-2.5 text-xs text-amber-950 cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5 rounded border-amber-400 text-emerald-600 focus:ring-emerald-600"
                {...register("conventionConfirmed")}
              />
              <span>
                <span className="font-bold inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                  Confirm Agreed Calculation Convention:
                </span>{" "}
                I confirm that the interest rate period ({watched.ratePeriod === "per_month" ? "per month" : "per year"}), collection frequency ({watched.collectionFrequency}), day-count rule, and repayment terms have been disclosed and agreed with the borrower.
              </span>
            </label>
            {errors.conventionConfirmed && (
              <p className="mt-1.5 text-xs font-medium text-red-600">
                {errors.conventionConfirmed.message}
              </p>
            )}
          </div>

            <div className="flex justify-end gap-2.5 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                isSubmitting || liveDisbursement.netDisbursedPaise > availableWalletPaise
              }
            >
              {isSubmitting ? "Saving Loan..." : "Save Loan"}
            </Button>
          </div>
        </form>
      </Modal>

      <ModifyLoanModal
        open={Boolean(editingLoan)}
        onClose={() => setEditingLoan(null)}
        loan={editingLoan}
        todayKey={todayKey}
      />
    </div>
  );
}
