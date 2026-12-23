import { getWalletData } from "@/actions/wallet";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { getBusinessSettings } from "@/lib/settings-helper";
import { toBusinessDateKey } from "@/lib/timezone";
import { WalletClient } from "@/components/wallet/WalletClient";
import { AccessDeniedCard } from "@/components/ui/access-denied";

export const dynamic = "force-dynamic";

export default async function WalletPage({
  searchParams,
}: {
  searchParams: Promise<{ deposit?: string }>;
}) {
  const user = await getSessionUser();
  if (!hasPermission(user, "wallet:view")) {
    return <AccessDeniedCard title="Wallet Access Not Authorized" />;
  }
  const sp = await searchParams;
  const [data, settings] = await Promise.all([
    getWalletData(),
    getBusinessSettings(),
  ]);

  const timeZone = settings.timezone || "Asia/Kolkata";
  const todayKey = toBusinessDateKey(new Date(), timeZone);

  return (
    <WalletClient
      initialData={data}
      todayKey={todayKey}
      openDepositByDefault={sp.deposit === "1"}
    />
  );
}
