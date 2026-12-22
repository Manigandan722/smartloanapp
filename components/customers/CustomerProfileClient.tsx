"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Download,
  FileSpreadsheet,
  Phone,
  MapPin,
  Plus,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th } from "@/components/ui/table";
import { formatINR } from "@/lib/calculations/money";

interface ProfileData {
  business: {
    businessName: string;
    businessAddress: string;
    businessPhone: string;
  };
  customer: {
    id: string;
    customerCode: string;
    name: string;
    phone: string;
    alternatePhone: string;
    address: string;
    occupation: string;
    referenceName: string;
    notes: string;
    status: string;
  };
  summary: {
    totalIssuedPaise: number;
    totalOutstandingPaise: number;
    totalPrincipalPaidPaise: number;
    totalInterestPaidPaise: number;
    totalUnpaidInterestPaise: number;
  };
  loans: Array<{
    id: string;
    loanNumber: string;
    principalPaise: number;
    documentFeePaise?: number;
    depositAmountPaise?: number;
    netDisbursedPaise?: number;
    outstandingPrincipalPaise: number;
    totalPrincipalPaidPaise: number;
    totalInterestPaidPaise: number;
    unpaidInterestPaise: number;
    ratePercent: number;
    ratePeriod: string;
    collectionFrequency: string;
    interestMethod: string;
    startDate: string;
    nextDueDate: string;
    status: string;
  }>;
  payments: Array<{
    id: string;
    receiptNumber: string;
    loanId: string;
    loanNumber: string;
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
    createdByName: string;
  }>;
}

export function CustomerProfileClient({ data }: { data: ProfileData }) {
  const handleDownloadPDF = async () => {
    const { downloadCustomerStatementPDF } = await import("@/lib/exports/pdf");
    downloadCustomerStatementPDF({
      businessName: data.business.businessName,
      businessAddress: data.business.businessAddress,
      businessPhone: data.business.businessPhone,
      customerName: data.customer.name,
      customerPhone: data.customer.phone,
      customerCode: data.customer.customerCode,
      summary: data.summary,
      loans: data.loans,
      payments: data.payments,
    });
  };

  const handleDownloadExcel = async () => {
    const { downloadExcelReport } = await import("@/lib/exports/excel");
    await downloadExcelReport({
      filename: `${data.customer.name.replace(/\s+/g, "_")}_Statement.xlsx`,
      sheetName: "Statement",
      title: `${data.business.businessName} - Customer Statement (${data.customer.name})`,
      columns: [
        { header: "Date", key: "date", width: 14 },
        { header: "Receipt #", key: "receipt", width: 20 },
        { header: "Loan #", key: "loan", width: 16 },
        { header: "Type", key: "type", width: 14 },
        { header: "Amount (INR)", key: "amount", width: 16 },
        { header: "Principal (INR)", key: "principal", width: 16 },
        { header: "Interest (INR)", key: "interest", width: 16 },
        { header: "Mode", key: "method", width: 14 },
        { header: "Remarks", key: "notes", width: 28 },
      ],
      rows: data.payments.map((p) => ({
        date: p.paymentDate.slice(0, 10),
        receipt: p.receiptNumber,
        loan: p.loanNumber,
        type: p.paymentType.toUpperCase(),
        amount: p.amountPaise / 100,
        principal: p.principalAllocatedPaise / 100,
        interest: p.interestAllocatedPaise / 100,
        method: p.method.toUpperCase(),
        notes: p.notes || "—",
      })),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <Link href="/customers">
            <Button variant="outline" size="icon" aria-label="Back to customers">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold text-slate-900">{data.customer.name}</h1>
              <Badge variant="neutral">{data.customer.customerCode}</Badge>
            </div>
            <p className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <Phone className="h-3.5 w-3.5" /> {data.customer.phone}
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" /> {data.customer.address}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={handleDownloadExcel}>
            <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
            Excel
          </Button>
          <Button variant="secondary" onClick={handleDownloadPDF}>
            <Download className="h-4 w-4" />
            Download PDF
          </Button>
          <Link href={`/loans?new=1&customerId=${data.customer.id}`}>
            <Button>
              <Plus className="h-4 w-4" />
              Issue Loan
            </Button>
          </Link>
        </div>
      </div>

      {/* Statement Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <Card>
          <CardContent>
            <p className="text-xs text-slate-500">Total Principal Issued</p>
            <p className="text-lg font-bold text-slate-900 mt-1">
              {formatINR(data.summary.totalIssuedPaise)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-slate-500">Principal Paid</p>
            <p className="text-lg font-bold text-emerald-700 mt-1">
              {formatINR(data.summary.totalPrincipalPaidPaise)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-slate-500">Interest Paid</p>
            <p className="text-lg font-bold text-emerald-700 mt-1">
              {formatINR(data.summary.totalInterestPaidPaise)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-slate-500">Outstanding Principal</p>
            <p className="text-lg font-bold text-slate-900 mt-1">
              {formatINR(data.summary.totalOutstandingPaise)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-slate-500">Accrued Unpaid Interest</p>
            <p className="text-lg font-bold text-amber-700 mt-1">
              {formatINR(data.summary.totalUnpaidInterestPaise)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Customer Loans */}
      <Card>
        <CardHeader>
          <CardTitle>Customer Loans ({data.loans.length})</CardTitle>
        </CardHeader>
        <Table>
          <thead>
            <tr>
              <Th>Loan #</Th>
              <Th>Principal</Th>
              <Th>Outstanding</Th>
              <Th>Rate &amp; Method</Th>
              <Th>Start Date</Th>
              <Th>Next Due</Th>
              <Th>Status</Th>
              <Th className="text-right">Action</Th>
            </tr>
          </thead>
          <tbody>
            {data.loans.length === 0 ? (
              <tr>
                <Td colSpan={8} className="py-8 text-center text-slate-500">
                  No loans issued for this customer yet.
                </Td>
              </tr>
            ) : (
              data.loans.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/70">
                  <Td className="font-mono text-xs font-semibold text-slate-900">
                    {l.loanNumber}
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
                    <span className="font-semibold">
                      {l.ratePercent}% {l.ratePeriod === "per_month" ? "per month" : "per year"}
                    </span>
                    <span className="block text-slate-500">
                      {l.interestMethod === "simple_reducing" ? "Reducing" : "Original"} &middot;{" "}
                      {l.collectionFrequency}
                    </span>
                  </Td>
                  <Td className="text-xs">{l.startDate.slice(0, 10)}</Td>
                  <Td className="text-xs">{l.nextDueDate.slice(0, 10)}</Td>
                  <Td>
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
                  </Td>
                  <Td className="text-right">
                    <Link href={`/loans/${l.id}`}>
                      <Button variant="outline" size="sm">
                        Manage Loan
                      </Button>
                    </Link>
                  </Td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
      </Card>

      {/* Customer Payment Statement */}
      <Card>
        <CardHeader>
          <CardTitle>Customer Payment Statement ({data.payments.length})</CardTitle>
        </CardHeader>
        <Table>
          <thead>
            <tr>
              <Th>Date</Th>
              <Th>Receipt #</Th>
              <Th>Loan #</Th>
              <Th>Type</Th>
              <Th>Amount</Th>
              <Th>Allocation</Th>
              <Th>Mode</Th>
              <Th>Remarks</Th>
            </tr>
          </thead>
          <tbody>
            {data.payments.length === 0 ? (
              <tr>
                <Td colSpan={8} className="py-8 text-center text-slate-500">
                  No payment transactions recorded yet.
                </Td>
              </tr>
            ) : (
              data.payments.map((p) => (
                <tr key={p.id}>
                  <Td className="text-xs whitespace-nowrap">{p.paymentDate.slice(0, 10)}</Td>
                  <Td className="font-mono text-xs">{p.receiptNumber}</Td>
                  <Td className="font-mono text-xs">{p.loanNumber}</Td>
                  <Td>
                    <Badge
                      variant={
                        p.entryKind === "reversal"
                          ? "danger"
                          : p.paymentType === "interest"
                            ? "success"
                            : "info"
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
                  <Td className="text-xs text-slate-600">
                    Int: {formatINR(p.interestAllocatedPaise)} &middot; Prin:{" "}
                    {formatINR(p.principalAllocatedPaise)}
                  </Td>
                  <Td className="text-xs uppercase">{p.method.replace("_", " ")}</Td>
                  <Td className="text-xs text-slate-500 max-w-[220px] truncate">
                    {p.notes || "—"}
                  </Td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
