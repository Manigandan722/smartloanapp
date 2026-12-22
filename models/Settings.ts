import mongoose, { Schema, type Document, type Model } from "mongoose";
import type {
  AllocationOrder,
  CollectionFrequency,
  DayCountConvention,
  EarlySettlementRule,
  InterestMethod,
  RatePeriod,
  RoundingMode,
} from "@/types";

export interface ISettings extends Document {
  singletonKey: string;
  businessName: string;
  businessAddress: string;
  businessPhone: string;
  businessEmail: string;
  registrationNote: string;
  timezone: string;
  currency: string;
  receiptPrefix: string;
  defaultRatePeriod: RatePeriod;
  defaultCollectionFrequency: CollectionFrequency;
  defaultInterestMethod: InterestMethod;
  defaultDayCountConvention: DayCountConvention;
  defaultRoundingMode: RoundingMode;
  defaultGracePeriodDays: number;
  defaultAllocationOrder: AllocationOrder;
  defaultEarlySettlementRule: EarlySettlementRule;
  reminderLeadDays: number[];
  enableInAppReminders: boolean;
  enableBrowserNotifications: boolean;
  whatsappMessageTemplate: string;
  updatedBy?: mongoose.Types.ObjectId;
  updatedAt: Date;
  createdAt: Date;
}

const SettingsSchema = new Schema<ISettings>(
  {
    singletonKey: { type: String, default: "default", unique: true },
    businessName: { type: String, default: "Smart Loan Manager", trim: true },
    businessAddress: { type: String, default: "Chennai, Tamil Nadu, India", trim: true },
    businessPhone: { type: String, default: "+91 98765 43210", trim: true },
    businessEmail: { type: String, default: "office@smartloanmanager.local", trim: true },
    registrationNote: {
      type: String,
      default:
        "Verify applicable Tamil Nadu and Indian money-lending licensing, interest caps, and disclosure rules before issuing loans.",
      trim: true,
    },
    timezone: { type: String, default: "Asia/Kolkata" },
    currency: { type: String, default: "INR" },
    receiptPrefix: { type: String, default: "SLM-RCP" },
    defaultRatePeriod: {
      type: String,
      enum: ["per_month", "per_year"],
      default: "per_month",
    },
    defaultCollectionFrequency: {
      type: String,
      enum: ["monthly", "yearly"],
      default: "monthly",
    },
    defaultInterestMethod: {
      type: String,
      enum: ["simple_original", "simple_reducing", "emi_reducing", "emi_flat"],
      default: "simple_reducing",
    },
    defaultDayCountConvention: {
      type: String,
      enum: ["30_360", "actual_365", "actual_actual"],
      default: "30_360",
    },
    defaultRoundingMode: {
      type: String,
      enum: ["nearest_rupee", "exact_paise"],
      default: "nearest_rupee",
    },
    defaultGracePeriodDays: { type: Number, default: 5, min: 0, max: 90 },
    defaultAllocationOrder: {
      type: String,
      enum: ["fees_interest_principal", "interest_first", "principal_first"],
      default: "fees_interest_principal",
    },
    defaultEarlySettlementRule: {
      type: String,
      enum: ["pro_rata_days", "full_period", "no_penalty"],
      default: "pro_rata_days",
    },
    reminderLeadDays: { type: [Number], default: [7, 3, 1, 0] },
    enableInAppReminders: { type: Boolean, default: true },
    enableBrowserNotifications: { type: Boolean, default: false },
    whatsappMessageTemplate: {
      type: String,
      default:
        "Hello {{customerName}}, gentle reminder from {{businessName}} regarding Loan {{loanNumber}}. Scheduled payment of {{amount}} is due on {{dueDate}}. Thank you.",
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

export const Settings: Model<ISettings> =
  mongoose.models.Settings || mongoose.model<ISettings>("Settings", SettingsSchema);
