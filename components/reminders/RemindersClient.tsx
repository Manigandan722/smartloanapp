"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  RefreshCw,
  MessageCircle,
  Check,
  BellRing,
  XCircle,
} from "lucide-react";
import {
  useRemindersQuery,
  useSyncRemindersMutation,
  useUpdateReminderMutation,
} from "@/hooks/useLoanManagerQueries";
import { useHasPermission } from "@/components/providers/UserProvider";
import { formatINR } from "@/lib/calculations/money";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th } from "@/components/ui/table";
import { FetchingIndicator } from "@/components/ui/skeleton";

export interface ReminderRow {
  id: string;
  loanId: string;
  loanNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  dueDate: string;
  daysLeft: number;
  expectedAmountPaise: number;
  channel: string;
  status: string;
  message: string;
  sentAt: string | null;
  sentBy: string;
}

export function RemindersClient({
  initialReminders,
}: {
  initialReminders: ReminderRow[];
}) {
  const router = useRouter();
  const canManageReminders = useHasPermission("reminders:manage");
  const [tab, setTab] = React.useState<"upcoming" | "due_today" | "overdue" | "all">(
    "upcoming"
  );
  const [syncMessage, setSyncMessage] = React.useState("");

  const { data: reminders = initialReminders, isFetching } = useRemindersQuery(initialReminders);
  const syncMutation = useSyncRemindersMutation();
  const updateMutation = useUpdateReminderMutation();
  const syncing = syncMutation.isPending;

  const counts = React.useMemo(() => {
    let upcoming = 0;
    let dueToday = 0;
    let overdue = 0;
    for (const r of reminders) {
      if (r.status === "paid" || r.status === "dismissed") continue;
      if (r.daysLeft < 0 || r.status === "overdue") overdue += 1;
      else if (r.daysLeft === 0 || r.status === "due") dueToday += 1;
      else upcoming += 1;
    }
    return { upcoming, dueToday, overdue, all: reminders.length };
  }, [reminders]);

  const filtered = React.useMemo(() => {
    return reminders.filter((r) => {
      if (tab === "all") return true;
      if (r.status === "paid" || r.status === "dismissed") return false;
      if (tab === "overdue") return r.daysLeft < 0 || r.status === "overdue";
      if (tab === "due_today") return r.daysLeft === 0 || r.status === "due";
      return r.daysLeft > 0;
    });
  }, [reminders, tab]);

  const handleSync = React.useCallback(async () => {
    setSyncMessage("");
    const res = await syncMutation.mutateAsync();
    if (res.ok) {
      setSyncMessage(
        `Scanned ${res.processedLoans} loans: ${res.overdueCount} overdue, ${res.dueTodayCount} due today, ${res.upsertedReminders} new reminders created.`
      );
      router.refresh();
    }
  }, [router, syncMutation]);

  const handleMarkStatus = React.useCallback(
    async (
      id: string,
      status: "sent" | "acknowledged" | "dismissed",
      channel?: "whatsapp" | "in_app"
    ) => {
      await updateMutation.mutateAsync({ reminderId: id, status, channel });
      router.refresh();
    },
    [router, updateMutation]
  );

  const buildWhatsAppUrl = React.useCallback((phone: string, message: string) => {
    const digits = phone.replace(/[^0-9]/g, "");
    const withCountry = digits.length === 10 ? `91${digits}` : digits;
    return `https://wa.me/${withCountry}?text=${encodeURIComponent(message)}`;
  }, []);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Reminders</h1>
          <p className="text-sm text-slate-500">
            Upcoming, due-today, and overdue collection alerts synced via scheduled cron jobs
          </p>
        </div>
        {canManageReminders && (
          <Button onClick={handleSync} disabled={syncing}>
            <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing..." : "Run Reminder Check"}
          </Button>
        )}
      </div>

      {syncMessage && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 flex items-center gap-2">
          <BellRing className="h-4 w-4 text-emerald-700" />
          <span>{syncMessage}</span>
        </div>
      )}

      <Card>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-slate-100">
          <Button
            variant={tab === "upcoming" ? "default" : "outline"}
            size="sm"
            onClick={() => setTab("upcoming")}
          >
            Upcoming ({counts.upcoming})
          </Button>
          <Button
            variant={tab === "due_today" ? "default" : "outline"}
            size="sm"
            onClick={() => setTab("due_today")}
          >
            Due Today ({counts.dueToday})
          </Button>
          <Button
            variant={tab === "overdue" ? "destructive" : "outline"}
            size="sm"
            onClick={() => setTab("overdue")}
          >
            Overdue ({counts.overdue})
          </Button>
          <Button
            variant={tab === "all" ? "secondary" : "outline"}
            size="sm"
            onClick={() => setTab("all")}
          >
            All History ({counts.all})
          </Button>
          <div className="ml-auto">
            <FetchingIndicator isFetching={isFetching || syncing} label="Syncing reminders..." />
          </div>
        </div>

        <Table>
          <thead>
            <tr>
              <Th>#</Th>
              <Th>Customer</Th>
              <Th>Loan #</Th>
              <Th>Due Date</Th>
              <Th>Amount</Th>
              <Th>Timing</Th>
              <Th>Status</Th>
              <Th className="text-right">Action</Th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <Td colSpan={8} className="py-10 text-center text-slate-500">
                  No reminders in this category. Click &ldquo;Run Reminder Check&rdquo; to refresh schedules.
                </Td>
              </tr>
            ) : (
              filtered.map((r, idx) => (
                <tr key={r.id} className="hover:bg-slate-50/70">
                  <Td className="font-mono text-xs text-slate-400">{idx + 1}</Td>
                  <Td>
                    <Link
                      href={`/customers/${r.customerId}`}
                      className="font-semibold text-slate-900 hover:text-emerald-700"
                    >
                      {r.customerName}
                    </Link>
                    <p className="text-xs text-slate-400">{r.customerPhone}</p>
                  </Td>
                  <Td>
                    <Link
                      href={`/loans/${r.loanId}`}
                      className="font-mono text-xs text-emerald-700 hover:underline"
                    >
                      {r.loanNumber}
                    </Link>
                  </Td>
                  <Td className="text-xs whitespace-nowrap">{r.dueDate}</Td>
                  <Td className="font-semibold tabular-nums">
                    {formatINR(r.expectedAmountPaise)}
                  </Td>
                  <Td>
                    {r.daysLeft < 0 ? (
                      <Badge variant="danger">{Math.abs(r.daysLeft)} days overdue</Badge>
                    ) : r.daysLeft === 0 ? (
                      <Badge variant="warning">Due today</Badge>
                    ) : (
                      <Badge variant="warning">{r.daysLeft} days left</Badge>
                    )}
                  </Td>
                  <Td>
                    <Badge
                      variant={
                        r.status === "paid" || r.status === "sent"
                          ? "success"
                          : r.status === "overdue"
                            ? "danger"
                            : "neutral"
                      }
                    >
                      {r.status.toUpperCase()}
                    </Badge>
                  </Td>
                  <Td className="text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <a
                        href={buildWhatsAppUrl(r.customerPhone, r.message)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => handleMarkStatus(r.id, "sent", "whatsapp")}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                        title="Open pre-filled WhatsApp message"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        WhatsApp
                      </a>
                      {r.status !== "sent" && r.status !== "paid" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleMarkStatus(r.id, "sent", "in_app")}
                          title="Mark as Sent"
                        >
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        </Button>
                      )}
                      {r.status !== "dismissed" && r.status !== "paid" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleMarkStatus(r.id, "dismissed")}
                          title="Dismiss"
                        >
                          <XCircle className="h-3.5 w-3.5 text-slate-400" />
                        </Button>
                      )}
                    </div>
                  </Td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
