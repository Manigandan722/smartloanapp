import { notFound } from "next/navigation";
import { getCustomerProfile } from "@/actions/customers";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { getBusinessSettings } from "@/lib/settings-helper";
import { CustomerProfileClient } from "@/components/customers/CustomerProfileClient";
import { AccessDeniedCard } from "@/components/ui/access-denied";

export const dynamic = "force-dynamic";

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getSessionUser();
  if (!hasPermission(user, "customers:view")) {
    return <AccessDeniedCard title="Customer Profile Not Authorized" />;
  }
  const { id } = await params;
  const [profile, settings] = await Promise.all([
    getCustomerProfile(id),
    getBusinessSettings(),
  ]);

  if (!profile) {
    notFound();
  }

  return (
    <CustomerProfileClient
      data={{
        business: {
          businessName: settings.businessName,
          businessAddress: settings.businessAddress,
          businessPhone: settings.businessPhone,
        },
        ...profile,
      }}
    />
  );
}
