import { getReportData } from "@/actions/reports";
import { getBusinessSettings } from "@/lib/settings-helper";
import { addMonthsUTC, formatUTCDateKey, parseBusinessDateUTC, toBusinessDateKey } from "@/lib/timezone";
import { ReportsClient } from "@/components/reports/ReportsClient";

export const dynamic = "force-dynamic";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{
    type?: string;
    from?: string;
    to?: string;
    customerId?: string;
  }>;
}) {
  const sp = await searchParams;
  const settings = await getBusinessSettings();
  const timeZone = settings.timezone || "Asia/Kolkata";
  const todayKey = toBusinessDateKey(new Date(), timeZone);
  const todayUTC = parseBusinessDateUTC(todayKey, timeZone);
  const defaultFrom = formatUTCDateKey(addMonthsUTC(todayUTC, -1));

  const reportType =
    sp.type === "interest_income" ||
    sp.type === "outstanding" ||
    sp.type === "customer_statement"
      ? sp.type
      : "collection";

  const fromDate = sp.from || defaultFrom;
  const toDate = sp.to || todayKey;
  const customerId = sp.customerId || "";

  const data = await getReportData({
    reportType,
    fromDate,
    toDate,
    customerId: customerId || undefined,
  });

  return (
    <ReportsClient
      data={data}
      initialType={reportType}
      initialFrom={fromDate}
      initialTo={toDate}
      initialCustomerId={customerId}
    />
  );
}
