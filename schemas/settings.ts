import { z } from "zod";

export const settingsSchema = z.object({
  businessName: z.string().trim().min(2).max(140),
  businessAddress: z.string().trim().min(3).max(500),
  businessPhone: z.string().trim().min(6).max(30),
  businessEmail: z.string().trim().email(),
  registrationNote: z.string().trim().max(1000).optional().or(z.literal("")),
  timezone: z.string().trim().min(2).max(60),
  receiptPrefix: z.string().trim().min(2).max(20),
  defaultRatePeriod: z.enum(["per_month", "per_year"]),
  defaultCollectionFrequency: z.enum(["monthly", "yearly"]),
  defaultInterestMethod: z.enum([
    "simple_original",
    "simple_reducing",
    "emi_reducing",
    "emi_flat",
  ]),
  defaultDayCountConvention: z.enum(["30_360", "actual_365", "actual_actual"]),
  defaultRoundingMode: z.enum(["nearest_rupee", "exact_paise"]),
  defaultGracePeriodDays: z.coerce.number().int().min(0).max(90),
  defaultAllocationOrder: z.enum([
    "fees_interest_principal",
    "interest_first",
    "principal_first",
  ]),
  defaultEarlySettlementRule: z.enum(["pro_rata_days", "full_period", "no_penalty"]),
  reminderLeadDays: z
    .array(z.coerce.number().int().min(0).max(60))
    .min(1, "Provide at least one reminder lead day"),
  enableInAppReminders: z.boolean(),
  enableBrowserNotifications: z.boolean(),
  whatsappMessageTemplate: z.string().trim().min(10).max(1000),
});

export type SettingsInput = z.infer<typeof settingsSchema>;
