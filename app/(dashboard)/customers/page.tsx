import { listCustomers } from "@/actions/customers";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { CustomersClient } from "@/components/customers/CustomersClient";
import { AccessDeniedCard } from "@/components/ui/access-denied";

export const dynamic = "force-dynamic";

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const user = await getSessionUser();
  if (!hasPermission(user, "customers:view")) {
    return <AccessDeniedCard title="Customer Directory Not Authorized" />;
  }
  const sp = await searchParams;
  const q = sp.q || "";
  const customers = await listCustomers(q);
  return <CustomersClient initialCustomers={customers} initialSearch={q} />;
}
