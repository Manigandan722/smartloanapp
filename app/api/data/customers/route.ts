import { NextResponse, type NextRequest } from "next/server";
import { listCustomers } from "@/actions/customers";

export async function GET(request: NextRequest) {
  try {
    const q = request.nextUrl.searchParams.get("q") || undefined;
    const data = await listCustomers(q);
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load customers";
    const status = message.startsWith("Unauthorized")
      ? 401
      : message.startsWith("Forbidden")
        ? 403
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
