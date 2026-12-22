import { z } from "zod";

const baseLoanTermsObject = z.object({
  principalRupees: z.coerce
    .number()
    .positive("Principal amount must be greater than ₹0")
    .max(1_000_000_000, "Principal exceeds maximum allowed limit"),
  documentFeeRupees: z.coerce
    .number()
    .min(0, "Document fees cannot be negative")
    .default(0),
  depositAmountRupees: z.coerce
    .number()
    .min(0, "Deposit amount cannot be negative")
    .default(0),
  ratePercent: z.coerce
    .number()
    .min(0, "Interest rate cannot be negative")
    .max(100, "Interest rate cannot exceed 100%"),
  ratePeriod: z.enum(["per_month", "per_year"]),
  collectionFrequency: z.enum(["monthly", "yearly"]),
  interestMethod: z.enum([
    "simple_original",
    "simple_reducing",
    "emi_reducing",
    "emi_flat",
  ]),
  collectionType: z.enum(["interest_only", "interest_and_principal", "emi"]),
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
});

function validateLoanTermsRefinements(
  data: z.infer<typeof baseLoanTermsObject>,
  ctx: z.RefinementCtx
) {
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
  if (
    (data.collectionType === "emi" ||
      data.interestMethod === "emi_reducing" ||
      data.interestMethod === "emi_flat") &&
    (!data.tenurePeriods || data.tenurePeriods < 1)
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["tenurePeriods"],
      message: "Select or enter the number of EMI months (e.g. 3, 6, 12, or 24)",
    });
  }
  if (
    (data.collectionType === "emi" ||
      data.interestMethod === "emi_reducing" ||
      data.interestMethod === "emi_flat") &&
    data.collectionFrequency !== "monthly"
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["collectionFrequency"],
      message: "EMI loans must use Monthly collection frequency",
    });
  }
  if ((data.documentFeeRupees ?? 0) + (data.depositAmountRupees ?? 0) >= data.principalRupees) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["depositAmountRupees"],
      message:
        "Document fees + deposit amount must be less than loan principal so net disbursed amount is positive",
    });
  }
}

export const createLoanSchema = baseLoanTermsObject
  .extend({
    customerId: z.string().min(1, "Select a customer"),
    alreadyPaidPrincipalRupees: z.coerce.number().min(0).default(0),
    alreadyPaidInterestRupees: z.coerce.number().min(0).default(0),
    alreadyPaidMethod: z
      .enum(["cash", "upi", "bank_transfer", "cheque", "other"])
      .default("cash"),
    alreadyPaidDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Paid date must be YYYY-MM-DD")
      .optional()
      .or(z.literal("")),
  })
  .superRefine((data, ctx) => {
    validateLoanTermsRefinements(data, ctx);
    if (data.alreadyPaidPrincipalRupees > data.principalRupees) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["alreadyPaidPrincipalRupees"],
        message: "Already paid principal cannot exceed loan principal amount",
      });
    }
  });

export type CreateLoanInput = z.infer<typeof createLoanSchema>;

export const modifyLoanSchema = baseLoanTermsObject
  .extend({
    loanId: z.string().min(1, "Loan ID is required"),
    additionalPaidPrincipalRupees: z.coerce.number().min(0).default(0),
    additionalPaidInterestRupees: z.coerce.number().min(0).default(0),
    additionalPaidDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Paid date must be YYYY-MM-DD")
      .optional()
      .or(z.literal("")),
    additionalPaidMethod: z
      .enum(["cash", "upi", "bank_transfer", "cheque", "other"])
      .default("cash"),
    modificationReason: z
      .string()
      .trim()
      .min(3, "Enter a brief reason for modifying this loan")
      .max(500),
  })
  .superRefine((data, ctx) => {
    validateLoanTermsRefinements(data, ctx);
  });

export type ModifyLoanInput = z.infer<typeof modifyLoanSchema>;
