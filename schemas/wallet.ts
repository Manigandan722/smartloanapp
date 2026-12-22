import { z } from "zod";

export const walletAdjustmentSchema = z.object({
  action: z.enum(["capital_deposit", "capital_withdrawal"]),
  amountRupees: z.coerce
    .number()
    .positive("Amount must be greater than ₹0")
    .max(1_000_000_000, "Amount exceeds maximum allowed limit"),
  transactionDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  method: z
    .enum(["cash", "upi", "bank_transfer", "cheque", "other"])
    .default("cash"),
  reference: z.string().trim().max(120).optional().or(z.literal("")),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
});

export type WalletAdjustmentInput = z.infer<typeof walletAdjustmentSchema>;
