import { listLoans } from "@/actions/loans";
import { listCustomers } from "@/actions/customers";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { getBusinessSettings } from "@/lib/settings-helper";
import { getWalletBalancePaise } from "@/lib/wallet-helper";
import { toBusinessDateKey } from "@/lib/timezone";
import { LoansClient } from "@/components/loans/LoansClient";
import { AccessDeniedCard } from "@/components/ui/access-denied";

export const dynamic = "force-dynamic";

export default async function LoansPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string; customerId?: string }>;
}) {
  const user = await getSessionUser();
  if (!hasPermission(user, "loans:view")) {
    return <AccessDeniedCard title="Loans Access Not Authorized" />;
  }
  const sp = await searchParams;
  const [loans, customers, settings, walletBalancePaise] = await Promise.all([
    listLoans(),
    listCustomers(),
    getBusinessSettings(),
    getWalletBalancePaise(),
  ]);

  const timeZone = settings.timezone || "Asia/Kolkata";
  const todayKey = toBusinessDateKey(new Date(), timeZone);

  return (
    <LoansClient
      initialLoans={loans}
      customers={customers.map((c) => ({
        id: c.id,
        name: c.name,
        phone: c.phone,
        customerCode: c.customerCode,
      }))}
      defaults={{
        defaultRatePeriod: settings.defaultRatePeriod,
        defaultCollectionFrequency: settings.defaultCollectionFrequency,
        defaultInterestMethod: settings.defaultInterestMethod,
        defaultDayCountConvention: settings.defaultDayCountConvention,
        defaultRoundingMode: settings.defaultRoundingMode,
        defaultGracePeriodDays: settings.defaultGracePeriodDays,
        defaultAllocationOrder: settings.defaultAllocationOrder,
        defaultEarlySettlementRule: settings.defaultEarlySettlementRule,
      }}
      todayKey={todayKey}
      initialWalletBalancePaise={walletBalancePaise}
      openNewByDefault={sp.new === "1"}
      preselectedCustomerId={sp.customerId}
    />
  );
}
