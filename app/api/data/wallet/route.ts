import { NextResponse, type NextRequest } from "next/server";
import { getWalletData } from "@/actions/wallet";

export async function GET(request: NextRequest) {
  try {
    const type = request.nextUrl.searchParams.get("type") || undefined;
    const search = request.nextUrl.searchParams.get("q") || undefined;
    const data = await getWalletData({ type, search });
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load wallet";
    const status = message.startsWith("Unauthorized")
      ? 401
      : message.startsWith("Forbidden")
        ? 403
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
