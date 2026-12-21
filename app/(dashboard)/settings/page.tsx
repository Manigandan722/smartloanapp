import { getSettingsPageData } from "@/actions/settings";
import { SettingsClient } from "@/components/settings/SettingsClient";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const data = await getSettingsPageData();
  return <SettingsClient data={data} />;
}
