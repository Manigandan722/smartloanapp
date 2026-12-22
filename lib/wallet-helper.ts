import type mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { getNextSequence } from "@/models/Counter";
import {
  WalletTransaction,
  type WalletEntryType,
} from "@/models/WalletTransaction";
import { formatINR } from "@/lib/calculations/money";
import type { PaymentMethod, SessionUser } from "@/types";

export async function getWalletBalancePaise(
  session?: mongoose.ClientSession | null
): Promise<number> {
  await connectDB();
  const agg = WalletTransaction.aggregate<{ _id: null; balancePaise: number }>([
    { $group: { _id: null, balancePaise: { $sum: "$signedAmountPaise" } } },
  ]);
  if (session) {
    agg.session(session);
  }
  const rows = await agg;
  return Math.round(rows[0]?.balancePaise ?? 0);
}

export async function getWalletSummaryStats(
  session?: mongoose.ClientSession | null
) {
  await connectDB();
  const agg = WalletTransaction.aggregate<{
    _id: WalletEntryType;
    signedTotal: number;
    absTotal: number;
  }>([
    {
      $group: {
        _id: "$entryType",
        signedTotal: { $sum: "$signedAmountPaise" },
        absTotal: { $sum: "$amountPaise" },
      },
    },
  ]);
  if (session) {
    agg.session(session);
  }
  const rows = await agg;

  let balancePaise = 0;
  let totalCapitalDepositedPaise = 0;
  let totalCapitalWithdrawnPaise = 0;
  let totalDisbursedOutPaise = 0;
  let totalRepaymentsInPaise = 0;

  for (const r of rows) {
    balancePaise += Math.round(r.signedTotal || 0);
    if (r._id === "capital_deposit") {
      totalCapitalDepositedPaise += Math.round(r.signedTotal || 0);
    } else if (r._id === "capital_withdrawal") {
      totalCapitalWithdrawnPaise += Math.round(Math.abs(r.signedTotal || 0));
    } else if (
      r._id === "loan_disbursement" ||
      r._id === "loan_disbursement_adjustment"
    ) {
      totalDisbursedOutPaise += Math.round(-(r.signedTotal || 0));
    } else if (r._id === "loan_repayment" || r._id === "repayment_reversal") {
      totalRepaymentsInPaise += Math.round(r.signedTotal || 0);
    }
  }

  return {
    balancePaise,
    totalCapitalDepositedPaise,
    totalCapitalWithdrawnPaise,
    totalDisbursedOutPaise,
    totalRepaymentsInPaise,
  };
}

export async function postWalletEntry(params: {
  actor: SessionUser;
  entryType: WalletEntryType;
  signedAmountPaise: number;
  transactionDate: Date;
  method?: PaymentMethod;
  reference?: string;
  notes?: string;
  loanId?: mongoose.Types.ObjectId | string;
  paymentId?: mongoose.Types.ObjectId | string;
  customerId?: mongoose.Types.ObjectId | string;
  enforceSufficientFunds?: boolean;
  session?: mongoose.ClientSession | null;
}) {
  const signedAmountPaise = Math.round(params.signedAmountPaise);
  if (signedAmountPaise === 0) return null;

  const currentBalancePaise = await getWalletBalancePaise(params.session);
  const balanceAfterPaise = currentBalancePaise + signedAmountPaise;

  if (
    params.enforceSufficientFunds &&
    signedAmountPaise < 0 &&
    balanceAfterPaise < 0
  ) {
    throw new Error(
      `Insufficient cash in Wallet/Drawer: Available balance is ${formatINR(
        Math.max(0, currentBalancePaise)
      )}, cannot issue ${formatINR(Math.abs(signedAmountPaise))}. Deposit cash in Wallet first.`
    );
  }

  const year = params.transactionDate.getUTCFullYear();
  const seq = await getNextSequence(`wallet_${year}`, params.session);
  const entryNumber = `WAL-${year}-${String(seq).padStart(4, "0")}`;

  const [created] = await WalletTransaction.create(
    [
      {
        entryNumber,
        entryType: params.entryType,
        direction: signedAmountPaise >= 0 ? "credit" : "debit",
        amountPaise: Math.abs(signedAmountPaise),
        signedAmountPaise,
        balanceAfterPaise,
        transactionDate: params.transactionDate,
        method: params.method || "cash",
        reference: params.reference || "",
        notes: params.notes || "",
        loanId: params.loanId,
        paymentId: params.paymentId,
        customerId: params.customerId,
        createdBy: params.actor.id,
        createdByName: params.actor.name,
      },
    ],
    params.session ? { session: params.session } : undefined
  );

  return created;
}
