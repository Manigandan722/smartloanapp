"use server";

import { revalidatePath } from "next/cache";
import { connectDB } from "@/lib/mongodb";
import { requirePermission } from "@/lib/auth";
import { Settings } from "@/models/Settings";
import { AuditLog } from "@/models/AuditLog";
import { settingsSchema, type SettingsInput } from "@/schemas/settings";
import { recordAuditLog } from "@/lib/audit";
import { getBusinessSettings, invalidateSettingsCache } from "@/lib/settings-helper";

export async function getSettingsPageData() {
  await requirePermission("settings:manage");
  await connectDB();
  const settings = await getBusinessSettings();
  const auditLogs = await AuditLog.find({}).sort({ createdAt: -1 }).limit(30).lean();

  return {
    settings: {
      businessName: settings.businessName,
      businessAddress: settings.businessAddress,
      businessPhone: settings.businessPhone,
      businessEmail: settings.businessEmail,
      registrationNote: settings.registrationNote,
      timezone: settings.timezone,
      receiptPrefix: settings.receiptPrefix,
      defaultRatePeriod: settings.defaultRatePeriod,
      defaultCollectionFrequency: settings.defaultCollectionFrequency,
      defaultInterestMethod: settings.defaultInterestMethod,
      defaultDayCountConvention: settings.defaultDayCountConvention,
      defaultRoundingMode: settings.defaultRoundingMode,
      defaultGracePeriodDays: settings.defaultGracePeriodDays,
      defaultAllocationOrder: settings.defaultAllocationOrder,
      defaultEarlySettlementRule: settings.defaultEarlySettlementRule,
      reminderLeadDays: settings.reminderLeadDays,
      enableInAppReminders: settings.enableInAppReminders,
      enableBrowserNotifications: settings.enableBrowserNotifications,
      whatsappMessageTemplate: settings.whatsappMessageTemplate,
    },
    auditLogs: auditLogs.map((a) => ({
      id: String(a._id),
      actorName: a.actorName,
      actorEmail: a.actorEmail,
      action: a.action,
      entityType: a.entityType,
      entityId: a.entityId,
      summary: a.summary,
      createdAt: a.createdAt.toISOString(),
    })),
  };
}

export async function updateBusinessSettings(input: SettingsInput) {
  const actor = await requirePermission("settings:manage");
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || "Invalid settings" };
  }

  await connectDB();
  const sortedLeads = [...new Set(parsed.data.reminderLeadDays)].sort((a, b) => b - a);

  const doc = await Settings.findOneAndUpdate(
    { singletonKey: "default" },
    {
      ...parsed.data,
      reminderLeadDays: sortedLeads,
      updatedBy: actor.id,
    },
    { new: true, upsert: true }
  );

  invalidateSettingsCache();

  await recordAuditLog({
    actor,
    action: "SETTINGS_UPDATED",
    entityType: "settings",
    entityId: String(doc._id),
    summary: `Updated business settings (${doc.businessName}, ${doc.timezone})`,
  });

  revalidatePath("/settings");
  revalidatePath("/dashboard");
  revalidatePath("/loans");
  revalidatePath("/reminders");
  return { ok: true as const };
}
