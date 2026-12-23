import { getSettingsPageData } from "@/actions/settings";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { SettingsClient } from "@/components/settings/SettingsClient";
import { AccessDeniedCard } from "@/components/ui/access-denied";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getSessionUser();
  if (!hasPermission(user, "settings:manage")) {
    return <AccessDeniedCard title="Settings Access Not Authorized" />;
  }
  const data = await getSettingsPageData();
  return <SettingsClient data={data} />;
}
