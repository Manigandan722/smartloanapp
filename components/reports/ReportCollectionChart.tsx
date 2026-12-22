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
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export interface DailyCollectionPoint {
  date: string;
  principalRupees: number;
  interestRupees: number;
}

export function ReportCollectionChart({
  dailySeries,
}: {
  dailySeries: DailyCollectionPoint[];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Daily Collection Trend</CardTitle>
      </CardHeader>
      <CardContent className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={dailySeries}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
            <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#64748B" }} />
            <YAxis tick={{ fontSize: 11, fill: "#64748B" }} />
            <Tooltip />
            <Bar dataKey="principalRupees" name="Principal (₹)" stackId="a" fill="#15803D" />
            <Bar dataKey="interestRupees" name="Interest (₹)" stackId="a" fill="#86EFAC" />
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
