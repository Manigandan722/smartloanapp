"use client";

import * as React from "react";
import Link from "next/link";
import {
  Users,
  Landmark,
  IndianRupee,
  ClockAlert,
  ArrowRight,
  Plus,
  ReceiptIndianRupee,
} from "lucide-react";
import { useDashboardQuery } from "@/hooks/useLoanManagerQueries";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { formatINR } from "@/lib/calculations/money";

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
          {isFetching && (
            <span className="text-xs text-emerald-700 font-medium">Updating...</span>
          )}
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
          <Link href="/loans?new=1">
            <Button variant="secondary" size="default">
              <Plus className="h-4 w-4" />
              New Loan
            </Button>
          </Link>
          <Link href="/payments?new=1">
            <Button size="default">
              <ReceiptIndianRupee className="h-4 w-4" />
              Record Payment
            </Button>
          </Link>
        </div>
      </div>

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
        {/* Stacked Bar Chart */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Collection Overview</CardTitle>
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#15803D]" />
                Principal
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#86EFAC]" />
                Interest
              </span>
            </div>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#64748B" }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: "#64748B" }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => (v >= 100000 ? `${(v / 100000).toFixed(1)}L` : `${Math.round(v / 1000)}K`)}
                />
                <Tooltip
                  formatter={(value: number) =>
                    new Intl.NumberFormat("en-IN", {
                      style: "currency",
                      currency: "INR",
                      maximumFractionDigits: 0,
                    }).format(value)
                  }
                />
                <Bar dataKey="principalRupees" name="Principal" stackId="a" fill="#15803D" radius={[0, 0, 4, 4]} />
                <Bar dataKey="interestRupees" name="Interest" stackId="a" fill="#86EFAC" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Donut Chart */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Loan Status</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col items-center justify-center h-72">
            <div className="relative h-44 w-44">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={
                      totalLoanCount > 0
                        ? data.loanStatusDistribution
                        : [{ name: "None", value: 1, color: "#E2E8F0" }]
                    }
                    dataKey="value"
                    innerRadius={52}
                    outerRadius={72}
                    paddingAngle={2}
                  >
                    {(totalLoanCount > 0
                      ? data.loanStatusDistribution
                      : [{ name: "None", value: 1, color: "#E2E8F0" }]
                    ).map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-2xl font-bold text-slate-900">{totalLoanCount}</span>
                <span className="text-[11px] text-slate-500">Loans</span>
              </div>
            </div>
            <div className="w-full space-y-1.5 mt-2">
              {data.loanStatusDistribution.map((s) => (
                <div key={s.name} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-slate-600">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: s.color }}
                    />
                    {s.name}
                  </span>
                  <span className="font-semibold text-slate-900">{s.value}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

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
