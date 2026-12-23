export type UserRole = "superadmin" | "admin" | "staff";

export type UserPermission =
  | "dashboard:view"
  | "wallet:view"
  | "wallet:manage"
  | "customers:view"
  | "customers:manage"
  | "loans:view"
  | "loans:create"
  | "loans:modify"
  | "payments:view"
  | "payments:record"
  | "payments:reverse"
  | "reminders:view"
  | "reminders:manage"
  | "reports:view"
  | "settings:manage";

export type CustomerStatus = "active" | "inactive";

export type RatePeriod = "per_month" | "per_year";
export type CollectionFrequency = "monthly" | "yearly";
export type InterestMethod =
  | "simple_original"
  | "simple_reducing"
  | "emi_reducing"
  | "emi_flat";
export type CollectionType = "interest_only" | "interest_and_principal" | "emi";
export type DayCountConvention = "30_360" | "actual_365" | "actual_actual";
export type RoundingMode = "nearest_rupee" | "exact_paise";
export type LateFeeType = "none" | "flat_paise" | "percent_per_month";
export type AllocationOrder =
  | "fees_interest_principal"
  | "interest_first"
  | "principal_first";
export type EarlySettlementRule = "pro_rata_days" | "full_period" | "no_penalty";
export type LoanStatus = "active" | "overdue" | "closed" | "settled";

export type EntryKind = "payment" | "reversal" | "adjustment" | "fee_charge" | "credit_note";
export type PaymentType =
  | "interest"
  | "principal"
  | "partial"
  | "emi"
  | "settlement"
  | "fee"
  | "credit"
  | "reversal";
export type PaymentMethod = "cash" | "upi" | "bank_transfer" | "cheque" | "other";

export type ReminderChannel = "in_app" | "whatsapp" | "sms" | "email" | "browser";
export type ReminderStatus =
  | "scheduled"
  | "due"
  | "overdue"
  | "sent"
  | "acknowledged"
  | "paid"
  | "dismissed";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  permissions: UserPermission[];
}

export interface InterestSchedulePeriod {
  periodNumber: number;
  periodStart: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  principalBasisPaise: number;
  scheduledInterestPaise: number;
  scheduledPrincipalPaise: number;
  totalInstallmentPaise: number;
  paidInterestPaise: number;
  paidPrincipalPaise: number;
  unpaidInterestPaise: number;
  unpaidPrincipalPaise: number;
  closingBalancePaise: number;
  daysInPeriod: number;
  status: "paid" | "partial" | "due" | "overdue" | "upcoming";
}

export interface SettlementQuote {
  asOfDate: string; // YYYY-MM-DD
  outstandingPrincipalPaise: number;
  accruedUnpaidInterestPaise: number;
  agreedFeesDuePaise: number;
  creditsAvailablePaise: number;
  totalSettlementPaise: number;
  breakdownNote: string;
}

export interface LoanTermsInput {
  principalPaise: number;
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
  startDate: Date | string;
  tenurePeriods?: number;
}
