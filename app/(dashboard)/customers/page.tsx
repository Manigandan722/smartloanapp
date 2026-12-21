import { listCustomers } from "@/actions/customers";
import { CustomersClient } from "@/components/customers/CustomersClient";

export const dynamic = "force-dynamic";

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const sp = await searchParams;
  const q = sp.q || "";
  const customers = await listCustomers(q);
  return <CustomersClient initialCustomers={customers} initialSearch={q} />;
}
