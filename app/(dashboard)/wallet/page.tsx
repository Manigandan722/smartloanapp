import { getWalletData } from "@/actions/wallet";
import { getBusinessSettings } from "@/lib/settings-helper";
import { toBusinessDateKey } from "@/lib/timezone";
import { WalletClient } from "@/components/wallet/WalletClient";

export const dynamic = "force-dynamic";

export default async function WalletPage({
  searchParams,
}: {
  searchParams: Promise<{ deposit?: string }>;
}) {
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
