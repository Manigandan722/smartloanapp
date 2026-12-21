import { notFound } from "next/navigation";
import { getCustomerProfile } from "@/actions/customers";
import { getBusinessSettings } from "@/lib/settings-helper";
import { CustomerProfileClient } from "@/components/customers/CustomerProfileClient";

export const dynamic = "force-dynamic";

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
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
