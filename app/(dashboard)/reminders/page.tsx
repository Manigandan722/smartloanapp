import { listReminders } from "@/actions/reminders";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { RemindersClient } from "@/components/reminders/RemindersClient";
import { AccessDeniedCard } from "@/components/ui/access-denied";

export const dynamic = "force-dynamic";

export default async function RemindersPage() {
  const user = await getSessionUser();
  if (!hasPermission(user, "reminders:view")) {
    return <AccessDeniedCard title="Reminders Access Not Authorized" />;
  }
  const reminders = await listReminders();
  return <RemindersClient initialReminders={reminders} />;
}
