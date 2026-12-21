import { z } from "zod";

export const createLoanSchema = z
  .object({
    customerId: z.string().min(1, "Select a customer"),
    principalRupees: z.coerce
      .number()
      .positive("Principal amount must be greater than ₹0")
      .max(1_000_000_000, "Principal exceeds maximum allowed limit"),
    ratePercent: z.coerce
      .number()
      .min(0, "Interest rate cannot be negative")
      .max(100, "Interest rate cannot exceed 100%"),
    ratePeriod: z.enum(["per_month", "per_year"]),
    collectionFrequency: z.enum(["monthly", "yearly"]),
    interestMethod: z.enum(["simple_original", "simple_reducing"]),
    collectionType: z.enum(["interest_only", "interest_and_principal"]),
    dayCountConvention: z.enum(["30_360", "actual_365", "actual_actual"]),
    roundingMode: z.enum(["nearest_rupee", "exact_paise"]),
    gracePeriodDays: z.coerce.number().int().min(0).max(90).default(5),
    lateFeeEnabled: z.boolean().default(false),
    lateFeeType: z.enum(["none", "flat_paise", "percent_per_month"]).default("none"),
    lateFeeValue: z.coerce.number().min(0).default(0),
    allocationOrder: z.enum([
      "fees_interest_principal",
      "interest_first",
      "principal_first",
    ]),
    earlySettlementRule: z.enum(["pro_rata_days", "full_period", "no_penalty"]),
    startDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Start date must be YYYY-MM-DD"),
    tenurePeriods: z.coerce.number().int().min(1).max(360).optional(),
    notes: z.string().trim().max(1000).optional().or(z.literal("")),
    conventionConfirmed: z.boolean().refine((val) => val === true, {
      message:
        "You must confirm the agreed interest rate period, day-count, and calculation convention before saving.",
    }),
  })
  .superRefine((data, ctx) => {
    if (data.lateFeeEnabled && data.lateFeeType === "none") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["lateFeeType"],
        message: "Select a late fee type when late fee is enabled",
      });
    }
    if (data.lateFeeEnabled && data.lateFeeValue <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["lateFeeValue"],
        message: "Late fee value must be greater than 0 when enabled",
      });
    }
  });

export type CreateLoanInput = z.infer<typeof createLoanSchema>;
