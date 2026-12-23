import { NextResponse, type NextRequest } from "next/server";
import { getReportData } from "@/actions/reports";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const typeParam = sp.get("type");
    const reportType =
      typeParam === "interest_income" ||
      typeParam === "outstanding" ||
      typeParam === "customer_statement"
        ? typeParam
        : "collection";

    const fromDate = sp.get("from") || "";
    const toDate = sp.get("to") || "";
    const customerId = sp.get("customerId") || undefined;

    if (!fromDate || !toDate) {
      return NextResponse.json(
        { error: "from and to date query parameters are required" },
        { status: 400 }
      );
    }

    const data = await getReportData({
      reportType,
      fromDate,
      toDate,
      customerId,
    });
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate report";
    const status = message.startsWith("Unauthorized")
      ? 401
      : message.startsWith("Forbidden")
        ? 403
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
