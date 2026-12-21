import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatINR } from "@/lib/calculations/money";

function pdfCurrency(paise: number): string {
  const rupees = Math.round(paise) / 100;
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: paise % 100 !== 0 ? 2 : 0,
    maximumFractionDigits: paise % 100 !== 0 ? 2 : 0,
  }).format(rupees);
  return `Rs. ${formatted}`;
}

export function downloadPaymentReceiptPDF(params: {
  businessName: string;
  businessAddress: string;
  businessPhone: string;
  receiptNumber: string;
  paymentDate: string;
  customerName: string;
  customerPhone: string;
  loanNumber: string;
  paymentType: string;
  method: string;
  reference: string;
  amountPaise: number;
  principalAllocatedPaise: number;
  interestAllocatedPaise: number;
  feeAllocatedPaise: number;
  notes: string;
  recordedBy: string;
}) {
  const doc = new jsPDF({ unit: "pt", format: "a5", orientation: "landscape" });

  // Emerald header bar
  doc.setFillColor(6, 78, 59);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 68, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text(params.businessName, 28, 30);
  doc.setFontSize(9);
  doc.text(`${params.businessAddress}  |  ${params.businessPhone}`, 28, 48);

  doc.setFontSize(12);
  doc.text("PAYMENT RECEIPT", doc.internal.pageSize.getWidth() - 28, 30, { align: "right" });
  doc.setFontSize(10);
  doc.text(params.receiptNumber, doc.internal.pageSize.getWidth() - 28, 48, { align: "right" });

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(`Customer: ${params.customerName} (${params.customerPhone})`, 28, 96);
  doc.text(`Loan Number: ${params.loanNumber}`, 28, 114);
  doc.text(`Payment Date: ${params.paymentDate}`, 360, 96);
  doc.text(`Mode: ${params.method.toUpperCase()} ${params.reference ? `(${params.reference})` : ""}`, 360, 114);

  autoTable(doc, {
    startY: 132,
    head: [["Component", "Type", "Amount"]],
    body: [
      ["Interest Allocation", params.paymentType.toUpperCase(), pdfCurrency(params.interestAllocatedPaise)],
      ["Principal Allocation", params.paymentType.toUpperCase(), pdfCurrency(params.principalAllocatedPaise)],
      ["Agreed Fees", params.paymentType.toUpperCase(), pdfCurrency(params.feeAllocatedPaise)],
      ["Total Paid", "", pdfCurrency(params.amountPaise)],
    ],
    theme: "grid",
    headStyles: { fillColor: [22, 163, 74], textColor: 255 },
    styles: { fontSize: 10 },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 260;
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  if (params.notes) {
    doc.text(`Notes: ${params.notes}`, 28, finalY + 22);
  }
  doc.text(`Recorded by: ${params.recordedBy}`, 28, finalY + 42);
  doc.text("System-generated ledger receipt.", doc.internal.pageSize.getWidth() - 28, finalY + 42, {
    align: "right",
  });

  doc.save(`${params.receiptNumber}.pdf`);
}

export function downloadCustomerStatementPDF(params: {
  businessName: string;
  businessAddress: string;
  businessPhone: string;
  customerName: string;
  customerPhone: string;
  customerCode: string;
  summary: {
    totalIssuedPaise: number;
    totalPrincipalPaidPaise: number;
    totalInterestPaidPaise: number;
    totalOutstandingPaise: number;
  };
  loans: Array<{
    loanNumber: string;
    principalPaise: number;
    outstandingPrincipalPaise: number;
    ratePercent: number;
    ratePeriod: string;
    startDate: string;
    status: string;
  }>;
  payments: Array<{
    paymentDate: string;
    receiptNumber: string;
    loanNumber: string;
    paymentType: string;
    amountPaise: number;
    method: string;
    notes: string;
  }>;
}) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const width = doc.internal.pageSize.getWidth();

  doc.setFillColor(6, 78, 59);
  doc.rect(0, 0, width, 66, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text(params.businessName, 32, 30);
  doc.setFontSize(9);
  doc.text(`${params.businessAddress} | ${params.businessPhone}`, 32, 48);
  doc.setFontSize(13);
  doc.text("CUSTOMER STATEMENT", width - 32, 36, { align: "right" });

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.text(`Customer: ${params.customerName} (${params.customerCode})`, 32, 92);
  doc.text(`Mobile: ${params.customerPhone}`, 32, 108);

  doc.text(`Total Issued: ${pdfCurrency(params.summary.totalIssuedPaise)}`, 330, 92);
  doc.text(`Principal Paid: ${pdfCurrency(params.summary.totalPrincipalPaidPaise)}`, 330, 108);
  doc.text(`Interest Paid: ${pdfCurrency(params.summary.totalInterestPaidPaise)}`, 330, 124);
  doc.text(`Outstanding Principal: ${pdfCurrency(params.summary.totalOutstandingPaise)}`, 330, 140);

  autoTable(doc, {
    startY: 162,
    head: [["Loan #", "Issued", "Outstanding", "Rate", "Start Date", "Status"]],
    body: params.loans.map((l) => [
      l.loanNumber,
      pdfCurrency(l.principalPaise),
      pdfCurrency(l.outstandingPrincipalPaise),
      `${l.ratePercent}% ${l.ratePeriod === "per_month" ? "/ mo" : "/ yr"}`,
      l.startDate.slice(0, 10),
      l.status.toUpperCase(),
    ]),
    headStyles: { fillColor: [6, 78, 59], textColor: 255 },
    styles: { fontSize: 9 },
  });

  const nextY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 260;

  autoTable(doc, {
    startY: nextY + 20,
    head: [["Date", "Receipt #", "Loan #", "Type", "Amount", "Mode", "Remarks"]],
    body: params.payments.map((p) => [
      p.paymentDate.slice(0, 10),
      p.receiptNumber,
      p.loanNumber,
      p.paymentType.toUpperCase(),
      pdfCurrency(p.amountPaise),
      p.method.toUpperCase(),
      p.notes || "—",
    ]),
    headStyles: { fillColor: [22, 163, 74], textColor: 255 },
    styles: { fontSize: 8.5 },
  });

  doc.save(`${params.customerName.replace(/\s+/g, "_")}_Statement.pdf`);
}

export function downloadFinancialReportPDF(params: {
  businessName: string;
  reportTitle: string;
  dateRangeLabel: string;
  columns: string[];
  rows: string[][];
  summaryLines: Array<{ label: string; valuePaise: number }>;
}) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const width = doc.internal.pageSize.getWidth();

  doc.setFillColor(6, 78, 59);
  doc.rect(0, 0, width, 64, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text(params.businessName, 32, 28);
  doc.setFontSize(10);
  doc.text(`${params.reportTitle} (${params.dateRangeLabel})`, 32, 46);

  let y = 88;
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  params.summaryLines.forEach((line, idx) => {
    const x = idx % 2 === 0 ? 32 : 300;
    if (idx > 0 && idx % 2 === 0) y += 18;
    doc.text(`${line.label}: ${formatINR(line.valuePaise).replace("₹", "Rs. ")}`, x, y);
  });

  autoTable(doc, {
    startY: y + 24,
    head: [params.columns],
    body: params.rows,
    headStyles: { fillColor: [6, 78, 59], textColor: 255 },
    styles: { fontSize: 8.5 },
  });

  doc.save(`${params.reportTitle.replace(/\s+/g, "_")}.pdf`);
}
