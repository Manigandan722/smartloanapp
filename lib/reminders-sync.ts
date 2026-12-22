import { connectDB } from "@/lib/mongodb";
import { Loan } from "@/models/Loan";
import { Payment } from "@/models/Payment";
import { Reminder } from "@/models/Reminder";
import { Customer } from "@/models/Customer";
import { getBusinessSettings } from "@/lib/settings-helper";
import { formatINR } from "@/lib/calculations/money";
import { generateInterestSchedule } from "@/lib/calculations/interest";
import {
  diffDaysUTC,
  formatBusinessDate,
  parseBusinessDateUTC,
  toBusinessDateKey,
} from "@/lib/timezone";
import type { ReminderStatus } from "@/types";

/**
 * Synchronizes due/overdue/upcoming reminders from active & overdue loans
 * against the business timezone and configured reminder lead times.
 * Called by /api/cron/reminders and manual "Sync Reminders" triggers.
 */
export async function syncLoanReminders(): Promise<{
  processedLoans: number;
  upsertedReminders: number;
  overdueCount: number;
  dueTodayCount: number;
}> {
  await connectDB();
  const settings = await getBusinessSettings();
  const timeZone = settings.timezone || "Asia/Kolkata";
  const todayKey = toBusinessDateKey(new Date(), timeZone);
  const todayUTC = parseBusinessDateUTC(todayKey, timeZone);

  const loans = await Loan.find({ status: { $in: ["active", "overdue"] } }).lean();
  const customerIds = [...new Set(loans.map((l) => String(l.customerId)))];
  const customers = await Customer.find({ _id: { $in: customerIds } }).lean();
  const customerMap = new Map(customers.map((c) => [String(c._id), c]));

  let upsertedReminders = 0;
  let overdueCount = 0;
  let dueTodayCount = 0;

  for (const loan of loans) {
    const entries = await Payment.find({ loanId: loan._id })
      .sort({ paymentDate: 1, createdAt: 1 })
      .lean();

    const schedule = generateInterestSchedule({
      loan: {
        principalPaise: loan.principalPaise,
        ratePercent: loan.ratePercent,
        ratePeriod: loan.ratePeriod,
        collectionFrequency: loan.collectionFrequency,
        interestMethod: loan.interestMethod,
        dayCountConvention: loan.dayCountConvention,
        roundingMode: loan.roundingMode,
        gracePeriodDays: loan.gracePeriodDays,
        allocationOrder: loan.allocationOrder,
        earlySettlementRule: loan.earlySettlementRule,
        startDate: loan.startDate,
        tenurePeriods: loan.tenurePeriods,
        settledAt: loan.settledAt,
      },
      entries: entries.map((e) => ({
        _id: String(e._id),
        entryKind: e.entryKind,
        paymentType: e.paymentType,
        amountPaise: e.amountPaise,
        principalAllocatedPaise: e.principalAllocatedPaise,
        interestAllocatedPaise: e.interestAllocatedPaise,
        feeAllocatedPaise: e.feeAllocatedPaise,
        creditAppliedPaise: e.creditAppliedPaise,
        paymentDate: e.paymentDate,
      })),
      asOfDate: todayKey,
      timeZone,
    });

    const unpaidPeriods = schedule.filter(
      (p) => p.unpaidInterestPaise > 0 || p.unpaidPrincipalPaise > 0
    );
    const hasOverdue = unpaidPeriods.some((p) => p.status === "overdue");
    const firstUnpaid = unpaidPeriods[0];
    const firstUnpaidAmountPaise = firstUnpaid
      ? firstUnpaid.unpaidInterestPaise + firstUnpaid.unpaidPrincipalPaise
      : 0;

    // Keep Loan status/nextDueDate synced cleanly
    if (firstUnpaid) {
      const nextDueUTC = parseBusinessDateUTC(firstUnpaid.dueDate, timeZone);
      const nextStatus = hasOverdue ? "overdue" : "active";
      if (
        loan.status !== nextStatus ||
        toBusinessDateKey(loan.nextDueDate, timeZone) !== firstUnpaid.dueDate
      ) {
        await Loan.updateOne(
          { _id: loan._id },
          { $set: { status: nextStatus, nextDueDate: nextDueUTC } }
        );
      }
    }

    if (!firstUnpaid) {
      // Mark any pending reminders for this loan as paid
      await Reminder.updateMany(
        { loanId: loan._id, status: { $in: ["scheduled", "due", "overdue", "sent"] } },
        { $set: { status: "paid" } }
      );
      continue;
    }

    const customer = customerMap.get(String(loan.customerId));
    const dueUTC = parseBusinessDateUTC(firstUnpaid.dueDate, timeZone);
    const daysLeft = diffDaysUTC(todayUTC, dueUTC);

    let targetStatus: ReminderStatus = "scheduled";
    if (daysLeft < 0) {
      targetStatus = "overdue";
      overdueCount += 1;
    } else if (daysLeft === 0) {
      targetStatus = "due";
      dueTodayCount += 1;
    }

    const leadDaysToUse =
      daysLeft <= 0
        ? 0
        : settings.reminderLeadDays.find((d) => daysLeft <= d) ?? Math.max(...settings.reminderLeadDays, 7);

    const template = settings.whatsappMessageTemplate;
    const message = template
      .replace(/\{\{customerName\}\}/g, customer?.name ?? "Customer")
      .replace(/\{\{businessName\}\}/g, settings.businessName)
      .replace(/\{\{loanNumber\}\}/g, loan.loanNumber)
      .replace(/\{\{amount\}\}/g, formatINR(firstUnpaidAmountPaise))
      .replace(/\{\{dueDate\}\}/g, formatBusinessDate(dueUTC, timeZone));

    const existing = await Reminder.findOne({
      loanId: loan._id,
      dueDate: dueUTC,
      leadDays: leadDaysToUse,
    });

    if (!existing) {
      await Reminder.create({
        loanId: loan._id,
        customerId: loan.customerId,
        dueDate: dueUTC,
        expectedAmountPaise: firstUnpaidAmountPaise,
        channel: "in_app",
        status: targetStatus,
        leadDays: leadDaysToUse,
        message,
      });
      upsertedReminders += 1;
    } else if (!["sent", "acknowledged", "paid", "dismissed"].includes(existing.status)) {
      existing.status = targetStatus;
      existing.expectedAmountPaise = firstUnpaidAmountPaise;
      existing.message = message;
      await existing.save();
    }
  }

  return {
    processedLoans: loans.length,
    upsertedReminders,
    overdueCount,
    dueTodayCount,
  };
}
