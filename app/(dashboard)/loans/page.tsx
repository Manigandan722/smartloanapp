import { listLoans } from "@/actions/loans";
import { listCustomers } from "@/actions/customers";
import { getBusinessSettings } from "@/lib/settings-helper";
import { getWalletBalancePaise } from "@/lib/wallet-helper";
import { toBusinessDateKey } from "@/lib/timezone";
import { LoansClient } from "@/components/loans/LoansClient";

export const dynamic = "force-dynamic";

export default async function LoansPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string; customerId?: string }>;
}) {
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
