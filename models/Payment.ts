import mongoose, { Schema, type Document, type Model } from "mongoose";
import type { EntryKind, PaymentMethod, PaymentType } from "@/types";

export interface IPayment extends Document {
  receiptNumber: string;
  loanId: mongoose.Types.ObjectId;
  customerId: mongoose.Types.ObjectId;
  entryKind: EntryKind;
  paymentType: PaymentType;
  amountPaise: number;
  principalAllocatedPaise: number;
  interestAllocatedPaise: number;
  feeAllocatedPaise: number;
  creditAppliedPaise: number;
  excessCreditPaise: number;
  paymentDate: Date;
  method: PaymentMethod;
  reference?: string;
  notes?: string;
  reversedPaymentId?: mongoose.Types.ObjectId | null;
  reversalReason?: string;
  createdBy: mongoose.Types.ObjectId;
  createdByName: string;
  createdAt: Date;
}

const PaymentSchema = new Schema<IPayment>(
  {
    receiptNumber: { type: String, required: true, unique: true, index: true },
    loanId: { type: Schema.Types.ObjectId, ref: "Loan", required: true, index: true },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
      index: true,
    },
    entryKind: {
      type: String,
      enum: ["payment", "reversal", "adjustment", "fee_charge", "credit_note"],
      required: true,
      default: "payment",
    },
    paymentType: {
      type: String,
      enum: ["interest", "principal", "partial", "emi", "settlement", "fee", "credit", "reversal"],
      required: true,
    },
    amountPaise: { type: Number, required: true },
    principalAllocatedPaise: { type: Number, required: true, default: 0 },
    interestAllocatedPaise: { type: Number, required: true, default: 0 },
    feeAllocatedPaise: { type: Number, required: true, default: 0 },
    creditAppliedPaise: { type: Number, required: true, default: 0 },
    excessCreditPaise: { type: Number, required: true, default: 0 },
    paymentDate: { type: Date, required: true, index: true },
    method: {
      type: String,
      enum: ["cash", "upi", "bank_transfer", "cheque", "other"],
      required: true,
      default: "cash",
    },
    reference: { type: String, trim: true, maxlength: 140 },
    notes: { type: String, trim: true, maxlength: 1000 },
    reversedPaymentId: {
      type: Schema.Types.ObjectId,
      ref: "Payment",
      default: null,
      index: true,
    },
    reversalReason: { type: String, trim: true, maxlength: 500 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: { type: String, required: true, trim: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

PaymentSchema.index({ loanId: 1, paymentDate: 1, createdAt: 1 });
PaymentSchema.index({ customerId: 1, paymentDate: -1 });
PaymentSchema.index({ paymentDate: -1, createdAt: -1 });
PaymentSchema.index({ entryKind: 1, reversedPaymentId: 1 });

// Enforce immutability at the Mongoose middleware level
PaymentSchema.pre("findOneAndUpdate", function () {
  throw new Error("Payment ledger records are immutable. Post a reversal or adjustment entry instead.");
});
PaymentSchema.pre("updateOne", function () {
  throw new Error("Payment ledger records are immutable. Post a reversal or adjustment entry instead.");
});
PaymentSchema.pre("deleteOne", function () {
  throw new Error("Payment ledger records cannot be deleted. Post a reversal entry instead.");
});

export const Payment: Model<IPayment> =
  mongoose.models.Payment || mongoose.model<IPayment>("Payment", PaymentSchema);
