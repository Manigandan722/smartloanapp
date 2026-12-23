import { NextResponse } from "next/server";
import { listUsers } from "@/actions/users";

export async function GET() {
  try {
    const data = await listUsers();
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load users";
    const status = message.startsWith("Unauthorized")
      ? 401
      : message.startsWith("Forbidden")
        ? 403
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
