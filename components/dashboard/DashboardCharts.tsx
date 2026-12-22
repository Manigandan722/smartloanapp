"use client";

import * as React from "react";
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

export interface MonthlySeriesPoint {
  label: string;
  principalRupees: number;
  interestRupees: number;
}

export interface LoanStatusPoint {
  name: string;
  value: number;
  color: string;
}

export function CollectionOverviewChart({
  monthlySeries,
}: {
  monthlySeries: MonthlySeriesPoint[];
}) {
  return (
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
          <BarChart data={monthlySeries}>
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
  );
}

export function LoanStatusChart({
  distribution,
  totalLoanCount,
}: {
  distribution: LoanStatusPoint[];
  totalLoanCount: number;
}) {
  const chartData =
    totalLoanCount > 0 ? distribution : [{ name: "None", value: 1, color: "#E2E8F0" }];

  return (
    <Card className="lg:col-span-3">
      <CardHeader>
        <CardTitle>Loan Status</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col items-center justify-center h-72">
        <div className="relative h-44 w-44">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={chartData}
                dataKey="value"
                innerRadius={52}
                outerRadius={72}
                paddingAngle={2}
              >
                {chartData.map((entry, idx) => (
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
          {distribution.map((s) => (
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
  );
}
