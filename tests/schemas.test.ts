import { describe, it, expect } from "vitest";
import { createLoanSchema } from "@/schemas/loan";
import { reversePaymentSchema } from "@/schemas/payment";
import { customerSchema } from "@/schemas/customer";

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
});
