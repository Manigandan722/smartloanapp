"use server";

import { revalidatePath } from "next/cache";
import { connectDB } from "@/lib/mongodb";
import { requirePermission } from "@/lib/auth";
import { Reminder } from "@/models/Reminder";
import { Loan } from "@/models/Loan";
import { Customer } from "@/models/Customer";
import { syncLoanReminders } from "@/lib/reminders-sync";
import { updateReminderStatusSchema, type UpdateReminderStatusInput } from "@/schemas/reminder";
import { getBusinessSettings } from "@/lib/settings-helper";
import { diffDaysUTC, parseBusinessDateUTC, toBusinessDateKey } from "@/lib/timezone";
import { recordAuditLog } from "@/lib/audit";

export async function listReminders() {
  await requirePermission("reminders:view");
  await connectDB();

  const settings = await getBusinessSettings();
  const timeZone = settings.timezone || "Asia/Kolkata";
  const todayKey = toBusinessDateKey(new Date(), timeZone);
  const todayUTC = parseBusinessDateUTC(todayKey, timeZone);

  const reminders = await Reminder.find({})
    .select(
      "loanId customerId dueDate expectedAmountPaise channel status message sentAt sentBy"
    )
    .sort({ dueDate: 1, createdAt: -1 })
    .lean();

  if (reminders.length === 0) return [];

  const loanIds = [...new Set(reminders.map((r) => r.loanId))];
  const customerIds = [...new Set(reminders.map((r) => r.customerId))];

  const [loans, customers] = await Promise.all([
    Loan.find({ _id: { $in: loanIds } }).select("loanNumber").lean(),
    Customer.find({ _id: { $in: customerIds } }).select("name phone").lean(),
  ]);

  const loanMap = new Map(loans.map((l) => [String(l._id), l]));
  const custMap = new Map(customers.map((c) => [String(c._id), c]));

  return reminders.map((r) => {
    const loan = loanMap.get(String(r.loanId));
    const cust = custMap.get(String(r.customerId));
    const dueUTC = parseBusinessDateUTC(r.dueDate, timeZone);
    const daysLeft = diffDaysUTC(todayUTC, dueUTC);

    return {
      id: String(r._id),
      loanId: String(r.loanId),
      loanNumber: loan?.loanNumber || "—",
      customerId: String(r.customerId),
      customerName: cust?.name || "Unknown",
      customerPhone: cust?.phone || "",
      dueDate: toBusinessDateKey(r.dueDate, timeZone),
      daysLeft,
      expectedAmountPaise: r.expectedAmountPaise,
      channel: r.channel,
      status: r.status,
      message: r.message,
      sentAt: r.sentAt ? r.sentAt.toISOString() : null,
      sentBy: r.sentBy || "",
    };
  });
}

export async function runReminderSyncAction() {
  const actor = await requirePermission("reminders:manage");
  const summary = await syncLoanReminders();

  await recordAuditLog({
    actor,
    action: "REMINDERS_SYNCED",
    entityType: "reminder",
    entityId: "batch",
    summary: `Synced reminders across ${summary.processedLoans} active/overdue loans (${summary.upsertedReminders} created)`,
  });

  revalidatePath("/reminders");
  revalidatePath("/dashboard");
  return { ok: true as const, ...summary };
}

export async function updateReminderStatusAction(input: UpdateReminderStatusInput) {
  const actor = await requirePermission("reminders:manage");
  const parsed = updateReminderStatusSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || "Invalid request" };
  }

  await connectDB();
  const reminder = await Reminder.findById(parsed.data.reminderId);
  if (!reminder) {
    return { ok: false as const, error: "Reminder not found" };
  }

  reminder.status = parsed.data.status;
  if (parsed.data.channel) {
    reminder.channel = parsed.data.channel;
  }
  if (parsed.data.status === "sent") {
    reminder.sentAt = new Date();
    reminder.sentBy = actor.name;
  }
  await reminder.save();

  await recordAuditLog({
    actor,
    action: "REMINDER_UPDATED",
    entityType: "reminder",
    entityId: String(reminder._id),
    summary: `Marked reminder as ${parsed.data.status}`,
  });

  revalidatePath("/reminders");
  revalidatePath("/dashboard");
  return { ok: true as const };
}
