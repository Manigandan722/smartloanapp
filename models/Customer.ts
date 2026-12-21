import mongoose, { Schema, type Document, type Model } from "mongoose";
import type { CustomerStatus } from "@/types";

export interface ICustomer extends Document {
  customerCode: string;
  name: string;
  phone: string;
  alternatePhone?: string;
  address: string;
  occupation?: string;
  referenceName?: string;
  notes?: string;
  status: CustomerStatus;
  createdBy?: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const CustomerSchema = new Schema<ICustomer>(
  {
    customerCode: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 140, index: true },
    phone: { type: String, required: true, trim: true, maxlength: 20, index: true },
    alternatePhone: { type: String, trim: true, maxlength: 20 },
    address: { type: String, required: true, trim: true, maxlength: 500 },
    occupation: { type: String, trim: true, maxlength: 120 },
    referenceName: { type: String, trim: true, maxlength: 120 },
    notes: { type: String, trim: true, maxlength: 1000 },
    status: { type: String, enum: ["active", "inactive"], default: "active", index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

CustomerSchema.index({ name: "text", phone: "text", customerCode: "text" });

export const Customer: Model<ICustomer> =
  mongoose.models.Customer || mongoose.model<ICustomer>("Customer", CustomerSchema);
