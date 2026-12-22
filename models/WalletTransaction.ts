import mongoose, { Schema, type Document, type Model } from "mongoose";

export type WalletEntryType =
  | "capital_deposit"
  | "capital_withdrawal"
  | "loan_disbursement"
  | "loan_disbursement_adjustment"
  | "loan_repayment"
  | "repayment_reversal";

export interface IWalletTransaction extends Document {
  entryNumber: string;
  entryType: WalletEntryType;
  direction: "credit" | "debit";
  amountPaise: number;
  signedAmountPaise: number;
  balanceAfterPaise: number;
  transactionDate: Date;
  method: "cash" | "upi" | "bank_transfer" | "cheque" | "other";
  reference?: string;
  notes?: string;
  loanId?: mongoose.Types.ObjectId;
  paymentId?: mongoose.Types.ObjectId;
  customerId?: mongoose.Types.ObjectId;
  createdBy?: mongoose.Types.ObjectId;
  createdByName: string;
  createdAt: Date;
  updatedAt: Date;
}

const WalletTransactionSchema = new Schema<IWalletTransaction>(
  {
    entryNumber: { type: String, required: true, unique: true, index: true },
    entryType: {
      type: String,
      enum: [
        "capital_deposit",
        "capital_withdrawal",
        "loan_disbursement",
        "loan_disbursement_adjustment",
        "loan_repayment",
        "repayment_reversal",
      ],
      required: true,
      index: true,
    },
    direction: {
      type: String,
      enum: ["credit", "debit"],
      required: true,
    },
    amountPaise: { type: Number, required: true, min: 0 },
    signedAmountPaise: { type: Number, required: true },
    balanceAfterPaise: { type: Number, required: true },
    transactionDate: { type: Date, required: true, index: true },
    method: {
      type: String,
      enum: ["cash", "upi", "bank_transfer", "cheque", "other"],
      required: true,
      default: "cash",
    },
    reference: { type: String, trim: true, maxlength: 120 },
    notes: { type: String, trim: true, maxlength: 500 },
    loanId: { type: Schema.Types.ObjectId, ref: "Loan", index: true },
    paymentId: { type: Schema.Types.ObjectId, ref: "Payment", index: true },
    customerId: { type: Schema.Types.ObjectId, ref: "Customer", index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    createdByName: { type: String, required: true, default: "Admin" },
  },
  { timestamps: true }
);

WalletTransactionSchema.index({ transactionDate: -1, createdAt: -1 });
WalletTransactionSchema.index({ entryType: 1, transactionDate: -1 });

export const WalletTransaction: Model<IWalletTransaction> =
  mongoose.models.WalletTransaction ||
  mongoose.model<IWalletTransaction>("WalletTransaction", WalletTransactionSchema);
