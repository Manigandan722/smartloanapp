import { getDashboardData } from "@/actions/reports";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { DashboardClient } from "@/components/dashboard/DashboardClient";
import { AccessDeniedCard } from "@/components/ui/access-denied";
import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const sp = await searchParams;
  const period =
    sp.period === "this_year" || sp.period === "all_time" ? sp.period : "this_month";

  const user = await getSessionUser();
  if (!hasPermission(user, "dashboard:view")) {
    return (
      <AccessDeniedCard
        title="Dashboard Access Not Authorized"
        message="Your account is signed in, but your Superadmin has not granted Dashboard permission. Use the sidebar links assigned to your role."
      />
    );
  }

  try {
    const data = await getDashboardData(period);
    return <DashboardClient initialData={data} initialPeriod={period} />;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Database connection error";
    return (
      <Card className="border-amber-200 bg-amber-50/70">
        <CardContent className="space-y-2">
          <h2 className="text-base font-bold text-amber-900">
            Database Connection Required
          </h2>
          <p className="text-sm text-amber-800">{message}</p>
          <p className="text-xs text-amber-700">
            Set <code className="font-mono font-semibold">MONGODB_URI</code> and{" "}
            <code className="font-mono font-semibold">AUTH_SECRET</code> in{" "}
            <code className="font-mono">.env.local</code>, then run{" "}
            <code className="font-mono font-semibold">npm run seed</code>.
          </p>
        </CardContent>
      </Card>
    );
  }
}
