"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Save, ShieldAlert, CheckCircle2, History } from "lucide-react";
import { useUpdateSettingsMutation } from "@/hooks/useLoanManagerQueries";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { Table, Td, Th } from "@/components/ui/table";
import { formatBusinessDateTime } from "@/lib/timezone";

interface SettingsPayload {
  settings: {
    businessName: string;
    businessAddress: string;
    businessPhone: string;
    businessEmail: string;
    registrationNote: string;
    timezone: string;
    receiptPrefix: string;
    defaultRatePeriod: "per_month" | "per_year";
    defaultCollectionFrequency: "monthly" | "yearly";
    defaultInterestMethod: "simple_original" | "simple_reducing" | "emi_reducing" | "emi_flat";
    defaultDayCountConvention: "30_360" | "actual_365" | "actual_actual";
    defaultRoundingMode: "nearest_rupee" | "exact_paise";
    defaultGracePeriodDays: number;
    defaultAllocationOrder: "fees_interest_principal" | "interest_first" | "principal_first";
    defaultEarlySettlementRule: "pro_rata_days" | "full_period" | "no_penalty";
    reminderLeadDays: number[];
    enableInAppReminders: boolean;
    enableBrowserNotifications: boolean;
    whatsappMessageTemplate: string;
  };
  auditLogs: Array<{
    id: string;
    actorName: string;
    actorEmail: string;
    action: string;
    entityType: string;
    entityId: string;
    summary: string;
    createdAt: string;
  }>;
}

export function SettingsClient({ data }: { data: SettingsPayload }) {
  const router = useRouter();
  const [form, setForm] = React.useState(data.settings);
  const [leadDaysText, setLeadDaysText] = React.useState(
    data.settings.reminderLeadDays.join(", ")
  );
  const [saving, setSaving] = React.useState(false);
  const [statusMsg, setStatusMsg] = React.useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const updateSettingsMutation = useUpdateSettingsMutation();

  const handleSubmit = React.useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setSaving(true);
      setStatusMsg(null);

      const parsedLeads = leadDaysText
        .split(",")
        .map((s) => Number.parseInt(s.trim(), 10))
        .filter((n) => !Number.isNaN(n) && n >= 0);

      const res = await updateSettingsMutation.mutateAsync({
        ...form,
        reminderLeadDays: parsedLeads.length > 0 ? parsedLeads : [7, 3, 1, 0],
      });
      setSaving(false);
      if (!res.ok) {
        setStatusMsg({ type: "err", text: res.error });
        return;
      }
      setStatusMsg({ type: "ok", text: "Business settings and defaults saved." });
      router.refresh();
    },
    [form, leadDaysText, router, updateSettingsMutation]
  );

  const requestBrowserPermission = React.useCallback(async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const perm = await Notification.requestPermission();
    setForm((prev) => ({ ...prev, enableBrowserNotifications: perm === "granted" }));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Settings</h1>
        <p className="text-sm text-slate-500">
          Business profile, timezone, default interest conventions, reminders, and audit log
        </p>
      </div>

      {/* Legal & Compliance Notice (Section 12) */}
      <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 flex items-start gap-3">
        <ShieldAlert className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="text-xs text-amber-950 leading-relaxed">
          <p className="font-bold">Legal &amp; Business Compliance Reminder</p>
          <p className="mt-0.5">
            Before using this software for real lending, verify applicable Tamil Nadu and
            Indian money-lending, interest-rate cap, licensing, KYC, privacy, tax, and
            record-retention requirements with a qualified local professional. Never impose
            automatic fees or interest unless those terms are lawful, disclosed, and agreed.
          </p>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs flex items-center gap-2 ${
            statusMsg.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg.text}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Business Details &amp; Localization</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="s-name">Business Name</Label>
              <Input
                id="s-name"
                value={form.businessName}
                onChange={(e) => setForm({ ...form, businessName: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="s-phone">Phone</Label>
              <Input
                id="s-phone"
                value={form.businessPhone}
                onChange={(e) => setForm({ ...form, businessPhone: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="s-email">Email</Label>
              <Input
                id="s-email"
                type="email"
                value={form.businessEmail}
                onChange={(e) => setForm({ ...form, businessEmail: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="s-tz">Business Timezone</Label>
                <Select
                  id="s-tz"
                  value={form.timezone}
                  onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                >
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="UTC">UTC</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="s-prefix">Receipt Prefix</Label>
                <Input
                  id="s-prefix"
                  value={form.receiptPrefix}
                  onChange={(e) => setForm({ ...form, receiptPrefix: e.target.value })}
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="s-addr">Business Address</Label>
              <Input
                id="s-addr"
                value={form.businessAddress}
                onChange={(e) => setForm({ ...form, businessAddress: e.target.value })}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Default Loan Calculation Conventions</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <Label>Default Rate Period</Label>
              <Select
                value={form.defaultRatePeriod}
                onChange={(e) =>
                  setForm({
                    ...form,
                    defaultRatePeriod: e.target.value as "per_month" | "per_year",
                  })
                }
              >
                <option value="per_month">Per Month</option>
                <option value="per_year">Per Year</option>
              </Select>
            </div>
            <div>
              <Label>Default Collection Frequency</Label>
              <Select
                value={form.defaultCollectionFrequency}
                onChange={(e) =>
                  setForm({
                    ...form,
                    defaultCollectionFrequency: e.target.value as "monthly" | "yearly",
                  })
                }
              >
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </Select>
            </div>
            <div>
              <Label>Default Interest Method</Label>
              <Select
                value={form.defaultInterestMethod}
                onChange={(e) =>
                  setForm({
                    ...form,
                    defaultInterestMethod: e.target.value as
                      | "simple_original"
                      | "simple_reducing"
                      | "emi_reducing"
                      | "emi_flat",
                  })
                }
              >
                <option value="simple_reducing">Simple (Reducing Principal)</option>
                <option value="simple_original">Simple (Original Principal)</option>
                <option value="emi_reducing">EMI (Reducing Balance)</option>
                <option value="emi_flat">EMI (Flat Rate: Total / Months)</option>
              </Select>
            </div>
            <div>
              <Label>Day-Count Rule</Label>
              <Select
                value={form.defaultDayCountConvention}
                onChange={(e) =>
                  setForm({
                    ...form,
                    defaultDayCountConvention: e.target.value as
                      | "30_360"
                      | "actual_365"
                      | "actual_actual",
                  })
                }
              >
                <option value="30_360">30/360</option>
                <option value="actual_365">Actual/365</option>
                <option value="actual_actual">Actual/Actual (Leap-Year)</option>
              </Select>
            </div>
            <div>
              <Label>Rounding Mode</Label>
              <Select
                value={form.defaultRoundingMode}
                onChange={(e) =>
                  setForm({
                    ...form,
                    defaultRoundingMode: e.target.value as "nearest_rupee" | "exact_paise",
                  })
                }
              >
                <option value="nearest_rupee">Nearest Rupee</option>
                <option value="exact_paise">Exact Paise</option>
              </Select>
            </div>
            <div>
              <Label>Default Grace Period (Days)</Label>
              <Input
                type="number"
                min={0}
                value={form.defaultGracePeriodDays}
                onChange={(e) =>
                  setForm({
                    ...form,
                    defaultGracePeriodDays: Number(e.target.value) || 0,
                  })
                }
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Reminder &amp; Notification Preferences</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="s-leads">Reminder Lead Times (Days before due, comma-separated)</Label>
                <Input
                  id="s-leads"
                  value={leadDaysText}
                  onChange={(e) => setLeadDaysText(e.target.value)}
                  placeholder="7, 3, 1, 0"
                />
              </div>
              <div className="flex flex-col justify-end gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.enableInAppReminders}
                    onChange={(e) =>
                      setForm({ ...form, enableInAppReminders: e.target.checked })
                    }
                  />
                  Enable In-App Reminders &amp; Vercel Cron Sync (<code className="font-mono">/api/cron/reminders</code>)
                </label>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.enableBrowserNotifications}
                      onChange={(e) =>
                        setForm({ ...form, enableBrowserNotifications: e.target.checked })
                      }
                    />
                    Browser Notifications (when open)
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={requestBrowserPermission}
                  >
                    Grant Permission
                  </Button>
                </div>
              </div>
            </div>

            <div>
              <Label htmlFor="s-wa">Message Template</Label>
              <Textarea
                id="s-wa"
                value={form.whatsappMessageTemplate}
                onChange={(e) =>
                  setForm({ ...form, whatsappMessageTemplate: e.target.value })
                }
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Placeholders: {"{{customerName}}"}, {"{{businessName}}"}, {"{{loanNumber}}"},{" "}
                {"{{amount}}"}, {"{{dueDate}}"}
              </p>
            </div>

            <div className="flex justify-end">
              <Button type="submit" disabled={saving}>
                <Save className="h-4 w-4" />
                {saving ? "Saving..." : "Save Settings"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>

      {/* Audit Log */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-4 w-4 text-emerald-700" />
            Recent Audit Trail ({data.auditLogs.length})
          </CardTitle>
        </CardHeader>
        <Table>
          <thead>
            <tr>
              <Th>Timestamp (IST)</Th>
              <Th>Actor</Th>
              <Th>Action</Th>
              <Th>Entity</Th>
              <Th>Summary</Th>
            </tr>
          </thead>
          <tbody>
            {data.auditLogs.length === 0 ? (
              <tr>
                <Td colSpan={5} className="py-6 text-center text-slate-500">
                  No audit events recorded yet.
                </Td>
              </tr>
            ) : (
              data.auditLogs.map((log) => (
                <tr key={log.id}>
                  <Td className="text-xs whitespace-nowrap text-slate-500">
                    {formatBusinessDateTime(log.createdAt, "Asia/Kolkata")} IST
                  </Td>
                  <Td className="text-xs font-medium text-slate-800">{log.actorName}</Td>
                  <Td>
                    <Badge variant="neutral">{log.action}</Badge>
                  </Td>
                  <Td className="text-xs uppercase text-slate-500">{log.entityType}</Td>
                  <Td className="text-xs text-slate-700">{log.summary}</Td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
