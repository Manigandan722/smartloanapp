import mongoose, { Schema, type Document, type Model } from "mongoose";
import type {
  AllocationOrder,
  CollectionFrequency,
  CollectionType,
  DayCountConvention,
  EarlySettlementRule,
  InterestMethod,
  LateFeeType,
  LoanStatus,
  RatePeriod,
  RoundingMode,
} from "@/types";

export interface ILoan extends Document {
  loanNumber: string;
  customerId: mongoose.Types.ObjectId;
  principalPaise: number;
  documentFeePaise: number;
  depositAmountPaise: number;
  netDisbursedPaise: number;
  ratePercent: number;
  ratePeriod: RatePeriod;
  collectionFrequency: CollectionFrequency;
  interestMethod: InterestMethod;
  collectionType: CollectionType;
  dayCountConvention: DayCountConvention;
  roundingMode: RoundingMode;
  gracePeriodDays: number;
  lateFeeEnabled: boolean;
  lateFeeType: LateFeeType;
  lateFeeValue: number;
  allocationOrder: AllocationOrder;
  earlySettlementRule: EarlySettlementRule;
  conventionConfirmed: boolean;
  conventionConfirmedAt: Date;
  startDate: Date;
  tenurePeriods?: number;
  emiAmountPaise?: number;
  maturityDate?: Date;
  nextDueDate: Date;
  status: LoanStatus;
  outstandingPrincipalPaise: number;
  totalPrincipalPaidPaise: number;
  totalInterestPaidPaise: number;
  totalFeesAssessedPaise: number;
  totalFeesPaidPaise: number;
  totalCreditsPaise: number;
  lastPaymentDate?: Date | null;
  settledAt?: Date | null;
  notes?: string;
  createdBy?: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const LoanSchema = new Schema<ILoan>(
  {
    loanNumber: { type: String, required: true, unique: true, index: true },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
      index: true,
    },
    principalPaise: { type: Number, required: true, min: 100 },
    documentFeePaise: { type: Number, required: true, default: 0, min: 0 },
    depositAmountPaise: { type: Number, required: true, default: 0, min: 0 },
    netDisbursedPaise: { type: Number, default: 0, min: 0 },
    ratePercent: { type: Number, required: true, min: 0, max: 100 },
    ratePeriod: { type: String, enum: ["per_month", "per_year"], required: true },
    collectionFrequency: { type: String, enum: ["monthly", "yearly"], required: true },
    interestMethod: {
      type: String,
      enum: ["simple_original", "simple_reducing", "emi_reducing", "emi_flat"],
      required: true,
      default: "simple_reducing",
    },
    collectionType: {
      type: String,
      enum: ["interest_only", "interest_and_principal", "emi"],
      required: true,
      default: "interest_only",
    },
    dayCountConvention: {
      type: String,
      enum: ["30_360", "actual_365", "actual_actual"],
      required: true,
      default: "30_360",
    },
    roundingMode: {
      type: String,
      enum: ["nearest_rupee", "exact_paise"],
      required: true,
      default: "nearest_rupee",
    },
    gracePeriodDays: { type: Number, required: true, min: 0, max: 90, default: 5 },
    lateFeeEnabled: { type: Boolean, required: true, default: false },
    lateFeeType: {
      type: String,
      enum: ["none", "flat_paise", "percent_per_month"],
      required: true,
      default: "none",
    },
    lateFeeValue: { type: Number, required: true, min: 0, default: 0 },
    allocationOrder: {
      type: String,
      enum: ["fees_interest_principal", "interest_first", "principal_first"],
      required: true,
      default: "fees_interest_principal",
    },
    earlySettlementRule: {
      type: String,
      enum: ["pro_rata_days", "full_period", "no_penalty"],
      required: true,
      default: "pro_rata_days",
    },
    conventionConfirmed: { type: Boolean, required: true, default: false },
    conventionConfirmedAt: { type: Date, required: true },
    startDate: { type: Date, required: true, index: true },
    tenurePeriods: { type: Number, min: 1, max: 360 },
    emiAmountPaise: { type: Number, min: 0 },
    maturityDate: { type: Date },
    nextDueDate: { type: Date, required: true, index: true },
    status: {
      type: String,
      enum: ["active", "overdue", "closed", "settled"],
      required: true,
      default: "active",
      index: true,
    },
    outstandingPrincipalPaise: { type: Number, required: true, min: 0 },
    totalPrincipalPaidPaise: { type: Number, required: true, default: 0, min: 0 },
    totalInterestPaidPaise: { type: Number, required: true, default: 0, min: 0 },
    totalFeesAssessedPaise: { type: Number, required: true, default: 0, min: 0 },
    totalFeesPaidPaise: { type: Number, required: true, default: 0, min: 0 },
    totalCreditsPaise: { type: Number, required: true, default: 0, min: 0 },
    lastPaymentDate: { type: Date, default: null },
    settledAt: { type: Date, default: null },
    notes: { type: String, trim: true, maxlength: 1000 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

LoanSchema.index({ customerId: 1, status: 1 });
LoanSchema.index({ status: 1, nextDueDate: 1 });
LoanSchema.index({ status: 1, createdAt: -1 });

export const Loan: Model<ILoan> =
  mongoose.models.Loan || mongoose.model<ILoan>("Loan", LoanSchema);
