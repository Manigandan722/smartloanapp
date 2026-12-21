import { notFound } from "next/navigation";
import { getLoanDetail } from "@/actions/loans";
import { toBusinessDateKey } from "@/lib/timezone";
import { LoanDetailClient } from "@/components/loans/LoanDetailClient";

export const dynamic = "force-dynamic";

export default async function LoanDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const detail = await getLoanDetail(id);
  if (!detail) {
    notFound();
  }
  const todayKey = toBusinessDateKey(new Date(), detail.business.timezone);
  return <LoanDetailClient data={detail} todayKey={todayKey} />;
}
