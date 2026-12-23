import { notFound } from "next/navigation";
import { getLoanDetail } from "@/actions/loans";
import { getSessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { toBusinessDateKey } from "@/lib/timezone";
import { LoanDetailClient } from "@/components/loans/LoanDetailClient";
import { AccessDeniedCard } from "@/components/ui/access-denied";

export const dynamic = "force-dynamic";

export default async function LoanDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getSessionUser();
  if (!hasPermission(user, "loans:view")) {
    return <AccessDeniedCard title="Loan Details Not Authorized" />;
  }
  const { id } = await params;
  const detail = await getLoanDetail(id);
  if (!detail) {
    notFound();
  }
  const todayKey = toBusinessDateKey(new Date(), detail.business.timezone);
  return <LoanDetailClient data={detail} todayKey={todayKey} />;
}
