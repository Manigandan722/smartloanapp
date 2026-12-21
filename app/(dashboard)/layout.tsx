import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { AppShell } from "@/components/layout/AppShell";
import { getBusinessSettings } from "@/lib/settings-helper";
import { Reminder } from "@/models/Reminder";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }

  let businessName = "Smart Loan Manager";
  let pendingReminderCount = 0;

  try {
    const settings = await getBusinessSettings();
    businessName = settings.businessName || businessName;
    pendingReminderCount = await Reminder.countDocuments({
      status: { $in: ["due", "overdue"] },
    });
  } catch {
    // Allow rendering graceful DB configuration warning inside page if MongoDB URI is unset
  }

  return (
    <AppShell
      user={user}
      businessName={businessName}
      pendingReminderCount={pendingReminderCount}
    >
      {children}
    </AppShell>
  );
}
