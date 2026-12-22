"use client";

import * as React from "react";
import {
  Download,
  FileSpreadsheet,
  BarChart2,
  Landmark,
  FileText,
  IndianRupee,
} from "lucide-react";
import { useReportsQuery } from "@/hooks/useLoanManagerQueries";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { formatINR } from "@/lib/calculations/money";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select } from "@/components/ui/input";
import { Table, Td, Th } from "@/components/ui/table";
import { cn } from "@/lib/utils";

type ReportType = "collection" | "interest_income" | "outstanding" | "customer_statement";

export interface ReportPayload {
  business: {
    businessName: string;
    businessAddress: string;
    businessPhone: string;
    timezone: string;
  };
  customersList: Array<{
    id: string;
    name: string;
    phone: string;
    customerCode: string;
  }>;
  totals: {
    totalCollectedPaise: number;
    totalPrincipalPaise: number;
    totalInterestPaise: number;
    totalFeesPaise: number;
  };
  dailySeries: Array<{
    date: string;
    principalRupees: number;
    interestRupees: number;
    totalRupees: number;
  }>;
  ledgerRows: Array<{
    id: string;
    receiptNumber: string;
    loanNumber: string;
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
  }>;
  outstandingRows: Array<{
    loanId: string;
    loanNumber: string;
    customerName: string;
    customerPhone: string;
    principalIssuedPaise: number;
    principalPaidPaise: number;
    outstandingPrincipalPaise: number;
    interestPaidPaise: number;
    unpaidInterestPaise: number;
    rateLabel: string;
    nextDueDate: string;
    status: string;
  }>;
}

const REPORT_CARDS: Array<{
  id: ReportType;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "collection",
    label: "Collection Report",
    desc: "Daily & period receipts",
    icon: BarChart2,
  },
  {
    id: "interest_income",
    label: "Interest Report",
    desc: "Interest vs principal split",
    icon: IndianRupee,
  },
  {
    id: "outstanding",
    label: "Outstanding Report",
    desc: "Principal & unpaid interest",
    icon: Landmark,
  },
  {
    id: "customer_statement",
    label: "Customer Statement",
    desc: "Borrower-wise ledger",
    icon: FileText,
  },
];

export function ReportsClient({
  data: initialData,
  initialType,
  initialFrom,
  initialTo,
  initialCustomerId,
}: {
  data: ReportPayload;
  initialType: ReportType;
  initialFrom: string;
  initialTo: string;
  initialCustomerId: string;
}) {
  const [reportType, setReportType] = React.useState<ReportType>(initialType);
  const [fromDate, setFromDate] = React.useState(initialFrom);
  const [toDate, setToDate] = React.useState(initialTo);
  const [customerId, setCustomerId] = React.useState(initialCustomerId);

  const [appliedParams, setAppliedParams] = React.useState({
    reportType: initialType,
    fromDate: initialFrom,
    toDate: initialTo,
    customerId: initialCustomerId,
  });

  const isInitialQuery =
    appliedParams.reportType === initialType &&
    appliedParams.fromDate === initialFrom &&
    appliedParams.toDate === initialTo &&
    appliedParams.customerId === initialCustomerId;

  const { data = initialData, isFetching } = useReportsQuery(
    appliedParams,
    initialData,
    isInitialQuery
  );

  const applyFilters = React.useCallback(
    (nextType: ReportType = reportType) => {
      setAppliedParams({
        reportType: nextType,
        fromDate,
        toDate,
        customerId,
      });
    },
    [customerId, fromDate, reportType, toDate]
  );

  const handleExportPDF = React.useCallback(async () => {
    const { downloadFinancialReportPDF } = await import("@/lib/exports/pdf");
    if (reportType === "outstanding") {
      const totalOut = data.outstandingRows.reduce(
        (s, r) => s + r.outstandingPrincipalPaise,
        0
      );
      const totalUnpaid = data.outstandingRows.reduce(
        (s, r) => s + r.unpaidInterestPaise,
        0
      );
      downloadFinancialReportPDF({
        businessName: data.business.businessName,
        reportTitle: "Outstanding Principal & Unpaid Interest Report",
        dateRangeLabel: `As of ${toDate}`,
        columns: [
          "Loan #",
          "Customer",
          "Issued",
          "Outstanding",
          "Unpaid Int.",
          "Rate",
          "Next Due",
          "Status",
        ],
        rows: data.outstandingRows.map((r) => [
          r.loanNumber,
          r.customerName,
          `Rs. ${(r.principalIssuedPaise / 100).toLocaleString("en-IN")}`,
          `Rs. ${(r.outstandingPrincipalPaise / 100).toLocaleString("en-IN")}`,
          `Rs. ${(r.unpaidInterestPaise / 100).toLocaleString("en-IN")}`,
          r.rateLabel,
          r.nextDueDate,
          r.status.toUpperCase(),
        ]),
        summaryLines: [
          { label: "Total Outstanding Principal", valuePaise: totalOut },
          { label: "Total Accrued Unpaid Interest", valuePaise: totalUnpaid },
        ],
      });
      return;
    }

    const titleMap: Record<ReportType, string> = {
      collection: "Collection Report",
      interest_income: "Interest Income & Principal Repayment Report",
      outstanding: "Outstanding Report",
      customer_statement: "Customer Statement Report",
    };

    downloadFinancialReportPDF({
      businessName: data.business.businessName,
      reportTitle: titleMap[reportType],
      dateRangeLabel: `${fromDate} to ${toDate}`,
      columns: ["Date", "Receipt #", "Customer", "Loan #", "Type", "Interest", "Principal", "Total"],
      rows: data.ledgerRows.map((r) => [
        r.paymentDate,
        r.receiptNumber,
        r.customerName,
        r.loanNumber,
        r.paymentType.toUpperCase(),
        `Rs. ${(r.interestAllocatedPaise / 100).toLocaleString("en-IN")}`,
        `Rs. ${(r.principalAllocatedPaise / 100).toLocaleString("en-IN")}`,
        `Rs. ${(r.amountPaise / 100).toLocaleString("en-IN")}`,
      ]),
      summaryLines: [
        { label: "Total Collected", valuePaise: data.totals.totalCollectedPaise },
        { label: "Interest Income", valuePaise: data.totals.totalInterestPaise },
        { label: "Principal Repaid", valuePaise: data.totals.totalPrincipalPaise },
        { label: "Fees Collected", valuePaise: data.totals.totalFeesPaise },
      ],
    });
  }, [data, fromDate, reportType, toDate]);

  const handleExportExcel = React.useCallback(async () => {
    const { downloadExcelReport } = await import("@/lib/exports/excel");
    if (reportType === "outstanding") {
      await downloadExcelReport({
        filename: `Outstanding_Report_${toDate}.xlsx`,
        sheetName: "Outstanding",
        title: `${data.business.businessName} - Outstanding Report (${toDate})`,
        columns: [
          { header: "Loan #", key: "loanNumber", width: 16 },
          { header: "Customer", key: "customerName", width: 22 },
          { header: "Phone", key: "phone", width: 15 },
          { header: "Issued (INR)", key: "issued", width: 15 },
          { header: "Outstanding Principal (INR)", key: "outstanding", width: 22 },
          { header: "Unpaid Interest (INR)", key: "unpaid", width: 20 },
          { header: "Rate", key: "rate", width: 14 },
          { header: "Next Due", key: "nextDue", width: 14 },
          { header: "Status", key: "status", width: 12 },
        ],
        rows: data.outstandingRows.map((r) => ({
          loanNumber: r.loanNumber,
          customerName: r.customerName,
          phone: r.customerPhone,
          issued: r.principalIssuedPaise / 100,
          outstanding: r.outstandingPrincipalPaise / 100,
          unpaid: r.unpaidInterestPaise / 100,
          rate: r.rateLabel,
          nextDue: r.nextDueDate,
          status: r.status.toUpperCase(),
        })),
      });
      return;
    }

    await downloadExcelReport({
      filename: `${reportType}_report_${fromDate}_to_${toDate}.xlsx`,
      sheetName: "Ledger Report",
      title: `${data.business.businessName} - ${reportType.replace("_", " ").toUpperCase()} (${fromDate} to ${toDate})`,
      columns: [
        { header: "Date", key: "date", width: 14 },
        { header: "Receipt #", key: "receipt", width: 20 },
        { header: "Customer", key: "customer", width: 22 },
        { header: "Loan #", key: "loan", width: 16 },
        { header: "Type", key: "type", width: 14 },
        { header: "Interest (INR)", key: "interest", width: 15 },
        { header: "Principal (INR)", key: "principal", width: 15 },
        { header: "Total (INR)", key: "total", width: 15 },
        { header: "Mode", key: "method", width: 14 },
        { header: "Notes", key: "notes", width: 28 },
      ],
      rows: data.ledgerRows.map((r) => ({
        date: r.paymentDate,
        receipt: r.receiptNumber,
        customer: r.customerName,
        loan: r.loanNumber,
        type: r.paymentType.toUpperCase(),
        interest: r.interestAllocatedPaise / 100,
        principal: r.principalAllocatedPaise / 100,
        total: r.amountPaise / 100,
        method: r.method.toUpperCase(),
        notes: r.notes || "—",
      })),
    });
  }, [data, fromDate, reportType, toDate]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Reports</h1>
          <p className="text-sm text-slate-500">
            Ledger-reconciled financial statements, interest income, and PDF / Excel exports
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isFetching && (
            <span className="text-xs text-emerald-700 font-medium">Updating...</span>
          )}
          <Button variant="outline" onClick={handleExportExcel}>
            <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
            Export Excel
          </Button>
          <Button onClick={handleExportPDF}>
            <Download className="h-4 w-4" />
            Download PDF
          </Button>
        </div>
      </div>

      {/* Report Type Selector Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {REPORT_CARDS.map((rc) => {
          const Icon = rc.icon;
          const active = reportType === rc.id;
          return (
            <button
              key={rc.id}
              type="button"
              onClick={() => {
                setReportType(rc.id);
                applyFilters(rc.id);
              }}
              className={cn(
                "flex items-center gap-3 rounded-xl border p-4 text-left transition cursor-pointer",
                active
                  ? "border-emerald-600 bg-emerald-50/70 shadow-sm"
                  : "border-slate-200 bg-white hover:border-emerald-200"
              )}
            >
              <div
                className={cn(
                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg",
                  active ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600"
                )}
              >
                <Icon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">{rc.label}</p>
                <p className="text-xs text-slate-500">{rc.desc}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Filter Bar */}
      <Card>
        <CardContent className="flex flex-wrap items-end gap-4">
          <div className="w-44">
            <Label htmlFor="rep-from">From Date</Label>
            <Input
              id="rep-from"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>
          <div className="w-44">
            <Label htmlFor="rep-to">To Date</Label>
            <Input
              id="rep-to"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
          <div className="w-60">
            <Label htmlFor="rep-cust">Customer (Optional)</Label>
            <Select
              id="rep-cust"
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
            >
              <option value="">All Customers</option>
              {data.customersList.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.phone})
                </option>
              ))}
            </Select>
          </div>
          <Button onClick={() => applyFilters()}>Generate Report</Button>
        </CardContent>
      </Card>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent>
            <p className="text-xs text-slate-500">Total Net Collected</p>
            <p className="text-xl font-bold text-slate-900 mt-1">
              {formatINR(data.totals.totalCollectedPaise)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-slate-500">Interest Income</p>
            <p className="text-xl font-bold text-emerald-700 mt-1">
              {formatINR(data.totals.totalInterestPaise)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-slate-500">Principal Repaid</p>
            <p className="text-xl font-bold text-blue-700 mt-1">
              {formatINR(data.totals.totalPrincipalPaise)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-slate-500">Active Outstanding Portfolio</p>
            <p className="text-xl font-bold text-slate-900 mt-1">
              {formatINR(
                data.outstandingRows.reduce(
                  (s, r) => s + r.outstandingPrincipalPaise,
                  0
                )
              )}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Chart */}
      {reportType !== "outstanding" && data.dailySeries.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Daily Collection Trend</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.dailySeries}>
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
      )}

      {/* Report Data Table */}
      {reportType === "outstanding" ? (
        <Card>
          <CardHeader>
            <CardTitle>
              Outstanding Principal &amp; Unpaid Interest ({data.outstandingRows.length})
            </CardTitle>
          </CardHeader>
          <Table>
            <thead>
              <tr>
                <Th>Loan #</Th>
                <Th>Customer</Th>
                <Th>Issued</Th>
                <Th>Outstanding Principal</Th>
                <Th>Interest Paid</Th>
                <Th>Accrued Unpaid Interest</Th>
                <Th>Rate</Th>
                <Th>Next Due</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {data.outstandingRows.length === 0 ? (
                <tr>
                  <Td colSpan={9} className="py-8 text-center text-slate-500">
                    No active or overdue loans found.
                  </Td>
                </tr>
              ) : (
                data.outstandingRows.map((r) => (
                  <tr key={r.loanId}>
                    <Td className="font-mono text-xs font-semibold">{r.loanNumber}</Td>
                    <Td className="font-medium text-slate-900">{r.customerName}</Td>
                    <Td className="tabular-nums">{formatINR(r.principalIssuedPaise)}</Td>
                    <Td className="font-semibold tabular-nums">
                      {formatINR(r.outstandingPrincipalPaise)}
                    </Td>
                    <Td className="tabular-nums text-emerald-700">
                      {formatINR(r.interestPaidPaise)}
                    </Td>
                    <Td className="tabular-nums text-amber-700 font-semibold">
                      {formatINR(r.unpaidInterestPaise)}
                    </Td>
                    <Td className="text-xs">{r.rateLabel}</Td>
                    <Td className="text-xs">{r.nextDueDate}</Td>
                    <Td>
                      <Badge variant={r.status === "overdue" ? "danger" : "success"}>
                        {r.status.toUpperCase()}
                      </Badge>
                    </Td>
                  </tr>
                ))
              )}
            </tbody>
          </Table>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>
              Reconciled Ledger Transactions ({data.ledgerRows.length})
            </CardTitle>
          </CardHeader>
          <Table>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>Receipt #</Th>
                <Th>Customer</Th>
                <Th>Loan #</Th>
                <Th>Type</Th>
                <Th>Interest</Th>
                <Th>Principal</Th>
                <Th>Total</Th>
                <Th>Mode</Th>
              </tr>
            </thead>
            <tbody>
              {data.ledgerRows.length === 0 ? (
                <tr>
                  <Td colSpan={9} className="py-8 text-center text-slate-500">
                    No ledger entries in the selected date range.
                  </Td>
                </tr>
              ) : (
                data.ledgerRows.map((r) => (
                  <tr key={r.id}>
                    <Td className="text-xs whitespace-nowrap">{r.paymentDate}</Td>
                    <Td className="font-mono text-xs">{r.receiptNumber}</Td>
                    <Td className="font-medium text-slate-900">{r.customerName}</Td>
                    <Td className="font-mono text-xs">{r.loanNumber}</Td>
                    <Td>
                      <Badge variant={r.entryKind === "reversal" ? "danger" : "success"}>
                        {r.paymentType.toUpperCase()}
                      </Badge>
                    </Td>
                    <Td className="tabular-nums text-xs">{formatINR(r.interestAllocatedPaise)}</Td>
                    <Td className="tabular-nums text-xs">{formatINR(r.principalAllocatedPaise)}</Td>
                    <Td className="font-semibold tabular-nums">{formatINR(r.amountPaise)}</Td>
                    <Td className="text-xs uppercase">{r.method.replace("_", " ")}</Td>
                  </tr>
                ))
              )}
            </tbody>
          </Table>
        </Card>
      )}
    </div>
  );
}
