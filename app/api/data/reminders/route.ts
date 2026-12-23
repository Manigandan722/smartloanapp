import { NextResponse } from "next/server";
import { listReminders } from "@/actions/reminders";

export async function GET() {
  try {
    const data = await listReminders();
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load reminders";
    const status = message.startsWith("Unauthorized")
      ? 401
      : message.startsWith("Forbidden")
        ? 403
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
