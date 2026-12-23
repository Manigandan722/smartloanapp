"use server";

import { revalidatePath } from "next/cache";
import { connectDB, withDbTransaction } from "@/lib/mongodb";
import { requirePermission } from "@/lib/auth";
import { Customer } from "@/models/Customer";
import { Loan } from "@/models/Loan";
import { WalletTransaction } from "@/models/WalletTransaction";
import {
  walletAdjustmentSchema,
  type WalletAdjustmentInput,
} from "@/schemas/wallet";
import { rupeesToPaise } from "@/lib/calculations/money";
import { parseBusinessDateUTC, toBusinessDateKey } from "@/lib/timezone";
import { getBusinessSettings } from "@/lib/settings-helper";
import { recordAuditLog } from "@/lib/audit";
import {
  getWalletSummaryStats,
  postWalletEntry,
} from "@/lib/wallet-helper";

export async function getWalletData(params?: {
  type?: string;
  search?: string;
}) {
  await requirePermission("wallet:view");
  await connectDB();

  const settings = await getBusinessSettings();
  const timeZone = settings.timezone || "Asia/Kolkata";

  const filter: Record<string, unknown> = {};
  if (params?.type && params.type !== "all") {
    filter.entryType = params.type;
  }

  const [summary, docs] = await Promise.all([
    getWalletSummaryStats(),
    WalletTransaction.find(filter)
      .sort({ transactionDate: -1, createdAt: -1 })
      .limit(250)
      .lean(),
  ]);

  const customerIds = [
    ...new Set(docs.filter((d) => d.customerId).map((d) => d.customerId)),
  ];
  const loanIds = [
    ...new Set(docs.filter((d) => d.loanId).map((d) => d.loanId)),
  ];

  const [customers, loans] = await Promise.all([
    customerIds.length > 0
      ? Customer.find({ _id: { $in: customerIds } }).select("name phone").lean()
      : Promise.resolve([]),
    loanIds.length > 0
      ? Loan.find({ _id: { $in: loanIds } }).select("loanNumber").lean()
      : Promise.resolve([]),
  ]);

  const customerMap = new Map(customers.map((c) => [String(c._id), c]));
  const loanMap = new Map(loans.map((l) => [String(l._id), l]));

  const q = params?.search?.trim().toLowerCase();

  const entries = docs
    .map((d) => {
      const cust = d.customerId ? customerMap.get(String(d.customerId)) : null;
      const loan = d.loanId ? loanMap.get(String(d.loanId)) : null;
      return {
        id: String(d._id),
        entryNumber: d.entryNumber,
        entryType: d.entryType,
        direction: d.direction,
        amountPaise: d.amountPaise,
        signedAmountPaise: d.signedAmountPaise,
        balanceAfterPaise: d.balanceAfterPaise,
        transactionDate: toBusinessDateKey(d.transactionDate, timeZone),
        method: d.method,
        reference: d.reference || "",
        notes: d.notes || "",
        loanId: d.loanId ? String(d.loanId) : null,
        loanNumber: loan?.loanNumber || null,
        customerId: d.customerId ? String(d.customerId) : null,
        customerName: cust?.name || null,
        createdByName: d.createdByName,
        createdAt: d.createdAt.toISOString(),
      };
    })
    .filter((row) => {
      if (!q) return true;
      return (
        row.entryNumber.toLowerCase().includes(q) ||
        (row.loanNumber || "").toLowerCase().includes(q) ||
        (row.customerName || "").toLowerCase().includes(q) ||
        row.reference.toLowerCase().includes(q) ||
        row.notes.toLowerCase().includes(q)
      );
    });

  return {
    summary,
    entries,
  };
}

export async function recordWalletAdjustment(input: WalletAdjustmentInput) {
  const actor = await requirePermission("wallet:manage");
  const parsed = walletAdjustmentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message || "Invalid wallet entry",
    };
  }

  const settings = await getBusinessSettings();
  const timeZone = settings.timezone || "Asia/Kolkata";
  const amountPaise = rupeesToPaise(parsed.data.amountRupees);
  const txDateUTC = parseBusinessDateUTC(parsed.data.transactionDate, timeZone);

  try {
    const result = await withDbTransaction(async (session) => {
      const isDeposit = parsed.data.action === "capital_deposit";
      const entry = await postWalletEntry({
        actor,
        entryType: parsed.data.action,
        signedAmountPaise: isDeposit ? amountPaise : -amountPaise,
        transactionDate: txDateUTC,
        method: parsed.data.method,
        reference: parsed.data.reference || "",
        notes:
          parsed.data.notes ||
          (isDeposit
            ? "Cash / Capital added to Business Wallet"
            : "Cash withdrawn from Business Wallet"),
        enforceSufficientFunds: !isDeposit,
        session,
      });

      if (!entry) {
        throw new Error("Zero-amount wallet transaction cannot be recorded");
      }

      await recordAuditLog({
        actor,
        action: isDeposit ? "WALLET_DEPOSIT" : "WALLET_WITHDRAWAL",
        entityType: "wallet",
        entityId: String(entry._id),
        summary: `${isDeposit ? "Added" : "Withdrew"} ₹${parsed.data.amountRupees} ${
          isDeposit ? "to" : "from"
        } business wallet (${entry.entryNumber})`,
        metadata: {
          entryNumber: entry.entryNumber,
          entryType: entry.entryType,
          amountPaise,
          balanceAfterPaise: entry.balanceAfterPaise,
          method: parsed.data.method,
        },
        session,
      });

      return {
        id: String(entry._id),
        entryNumber: entry.entryNumber,
        balanceAfterPaise: entry.balanceAfterPaise,
      };
    });

    revalidatePath("/wallet");
    revalidatePath("/dashboard");
    revalidatePath("/loans");
    return { ok: true as const, ...result };
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Failed to update wallet",
    };
  }
}
