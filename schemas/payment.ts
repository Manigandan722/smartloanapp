import { z } from "zod";

export const recordPaymentSchema = z.object({
  loanId: z.string().min(1, "Select a loan"),
  paymentType: z.enum(["interest", "principal", "partial", "emi", "settlement", "fee", "credit"]),
  amountRupees: z.coerce
    .number()
    .positive("Payment amount must be greater than ₹0")
    .max(1_000_000_000, "Amount exceeds limit"),
  paymentDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Payment date must be YYYY-MM-DD"),
  method: z.enum(["cash", "upi", "bank_transfer", "cheque", "other"]),
  reference: z.string().trim().max(140).optional().or(z.literal("")),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
  // Optional manual allocation override (in rupees) for partial/custom payments
  customInterestRupees: z.coerce.number().min(0).optional(),
  customPrincipalRupees: z.coerce.number().min(0).optional(),
  customFeeRupees: z.coerce.number().min(0).optional(),
});

export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;

export const reversePaymentSchema = z.object({
  paymentId: z.string().min(1, "Payment ID is required"),
  reason: z
    .string()
    .trim()
    .min(5, "Provide a clear reason (at least 5 characters) for the reversal entry")
    .max(500),
  reversalDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Reversal date must be YYYY-MM-DD"),
});

export type ReversePaymentInput = z.infer<typeof reversePaymentSchema>;
