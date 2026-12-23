import { NextResponse, type NextRequest } from "next/server";
import { getDashboardData } from "@/actions/reports";

export async function GET(request: NextRequest) {
  try {
    const periodParam = request.nextUrl.searchParams.get("period");
    const period =
      periodParam === "this_year" || periodParam === "all_time"
        ? periodParam
        : "this_month";
    const data = await getDashboardData(period);
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load dashboard";
    const status = message.startsWith("Unauthorized")
      ? 401
      : message.startsWith("Forbidden")
        ? 403
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
