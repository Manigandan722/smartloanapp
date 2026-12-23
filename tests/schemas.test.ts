import { describe, it, expect } from "vitest";
import { createLoanSchema, modifyLoanSchema } from "@/schemas/loan";
import { reversePaymentSchema } from "@/schemas/payment";
import { customerSchema } from "@/schemas/customer";
import { walletAdjustmentSchema } from "@/schemas/wallet";
import { createUserSchema, updateUserSchema } from "@/schemas/user";
import { computeLoanDisbursement } from "@/lib/calculations/money";
import { formatBusinessDateTime } from "@/lib/timezone";
import { hasPermission, resolveUserPermissions } from "@/lib/permissions";

describe("Zod Validation Schemas", () => {
  it("rejects loan creation unless calculation convention is explicitly confirmed", () => {
    const res = createLoanSchema.safeParse({
      customerId: "cust123",
      principalRupees: 100000,
      ratePercent: 2,
      ratePeriod: "per_month",
      collectionFrequency: "monthly",
      interestMethod: "simple_reducing",
      collectionType: "interest_only",
      dayCountConvention: "30_360",
      roundingMode: "nearest_rupee",
      gracePeriodDays: 5,
      lateFeeEnabled: false,
      lateFeeType: "none",
      lateFeeValue: 0,
      allocationOrder: "fees_interest_principal",
      earlySettlementRule: "pro_rata_days",
      startDate: "2026-12-01",
      conventionConfirmed: false,
    });
    expect(res.success).toBe(false);
  });

  it("accepts valid loan creation when convention is confirmed", () => {
    const res = createLoanSchema.safeParse({
      customerId: "cust123",
      principalRupees: 100000,
      ratePercent: 2,
      ratePeriod: "per_month",
      collectionFrequency: "monthly",
      interestMethod: "simple_reducing",
      collectionType: "interest_only",
      dayCountConvention: "30_360",
      roundingMode: "nearest_rupee",
      gracePeriodDays: 5,
      lateFeeEnabled: false,
      lateFeeType: "none",
      lateFeeValue: 0,
      allocationOrder: "fees_interest_principal",
      earlySettlementRule: "pro_rata_days",
      startDate: "2026-12-01",
      conventionConfirmed: true,
    });
    expect(res.success).toBe(true);
  });

  it("requires a clear reason for immutable payment reversals", () => {
    const bad = reversePaymentSchema.safeParse({
      paymentId: "p1",
      reason: "bad",
      reversalDate: "2026-12-21",
    });
    expect(bad.success).toBe(false);

    const good = reversePaymentSchema.safeParse({
      paymentId: "p1",
      reason: "Cheque dishonoured by bank",
      reversalDate: "2026-12-21",
    });
    expect(good.success).toBe(true);
  });

  it("validates customer phone and required address", () => {
    expect(
      customerSchema.safeParse({
        name: "Ravi Kumar",
        phone: "9876543210",
        address: "14 Gandhi Nagar, Chennai",
        status: "active",
      }).success
    ).toBe(true);

    expect(
      customerSchema.safeParse({
        name: "R",
        phone: "123",
        address: "AB",
      }).success
    ).toBe(false);
  });

  it("enforces EMI tenure months and monthly collection frequency for EMI loans", () => {
    const missingTenure = createLoanSchema.safeParse({
      customerId: "cust123",
      principalRupees: 100000,
      ratePercent: 2,
      ratePeriod: "per_month",
      collectionFrequency: "monthly",
      interestMethod: "emi_reducing",
      collectionType: "emi",
      dayCountConvention: "30_360",
      roundingMode: "nearest_rupee",
      gracePeriodDays: 5,
      lateFeeEnabled: false,
      lateFeeType: "none",
      lateFeeValue: 0,
      allocationOrder: "fees_interest_principal",
      earlySettlementRule: "pro_rata_days",
      startDate: "2026-12-01",
      conventionConfirmed: true,
    });
    expect(missingTenure.success).toBe(false);

    const validEmi = createLoanSchema.safeParse({
      customerId: "cust123",
      principalRupees: 100000,
      ratePercent: 2,
      ratePeriod: "per_month",
      collectionFrequency: "monthly",
      interestMethod: "emi_reducing",
      collectionType: "emi",
      dayCountConvention: "30_360",
      roundingMode: "nearest_rupee",
      gracePeriodDays: 5,
      lateFeeEnabled: false,
      lateFeeType: "none",
      lateFeeValue: 0,
      allocationOrder: "fees_interest_principal",
      earlySettlementRule: "pro_rata_days",
      startDate: "2026-12-01",
      tenurePeriods: 24,
      conventionConfirmed: true,
    });
    expect(validEmi.success).toBe(true);
  });

  it("validates alreadyPaidPrincipalRupees on create and modifyLoanSchema reductions", () => {
    const overpaid = createLoanSchema.safeParse({
      customerId: "cust123",
      principalRupees: 100000,
      alreadyPaidPrincipalRupees: 120000,
      ratePercent: 2,
      ratePeriod: "per_month",
      collectionFrequency: "monthly",
      interestMethod: "simple_reducing",
      collectionType: "interest_only",
      dayCountConvention: "30_360",
      roundingMode: "nearest_rupee",
      gracePeriodDays: 5,
      lateFeeEnabled: false,
      lateFeeType: "none",
      lateFeeValue: 0,
      allocationOrder: "fees_interest_principal",
      earlySettlementRule: "pro_rata_days",
      startDate: "2026-12-01",
      conventionConfirmed: true,
    });
    expect(overpaid.success).toBe(false);

    const validModify = modifyLoanSchema.safeParse({
      loanId: "loan123",
      principalRupees: 100000,
      additionalPaidPrincipalRupees: 20000,
      additionalPaidInterestRupees: 2000,
      ratePercent: 2,
      ratePeriod: "per_month",
      collectionFrequency: "monthly",
      interestMethod: "simple_reducing",
      collectionType: "interest_only",
      dayCountConvention: "30_360",
      roundingMode: "nearest_rupee",
      gracePeriodDays: 5,
      lateFeeEnabled: false,
      lateFeeType: "none",
      lateFeeValue: 0,
      allocationOrder: "fees_interest_principal",
      earlySettlementRule: "pro_rata_days",
      startDate: "2026-12-01",
      modificationReason: "Recorded prior ₹20,000 paid to reduce loan",
      conventionConfirmed: true,
    });
    expect(validModify.success).toBe(true);
  });

  it("validates document fees and deposit deductions and computes net disbursed amount", () => {
    const validWithFees = createLoanSchema.safeParse({
      customerId: "cust123",
      principalRupees: 10000,
      documentFeeRupees: 500,
      depositAmountRupees: 1000,
      ratePercent: 2,
      ratePeriod: "per_month",
      collectionFrequency: "monthly",
      interestMethod: "simple_reducing",
      collectionType: "interest_only",
      dayCountConvention: "30_360",
      roundingMode: "nearest_rupee",
      gracePeriodDays: 5,
      lateFeeEnabled: false,
      lateFeeType: "none",
      lateFeeValue: 0,
      allocationOrder: "fees_interest_principal",
      earlySettlementRule: "pro_rata_days",
      startDate: "2026-12-01",
      conventionConfirmed: true,
    });
    expect(validWithFees.success).toBe(true);

    const tooMuchDeducted = createLoanSchema.safeParse({
      customerId: "cust123",
      principalRupees: 10000,
      documentFeeRupees: 4000,
      depositAmountRupees: 6000,
      ratePercent: 2,
      ratePeriod: "per_month",
      collectionFrequency: "monthly",
      interestMethod: "simple_reducing",
      collectionType: "interest_only",
      dayCountConvention: "30_360",
      roundingMode: "nearest_rupee",
      gracePeriodDays: 5,
      lateFeeEnabled: false,
      lateFeeType: "none",
      lateFeeValue: 0,
      allocationOrder: "fees_interest_principal",
      earlySettlementRule: "pro_rata_days",
      startDate: "2026-12-01",
      conventionConfirmed: true,
    });
    expect(tooMuchDeducted.success).toBe(false);

    const disbursement = computeLoanDisbursement({
      principalPaise: 1_000_000,
      documentFeePaise: 50_000,
      depositAmountPaise: 100_000,
    });
    expect(disbursement.totalDeductionsPaise).toBe(150_000);
    expect(disbursement.netDisbursedPaise).toBe(850_000);
  });

  it("validates wallet deposit and withdrawal schema rules", () => {
    expect(
      walletAdjustmentSchema.safeParse({
        action: "capital_deposit",
        amountRupees: 100000,
        transactionDate: "2026-12-22",
        method: "cash",
      }).success
    ).toBe(true);

    expect(
      walletAdjustmentSchema.safeParse({
        action: "capital_withdrawal",
        amountRupees: 0,
        transactionDate: "2026-12-22",
        method: "cash",
      }).success
    ).toBe(false);
  });

  it("formats UTC audit timestamps in India Standard Time (Asia/Kolkata)", () => {
    const formatted = formatBusinessDateTime("2026-12-22T14:08:06.000Z", "Asia/Kolkata");
    expect(formatted).toBe("22 Dec 2026, 07:38:06 PM");
  });

  it("validates superadmin user creation and granular authorization resolution", () => {
    expect(
      createUserSchema.safeParse({
        name: "Field Collector",
        email: "collector@smartloanmanager.local",
        password: "Password123!",
        role: "staff",
        permissions: ["customers:view", "payments:view", "payments:record"],
        isActive: true,
      }).success
    ).toBe(true);

    expect(
      updateUserSchema.safeParse({
        userId: "u1",
        name: "Field Collector",
        role: "staff",
        permissions: ["loans:view"],
        isActive: true,
      }).success
    ).toBe(true);

    const staffPerms = resolveUserPermissions("staff", [
      "payments:view",
      "payments:record",
    ]);
    expect(hasPermission({ role: "staff", permissions: staffPerms }, "payments:record")).toBe(true);
    expect(hasPermission({ role: "staff", permissions: staffPerms }, "loans:create")).toBe(false);

    const superPerms = resolveUserPermissions("superadmin", []);
    expect(hasPermission({ role: "superadmin", permissions: superPerms }, "settings:manage")).toBe(true);
  });
});
