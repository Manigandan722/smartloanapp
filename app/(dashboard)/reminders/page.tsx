import { listReminders } from "@/actions/reminders";
import { RemindersClient } from "@/components/reminders/RemindersClient";

export const dynamic = "force-dynamic";

export default async function RemindersPage() {
  const reminders = await listReminders();
  return <RemindersClient initialReminders={reminders} />;
}
