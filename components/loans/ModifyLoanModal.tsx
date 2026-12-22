"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Calculator, ShieldCheck, Wallet } from "lucide-react";
import { modifyLoanSchema, type ModifyLoanInput } from "@/schemas/loan";
import { useModifyLoanMutation } from "@/hooks/useLoanManagerQueries";
import { computeLoanDisbursement, formatINR, rupeesToPaise } from "@/lib/calculations/money";
import {
  calculateEmiSummary,
  calculatePeriodInterestPaise,
} from "@/lib/calculations/interest";
import { addMonthsUTC, formatUTCDateKey, parseBusinessDateUTC } from "@/lib/timezone";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";

export interface EditableLoanData {
  id: string;
  loanNumber: string;
  customerName: string;
  principalPaise: number;
  documentFeePaise?: number;
  depositAmountPaise?: number;
  outstandingPrincipalPaise: number;
  totalPrincipalPaidPaise: number;
  totalInterestPaidPaise: number;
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
  tenurePeriods?: number | null;
  startDate: string;
  notes?: string;
}

export function ModifyLoanModal({
  open,
  onClose,
  loan,
  todayKey,
}: {
  open: boolean;
  onClose: () => void;
  loan: EditableLoanData | null;
  todayKey: string;
}) {
  const router = useRouter();
  const modifyMutation = useModifyLoanMutation();
  const [serverError, setServerError] = React.useState("");

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ModifyLoanInput>({
    resolver: zodResolver(modifyLoanSchema),
  });

  React.useEffect(() => {
    if (!open || !loan) return;
    setServerError("");
    reset({
      loanId: loan.id,
      principalRupees: loan.principalPaise / 100,
      documentFeeRupees: (loan.documentFeePaise ?? 0) / 100,
      depositAmountRupees: (loan.depositAmountPaise ?? 0) / 100,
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
      lateFeeValue:
        loan.lateFeeType === "flat_paise"
          ? loan.lateFeeValue / 100
          : loan.lateFeeValue,
      allocationOrder: loan.allocationOrder,
      earlySettlementRule: loan.earlySettlementRule,
      startDate: loan.startDate,
      tenurePeriods: loan.tenurePeriods ?? 12,
      notes: loan.notes || "",
      additionalPaidPrincipalRupees: 0,
      additionalPaidInterestRupees: 0,
      additionalPaidDate: todayKey,
      additionalPaidMethod: "cash",
      modificationReason: "",
      conventionConfirmed: true,
    });
  }, [loan, open, reset, todayKey]);

  const watched = watch();
  const isEmiMode =
    watched.collectionType === "emi" ||
    watched.interestMethod === "emi_reducing" ||
    watched.interestMethod === "emi_flat";

  const preview = React.useMemo(() => {
    if (!loan) {
      return {
        newRemainingPrincipalPaise: 0,
        netDisbursedPaise: 0,
        periodValuePaise: 0,
        firstDueDate: "—",
      };
    }
    try {
      const newPrincipalPaise = rupeesToPaise(Number(watched.principalRupees) || 0);
      const docFeePaise = rupeesToPaise(Number(watched.documentFeeRupees) || 0);
      const depPaise = rupeesToPaise(Number(watched.depositAmountRupees) || 0);
      const netDisbursedPaise = computeLoanDisbursement({
        principalPaise: newPrincipalPaise,
        documentFeePaise: docFeePaise,
        depositAmountPaise: depPaise,
      }).netDisbursedPaise;
      const addPrinPaidPaise = rupeesToPaise(
        Number(watched.additionalPaidPrincipalRupees) || 0
      );
      const totalPrinPaidPaise = loan.totalPrincipalPaidPaise + addPrinPaidPaise;
      const newRemainingPrincipalPaise = Math.max(
        0,
        newPrincipalPaise - totalPrinPaidPaise
      );

      const start = parseBusinessDateUTC(watched.startDate || loan.startDate);
      const monthsStep = watched.collectionFrequency === "monthly" ? 1 : 12;
      const firstDue = addMonthsUTC(start, monthsStep);

      const periodValuePaise = isEmiMode
        ? calculateEmiSummary({
            loan: {
              principalPaise: newPrincipalPaise,
              ratePercent: Number(watched.ratePercent) || 0,
              ratePeriod: watched.ratePeriod || "per_month",
              collectionFrequency: "monthly",
              interestMethod:
                watched.interestMethod === "emi_flat" ? "emi_flat" : "emi_reducing",
              dayCountConvention: watched.dayCountConvention || "30_360",
              roundingMode: watched.roundingMode || "nearest_rupee",
              gracePeriodDays: Number(watched.gracePeriodDays) || 0,
              allocationOrder: watched.allocationOrder || "fees_interest_principal",
              earlySettlementRule: watched.earlySettlementRule || "pro_rata_days",
              startDate: watched.startDate || loan.startDate,
              tenurePeriods: Math.max(1, Number(watched.tenurePeriods) || 12),
            },
            entries: [],
            asOfDate: todayKey,
          }).monthlyEmiPaise
        : calculatePeriodInterestPaise({
            principalPaise:
              watched.interestMethod === "simple_reducing"
                ? newRemainingPrincipalPaise
                : newPrincipalPaise,
            ratePercent: Number(watched.ratePercent) || 0,
            ratePeriod: watched.ratePeriod || "per_month",
            collectionFrequency: watched.collectionFrequency || "monthly",
            dayCountConvention: watched.dayCountConvention || "30_360",
            roundingMode: watched.roundingMode || "nearest_rupee",
            periodStart: start,
            periodEnd: firstDue,
          });

      return {
        newRemainingPrincipalPaise,
        netDisbursedPaise,
        periodValuePaise,
        firstDueDate: formatUTCDateKey(firstDue),
      };
    } catch {
      return {
        newRemainingPrincipalPaise: loan.outstandingPrincipalPaise,
        netDisbursedPaise: computeLoanDisbursement({
          principalPaise: loan.principalPaise,
          documentFeePaise: loan.documentFeePaise ?? 0,
          depositAmountPaise: loan.depositAmountPaise ?? 0,
        }).netDisbursedPaise,
        periodValuePaise: 0,
        firstDueDate: "—",
      };
    }
  }, [
    isEmiMode,
    loan,
    todayKey,
    watched.additionalPaidPrincipalRupees,
    watched.allocationOrder,
    watched.collectionFrequency,
    watched.dayCountConvention,
    watched.depositAmountRupees,
    watched.documentFeeRupees,
    watched.earlySettlementRule,
    watched.gracePeriodDays,
    watched.interestMethod,
    watched.principalRupees,
    watched.ratePercent,
    watched.ratePeriod,
    watched.roundingMode,
    watched.startDate,
    watched.tenurePeriods,
  ]);

  const onSubmit = React.useCallback(
    async (values: ModifyLoanInput) => {
      setServerError("");
      const res = await modifyMutation.mutateAsync(values);
      if (!res.ok) {
        setServerError(res.error);
        return;
      }
      onClose();
      router.refresh();
    },
    [modifyMutation, onClose, router]
  );

  if (!loan) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Modify Loan — ${loan.loanNumber}`}
      subtitle={`Customer: ${loan.customerName} | Adjust loan terms or deduct already-paid amounts safely.`}
      maxWidthClass="max-w-3xl"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        {serverError && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {serverError}
          </div>
        )}

        {/* Current Verified Ledger Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
          <div>
            <span className="text-slate-500 block">Current Total Principal</span>
            <span className="font-bold text-slate-900">
              {formatINR(loan.principalPaise)}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">Already Paid (Principal)</span>
            <span className="font-bold text-emerald-700">
              {formatINR(loan.totalPrincipalPaidPaise)}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">Already Paid (Interest)</span>
            <span className="font-bold text-emerald-700">
              {formatINR(loan.totalInterestPaidPaise)}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">New Remaining Principal</span>
            <span className="font-bold text-blue-700">
              {formatINR(preview.newRemainingPrincipalPaise)}
            </span>
          </div>
        </div>

        {/* Core Loan Terms */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <Label htmlFor="mod-principal">Total Loan Principal (₹) *</Label>
            <Input
              id="mod-principal"
              type="number"
              step="1"
              {...register("principalRupees")}
            />
            {errors.principalRupees && (
              <p className="mt-1 text-xs text-red-600">
                {errors.principalRupees.message}
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="mod-rate">Interest Rate (%) *</Label>
            <Input
              id="mod-rate"
              type="number"
              step="0.01"
              {...register("ratePercent")}
            />
          </div>
          <div>
            <Label htmlFor="mod-rate-period">Rate Period *</Label>
            <Select id="mod-rate-period" {...register("ratePeriod")}>
              <option value="per_month">Per Month (% / month)</option>
              <option value="per_year">Per Year (% / annum)</option>
            </Select>
          </div>
        </div>

        {/* Document Fees & Deposit Amount Deduction */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 items-end">
          <div>
            <Label htmlFor="mod-doc-fee">Document Fees (₹)</Label>
            <Input
              id="mod-doc-fee"
              type="number"
              step="1"
              min={0}
              {...register("documentFeeRupees")}
            />
            {errors.documentFeeRupees && (
              <p className="mt-1 text-xs text-red-600">{errors.documentFeeRupees.message}</p>
            )}
          </div>
          <div>
            <Label htmlFor="mod-deposit">Deposit Amount (₹)</Label>
            <Input
              id="mod-deposit"
              type="number"
              step="1"
              min={0}
              {...register("depositAmountRupees")}
            />
            {errors.depositAmountRupees && (
              <p className="mt-1 text-xs text-red-600">{errors.depositAmountRupees.message}</p>
            )}
          </div>
          <div className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs">
            <span className="text-slate-500 block">Net Given to Customer</span>
            <span className="font-bold text-emerald-800">
              {formatINR(preview.netDisbursedPaise)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div>
            <Label htmlFor="mod-start">Start Date *</Label>
            <Input id="mod-start" type="date" {...register("startDate")} />
          </div>
          <div>
            <Label htmlFor="mod-freq">Collection Frequency *</Label>
            <Select
              id="mod-freq"
              disabled={isEmiMode}
              {...register("collectionFrequency")}
            >
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="mod-ctype">Collection Type *</Label>
            <Select
              id="mod-ctype"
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
                  } else if (
                    watched.interestMethod === "emi_reducing" ||
                    watched.interestMethod === "emi_flat"
                  ) {
                    setValue("interestMethod", "simple_reducing");
                  }
                },
              })}
            >
              <option value="interest_only">Interest Only</option>
              <option value="interest_and_principal">Interest + Principal</option>
              <option value="emi">EMI (Monthly)</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="mod-method">Principal / EMI Basis *</Label>
            <Select
              id="mod-method"
              {...register("interestMethod", {
                onChange: (e) => {
                  if (
                    e.target.value === "emi_reducing" ||
                    e.target.value === "emi_flat"
                  ) {
                    setValue("collectionType", "emi");
                    setValue("collectionFrequency", "monthly");
                  } else if (watched.collectionType === "emi") {
                    setValue("collectionType", "interest_and_principal");
                  }
                },
              })}
            >
              <option value="simple_reducing">Simple (Reducing)</option>
              <option value="simple_original">Simple (Original)</option>
              <option value="emi_reducing">EMI — Reducing Balance</option>
              <option value="emi_flat">EMI — Flat Rate ((P + I) / Mo)</option>
            </Select>
          </div>
        </div>

        {/* Tenure Months */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
          <span className="text-xs font-semibold text-slate-700">
            Tenure Months {isEmiMode ? "*" : "(Optional)"}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: "3 Mo", value: 3 },
              { label: "6 Mo", value: 6 },
              { label: "1 Yr (12)", value: 12 },
              { label: "24 Mo", value: 24 },
            ].map((preset) => (
              <button
                key={preset.value}
                type="button"
                onClick={() =>
                  setValue("tenurePeriods", preset.value, { shouldValidate: true })
                }
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold border transition cursor-pointer ${
                  Number(watched.tenurePeriods) === preset.value
                    ? "bg-emerald-600 text-white border-emerald-600"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:border-emerald-400"
                }`}
              >
                {preset.label}
              </button>
            ))}
            <div className="w-20">
              <Input type="number" min={1} max={360} {...register("tenurePeriods")} />
            </div>
          </div>
        </div>

        {/* Reduce by Already Paid Amount */}
        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-blue-950">
            <Wallet className="h-4 w-4 text-blue-700" />
            <span>
              Reduce Loan by Additional Already-Paid Amount (Posts Immutable Ledger Entry)
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <Label htmlFor="mod-add-prin">Already Paid Principal (₹)</Label>
              <Input
                id="mod-add-prin"
                type="number"
                step="0.01"
                min={0}
                {...register("additionalPaidPrincipalRupees")}
              />
            </div>
            <div>
              <Label htmlFor="mod-add-int">Already Paid Interest (₹)</Label>
              <Input
                id="mod-add-int"
                type="number"
                step="0.01"
                min={0}
                {...register("additionalPaidInterestRupees")}
              />
            </div>
            <div>
              <Label htmlFor="mod-add-date">Paid Date</Label>
              <Input
                id="mod-add-date"
                type="date"
                {...register("additionalPaidDate")}
              />
            </div>
            <div>
              <Label htmlFor="mod-add-method">Mode</Label>
              <Select id="mod-add-method" {...register("additionalPaidMethod")}>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cheque">Cheque</option>
                <option value="other">Other</option>
              </Select>
            </div>
          </div>
        </div>

        {/* Conventions & Preview */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <Label>Day-Count Rule</Label>
            <Select {...register("dayCountConvention")}>
              <option value="30_360">30/360 Standard</option>
              <option value="actual_365">Actual / 365</option>
              <option value="actual_actual">Actual / Actual</option>
            </Select>
          </div>
          <div>
            <Label>Allocation Order</Label>
            <Select {...register("allocationOrder")}>
              <option value="fees_interest_principal">Fees → Interest → Principal</option>
              <option value="interest_first">Interest → Fees → Principal</option>
              <option value="principal_first">Principal → Interest → Fees</option>
            </Select>
          </div>
          <div>
            <Label>Early Settlement Rule</Label>
            <Select {...register("earlySettlementRule")}>
              <option value="pro_rata_days">Pro-Rata Exact Days</option>
              <option value="full_period">Full Current Period</option>
              <option value="no_penalty">No Penalty</option>
            </Select>
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-emerald-900">
            <Calculator className="h-4 w-4 text-emerald-700" />
            <span>
              Remaining Principal after save:{" "}
              <strong>{formatINR(preview.newRemainingPrincipalPaise)}</strong>
            </span>
          </div>
          <div className="text-emerald-900 font-semibold">
            {isEmiMode
              ? `New EMI: ${formatINR(preview.periodValuePaise)} / mo`
              : `Scheduled Interest: ${formatINR(preview.periodValuePaise)}`}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label htmlFor="mod-reason">Reason for Modification *</Label>
            <Input
              id="mod-reason"
              placeholder="e.g. Reduced principal by ₹20,000 already paid"
              {...register("modificationReason")}
            />
            {errors.modificationReason && (
              <p className="mt-1 text-xs text-red-600">
                {errors.modificationReason.message}
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="mod-notes">Updated Notes</Label>
            <Textarea
              id="mod-notes"
              className="min-h-[40px]"
              placeholder="Optional notes..."
              {...register("notes")}
            />
          </div>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
          <label className="flex items-start gap-2 text-xs text-amber-950 cursor-pointer">
            <input
              type="checkbox"
              className="mt-0.5 rounded border-amber-400 text-emerald-600"
              {...register("conventionConfirmed")}
            />
            <span>
              <strong className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                Confirm Modified Terms:
              </strong>{" "}
              I confirm the borrower agreed to these updated terms and any prior-paid reduction.
            </span>
          </label>
          {errors.conventionConfirmed && (
            <p className="mt-1 text-xs text-red-600">
              {errors.conventionConfirmed.message}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2.5">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Saving Changes..." : "Save Loan Modification"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
