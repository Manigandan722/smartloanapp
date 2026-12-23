"use client";

import * as React from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  Users,
  Landmark,
  IndianRupee,
  ClockAlert,
  ArrowRight,
  Plus,
  ReceiptIndianRupee,
  Wallet,
} from "lucide-react";
import { useDashboardQuery } from "@/hooks/useLoanManagerQueries";
import { useHasPermission } from "@/components/providers/UserProvider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { FetchingIndicator, Skeleton } from "@/components/ui/skeleton";
import { formatINR } from "@/lib/calculations/money";

const CollectionOverviewChart = dynamic(
  () => import("@/components/dashboard/DashboardCharts").then((m) => m.CollectionOverviewChart),
  { ssr: false, loading: () => <Skeleton className="lg:col-span-5 h-[360px] w-full rounded-xl" /> }
);

const LoanStatusChart = dynamic(
  () => import("@/components/dashboard/DashboardCharts").then((m) => m.LoanStatusChart),
  { ssr: false, loading: () => <Skeleton className="lg:col-span-3 h-[360px] w-full rounded-xl" /> }
);

export interface DashboardData {
  businessName: string;
  timezone: string;
  kpis: {
    totalCustomers: number;
    activeLoansCount: number;
    totalOutstandingPrincipalPaise: number;
    interestCollectedPeriodPaise: number;
    pendingDuePaise: number;
    pendingDueCustomerCount: number;
    walletBalancePaise?: number;
    walletTotalDepositedPaise?: number;
    walletTotalRepaidInPaise?: number;
  };
  loanStatusDistribution: Array<{ name: string; value: number; color: string }>;
  monthlySeries: Array<{
    monthKey: string;
    label: string;
    principalRupees: number;
    interestRupees: number;
  }>;
  upcomingReminders: Array<{
    loanId: string;
    loanNumber: string;
    customerId: string;
    customerName: string;
    dueDate: string;
    amountPaise: number;
    daysLeft: number;
    isOverdue: boolean;
  }>;
  recentPayments: Array<{
    id: string;
    receiptNumber: string;
    loanNumber: string;
    customerName: string;
    paymentType: string;
    entryKind: string;
    amountPaise: number;
    paymentDate: string;
    method: string;
  }>;
}

export function DashboardClient({
  initialData,
  initialPeriod,
}: {
  initialData: DashboardData;
  initialPeriod: "this_month" | "this_year" | "all_time";
}) {
  const canViewWallet = useHasPermission("wallet:view");
  const canManageWallet = useHasPermission("wallet:manage");
  const canCreateLoan = useHasPermission("loans:create");
  const canRecordPayment = useHasPermission("payments:record");
  const [period, setPeriod] = React.useState<"this_month" | "this_year" | "all_time">(
    initialPeriod
  );
  const { data = initialData, isFetching } = useDashboardQuery(
    period,
    initialData,
    period === initialPeriod
  );

  const handlePeriodChange = React.useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      const next = e.target.value as "this_month" | "this_year" | "all_time";
      setPeriod(next);
    },
    []
  );

  const totalLoanCount = React.useMemo(
    () => data.loanStatusDistribution.reduce((s, d) => s + d.value, 0),
    [data.loanStatusDistribution]
  );

  const periodLabel = React.useMemo(
    () =>
      period === "this_month"
        ? "This Month"
        : period === "this_year"
          ? "This Year"
          : "All Time",
    [period]
  );

  return (
    <div className="space-y-6">
      {/* Page Title & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Dashboard</h1>
          <p className="text-sm text-slate-500">
            Overview of your loan portfolio, interest collections, and upcoming dues
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <FetchingIndicator isFetching={isFetching} label="Refreshing..." />
          <div className="w-36">
            <Select
              value={period}
              onChange={handlePeriodChange}
              aria-label="Interest period filter"
            >
              <option value="this_month">This Month</option>
              <option value="this_year">This Year</option>
              <option value="all_time">All Time</option>
            </Select>
          </div>
          {canCreateLoan && (
            <Link href="/loans?new=1">
              <Button variant="secondary" size="default">
                <Plus className="h-4 w-4" />
                New Loan
              </Button>
            </Link>
          )}
          {canRecordPayment && (
            <Link href="/payments?new=1">
              <Button size="default">
                <ReceiptIndianRupee className="h-4 w-4" />
                Record Payment
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Wallet / Cash Drawer Strip */}
      <Card className="border-emerald-200 bg-gradient-to-r from-emerald-50 via-white to-emerald-50/40">
        <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#064E3B] text-white">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-emerald-900">
                Available Cash in Wallet / Drawer (Lending Limit)
              </p>
              <div className="flex flex-wrap items-baseline gap-3 mt-0.5">
                <span className="text-2xl font-bold text-emerald-950 tabular-nums">
                  {formatINR(data.kpis.walletBalancePaise ?? 0)}
                </span>
                <span className="text-xs text-slate-600">
                  Deposited: <strong>{formatINR(data.kpis.walletTotalDepositedPaise ?? 0)}</strong>
                  {" · "}
                  Repayments + Interest In:{" "}
                  <strong className="text-emerald-700">
                    +{formatINR(data.kpis.walletTotalRepaidInPaise ?? 0)}
                  </strong>
                </span>
              </div>
            </div>
          </div>
          {(canViewWallet || canManageWallet) && (
            <div className="flex items-center gap-2 shrink-0">
              {canViewWallet && (
                <Link href="/wallet">
                  <Button variant="outline" size="sm">
                    Wallet Ledger
                  </Button>
                </Link>
              )}
              {canManageWallet && (
                <Link href="/wallet?deposit=1">
                  <Button size="sm">
                    <Plus className="h-4 w-4" />
                    Add Cash
                  </Button>
                </Link>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card>
          <CardContent className="flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100">
              <Users className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Total Customers</p>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">
                {data.kpis.totalCustomers}
              </p>
              <p className="text-[11px] text-slate-400">Registered profiles</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100">
              <Landmark className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Active Principal</p>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">
                {formatINR(data.kpis.totalOutstandingPrincipalPaise)}
              </p>
              <p className="text-[11px] text-slate-400">
                {data.kpis.activeLoansCount} active / overdue loans
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 border border-teal-100">
              <IndianRupee className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Interest Collected</p>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">
                {formatINR(data.kpis.interestCollectedPeriodPaise)}
              </p>
              <p className="text-[11px] text-emerald-600 font-medium">({periodLabel})</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600 border border-red-100">
              <ClockAlert className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Pending Due</p>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">
                {formatINR(data.kpis.pendingDuePaise)}
              </p>
              <p className="text-[11px] text-red-600 font-medium">
                ({data.kpis.pendingDueCustomerCount} Customers)
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Middle Row: Collection Overview + Loan Status + Upcoming Reminders */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <CollectionOverviewChart monthlySeries={data.monthlySeries} />
        <LoanStatusChart distribution={data.loanStatusDistribution} totalLoanCount={totalLoanCount} />

        {/* Upcoming Reminders */}
        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle>Upcoming Reminders</CardTitle>
            <Link
              href="/reminders"
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
            >
              View All <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.upcomingReminders.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">
                No upcoming or overdue interest dues right now.
              </p>
            ) : (
              data.upcomingReminders.map((rem) => (
                <Link
                  key={`${rem.loanId}-${rem.dueDate}`}
                  href={`/loans/${rem.loanId}`}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 hover:border-emerald-200 hover:bg-emerald-50/40 transition"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {rem.customerName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {rem.loanNumber} &middot; Due: {rem.dueDate}
                    </p>
                  </div>
                  <div className="text-right shrink-0 ml-2">
                    <Badge variant={rem.isOverdue ? "danger" : "warning"}>
                      {formatINR(rem.amountPaise)}
                    </Badge>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      {rem.daysLeft < 0
                        ? `${Math.abs(rem.daysLeft)}d overdue`
                        : rem.daysLeft === 0
                          ? "Due today"
                          : `In ${rem.daysLeft}d`}
                    </p>
                  </div>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Ledger Transactions */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Payment Ledger</CardTitle>
          <Link
            href="/payments"
            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
          >
            Full Ledger <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          {data.recentPayments.length === 0 ? (
            <p className="p-6 text-sm text-slate-500 text-center">
              No payments recorded yet. Record your first collection from the Payments module.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentPayments.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {p.customerName}{" "}
                      <span className="font-mono text-xs text-slate-500">
                        ({p.receiptNumber})
                      </span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {p.loanNumber} &middot; {p.paymentDate} &middot;{" "}
                      <span className="uppercase">{p.method.replace("_", " ")}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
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
                    <span
                      className={`font-semibold tabular-nums ${
                        p.amountPaise < 0 ? "text-red-600" : "text-slate-900"
                      }`}
                    >
                      {formatINR(p.amountPaise)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
