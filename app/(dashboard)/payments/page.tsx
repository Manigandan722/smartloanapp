import { listPayments } from "@/actions/payments";
import { listLoans } from "@/actions/loans";
import { getSessionUser } from "@/lib/auth";
import { hasAnyPermission } from "@/lib/permissions";
import { getBusinessSettings } from "@/lib/settings-helper";
import { toBusinessDateKey } from "@/lib/timezone";
import { PaymentsClient } from "@/components/payments/PaymentsClient";
import { AccessDeniedCard } from "@/components/ui/access-denied";

export const dynamic = "force-dynamic";

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const user = await getSessionUser();
  if (!hasAnyPermission(user, ["payments:view", "payments:record"])) {
    return <AccessDeniedCard title="Payments Access Not Authorized" />;
  }
  const sp = await searchParams;
  const [payments, loans, settings] = await Promise.all([
    listPayments(),
    listLoans(),
    getBusinessSettings(),
  ]);

  const timeZone = settings.timezone || "Asia/Kolkata";
  const todayKey = toBusinessDateKey(new Date(), timeZone);

  const activeLoans = loans
    .filter((l) => l.status === "active" || l.status === "overdue")
    .map((l) => ({
      id: l.id,
      loanNumber: l.loanNumber,
      customerName: l.customerName,
      outstandingPrincipalPaise: l.outstandingPrincipalPaise,
      scheduledPeriodInterestPaise: l.scheduledPeriodInterestPaise,
      collectionType: l.collectionType,
      emiAmountPaise: l.emiAmountPaise,
    }));

  return (
    <PaymentsClient
      initialPayments={payments}
      activeLoans={activeLoans}
      business={{
        businessName: settings.businessName,
        businessAddress: settings.businessAddress,
        businessPhone: settings.businessPhone,
      }}
      todayKey={todayKey}
      openNewByDefault={sp.new === "1"}
    />
  );
}
