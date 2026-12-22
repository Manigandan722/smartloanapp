import mongoose, { Schema, type Document, type Model } from "mongoose";
import type { ReminderChannel, ReminderStatus } from "@/types";

export interface IReminder extends Document {
  loanId: mongoose.Types.ObjectId;
  customerId: mongoose.Types.ObjectId;
  dueDate: Date;
  expectedAmountPaise: number;
  channel: ReminderChannel;
  status: ReminderStatus;
  leadDays: number;
  message: string;
  sentAt?: Date | null;
  sentBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ReminderSchema = new Schema<IReminder>(
  {
    loanId: { type: Schema.Types.ObjectId, ref: "Loan", required: true, index: true },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
      index: true,
    },
    dueDate: { type: Date, required: true, index: true },
    expectedAmountPaise: { type: Number, required: true, min: 0 },
    channel: {
      type: String,
      enum: ["in_app", "whatsapp", "sms", "email", "browser"],
      default: "in_app",
    },
    status: {
      type: String,
      enum: ["scheduled", "due", "overdue", "sent", "acknowledged", "paid", "dismissed"],
      default: "scheduled",
      index: true,
    },
    leadDays: { type: Number, required: true, default: 3 },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    sentAt: { type: Date, default: null },
    sentBy: { type: String, trim: true },
  },
  { timestamps: true }
);

ReminderSchema.index({ loanId: 1, dueDate: 1, leadDays: 1 }, { unique: true });
ReminderSchema.index({ status: 1, dueDate: 1 });

export const Reminder: Model<IReminder> =
  mongoose.models.Reminder || mongoose.model<IReminder>("Reminder", ReminderSchema);
