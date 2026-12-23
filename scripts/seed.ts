import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import { connectDB } from "@/lib/mongodb";
import { hashPassword } from "@/lib/auth";
import { ALL_PERMISSIONS } from "@/lib/permissions";
import { User } from "@/models/User";
import { Customer } from "@/models/Customer";
import { Loan } from "@/models/Loan";
import { Payment } from "@/models/Payment";
import { Settings } from "@/models/Settings";
import { Counter } from "@/models/Counter";
import { reconcileLoanFromLedger } from "@/lib/calculations/interest";
import { syncLoanReminders } from "@/lib/reminders-sync";
import { addMonthsUTC, parseBusinessDateUTC, toBusinessDateKey } from "@/lib/timezone";

function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let val = trimmed.slice(eqIndex + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

async function seed() {
  loadEnvFile(path.resolve(process.cwd(), ".env.local"));
  loadEnvFile(path.resolve(process.cwd(), ".env"));

  await connectDB();

  const superadminName = process.env.SEED_SUPERADMIN_NAME || "Super Admin";
  const superadminEmail = (
    process.env.SEED_SUPERADMIN_EMAIL || "superadmin@smartloanmanager.local"
  ).toLowerCase();
  const superadminPassword =
    process.env.SEED_SUPERADMIN_PASSWORD || "ChangeMe123!";

  let superadmin = await User.findOne({ email: superadminEmail });
  if (!superadmin) {
    superadmin = await User.create({
      name: superadminName,
      email: superadminEmail,
      passwordHash: await hashPassword(superadminPassword),
      role: "superadmin",
      permissions: [...ALL_PERMISSIONS],
      isActive: true,
    });
    console.log(`Created superadmin user: ${superadminEmail}`);
  } else if (superadmin.role !== "superadmin") {
    superadmin.role = "superadmin";
    superadmin.permissions = [...ALL_PERMISSIONS];
    await superadmin.save();
    console.log(`Promoted user to superadmin: ${superadminEmail}`);
  } else {
    console.log(`Superadmin user already exists: ${superadminEmail}`);
  }

  const adminName = process.env.SEED_ADMIN_NAME || "Manigandan";
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || "admin@smartloanmanager.local").toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || "ChangeMe123!";

  let admin = await User.findOne({ email: adminEmail });
  if (!admin) {
    admin = await User.create({
      name: adminName,
      email: adminEmail,
      passwordHash: await hashPassword(adminPassword),
      role: "admin",
      permissions: [...ALL_PERMISSIONS],
      isActive: true,
    });
    console.log(`Created admin user: ${adminEmail}`);
  } else {
    console.log(`Admin user already exists: ${adminEmail}`);
  }

  await Settings.findOneAndUpdate(
    { singletonKey: "default" },
    {
      $setOnInsert: {
        singletonKey: "default",
        businessName: "Smart Loan Manager",
        businessAddress: "Anna Salai, Chennai, Tamil Nadu",
        businessPhone: "+91 98765 43210",
        businessEmail: adminEmail,
        timezone: "Asia/Kolkata",
        receiptPrefix: "SLM-RCP",
      },
    },
    { upsert: true, new: true }
  );

  const existingCustomers = await Customer.countDocuments();
  if (existingCustomers > 0) {
    console.log("Sample customers already present; skipping sample data seed.");
    await syncLoanReminders();
    await mongoose.disconnect();
    return;
  }

  const custDocs = await Customer.create([
    {
      customerCode: "CUST-0001",
      name: "Ravi Kumar",
      phone: "9876543210",
      address: "14 Gandhi Nagar, Adyar, Chennai",
      occupation: "Hardware Store Owner",
      status: "active",
      createdBy: admin._id,
    },
    {
      customerCode: "CUST-0002",
      name: "Suresh M",
      phone: "9346578901",
      address: "88 Cross Cut Road, Gandhipuram, Coimbatore",
      occupation: "Textile Trader",
      status: "active",
      createdBy: admin._id,
    },
    {
      customerCode: "CUST-0003",
      name: "Karthik R",
      phone: "9360012345",
      address: "22 West Masi Street, Madurai",
      occupation: "Transport Contractor",
      status: "active",
      createdBy: admin._id,
    },
    {
      customerCode: "CUST-0004",
      name: "Priya S",
      phone: "9900011223",
      address: "5 Fairlands, Salem",
      occupation: "Boutique Owner",
      status: "active",
      createdBy: admin._id,
    },
  ]);

  await Counter.findByIdAndUpdate("customer", { seq: 4 }, { upsert: true });

  const todayKey = toBusinessDateKey(new Date(), "Asia/Kolkata");
  const todayUTC = parseBusinessDateUTC(todayKey, "Asia/Kolkata");
  const fourMonthsAgo = addMonthsUTC(todayUTC, -4);
  const twoMonthsAgo = addMonthsUTC(todayUTC, -2);
  const oneMonthAgo = addMonthsUTC(todayUTC, -1);

  const loan1 = await Loan.create({
    loanNumber: "LN-2026-0001",
    customerId: custDocs[0]._id,
    principalPaise: 50000000, // ₹5,00,000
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
    conventionConfirmed: true,
    conventionConfirmedAt: fourMonthsAgo,
    startDate: fourMonthsAgo,
    tenurePeriods: 12,
    nextDueDate: addMonthsUTC(fourMonthsAgo, 1),
    status: "active",
    outstandingPrincipalPaise: 50000000,
    createdBy: admin._id,
  });

  const loan2 = await Loan.create({
    loanNumber: "LN-2026-0002",
    customerId: custDocs[1]._id,
    principalPaise: 30000000, // ₹3,00,000
    ratePercent: 18,
    ratePeriod: "per_year",
    collectionFrequency: "monthly",
    interestMethod: "simple_reducing",
    collectionType: "interest_only",
    dayCountConvention: "actual_365",
    roundingMode: "nearest_rupee",
    gracePeriodDays: 5,
    lateFeeEnabled: false,
    lateFeeType: "none",
    lateFeeValue: 0,
    allocationOrder: "interest_first",
    earlySettlementRule: "pro_rata_days",
    conventionConfirmed: true,
    conventionConfirmedAt: twoMonthsAgo,
    startDate: twoMonthsAgo,
    tenurePeriods: 12,
    nextDueDate: addMonthsUTC(twoMonthsAgo, 1),
    status: "active",
    outstandingPrincipalPaise: 30000000,
    createdBy: admin._id,
  });

  const loan3 = await Loan.create({
    loanNumber: "LN-2026-0003",
    customerId: custDocs[3]._id,
    principalPaise: 25000000, // ₹2,50,000
    ratePercent: 1.5,
    ratePeriod: "per_month",
    collectionFrequency: "monthly",
    interestMethod: "simple_original",
    collectionType: "interest_only",
    dayCountConvention: "30_360",
    roundingMode: "nearest_rupee",
    gracePeriodDays: 3,
    lateFeeEnabled: false,
    lateFeeType: "none",
    lateFeeValue: 0,
    allocationOrder: "fees_interest_principal",
    earlySettlementRule: "pro_rata_days",
    conventionConfirmed: true,
    conventionConfirmedAt: oneMonthAgo,
    startDate: oneMonthAgo,
    tenurePeriods: 12,
    nextDueDate: addMonthsUTC(oneMonthAgo, 1),
    status: "active",
    outstandingPrincipalPaise: 25000000,
    createdBy: admin._id,
  });

  await Counter.findByIdAndUpdate("loan_2026", { seq: 3 }, { upsert: true });

  // Sample immutable payments on loan1
  await Payment.create([
    {
      receiptNumber: "SLM-RCP-2026-0001",
      loanId: loan1._id,
      customerId: custDocs[0]._id,
      entryKind: "payment",
      paymentType: "interest",
      amountPaise: 1000000, // ₹10,000
      principalAllocatedPaise: 0,
      interestAllocatedPaise: 1000000,
      feeAllocatedPaise: 0,
      creditAppliedPaise: 0,
      paymentDate: addMonthsUTC(fourMonthsAgo, 1),
      method: "cash",
      notes: "Month 1 interest",
      createdBy: admin._id,
      createdByName: admin.name,
    },
    {
      receiptNumber: "SLM-RCP-2026-0002",
      loanId: loan1._id,
      customerId: custDocs[0]._id,
      entryKind: "payment",
      paymentType: "principal",
      amountPaise: 5000000, // ₹50,000 part principal
      principalAllocatedPaise: 5000000,
      interestAllocatedPaise: 0,
      feeAllocatedPaise: 0,
      creditAppliedPaise: 0,
      paymentDate: addMonthsUTC(fourMonthsAgo, 2),
      method: "bank_transfer",
      reference: "NEFT-882190",
      notes: "Part principal repayment",
      createdBy: admin._id,
      createdByName: admin.name,
    },
    {
      receiptNumber: "SLM-RCP-2026-0003",
      loanId: loan1._id,
      customerId: custDocs[0]._id,
      entryKind: "payment",
      paymentType: "interest",
      amountPaise: 900000, // ₹9,000 on reduced ₹4,50,000
      principalAllocatedPaise: 0,
      interestAllocatedPaise: 900000,
      feeAllocatedPaise: 0,
      creditAppliedPaise: 0,
      paymentDate: addMonthsUTC(fourMonthsAgo, 3),
      method: "upi",
      reference: "UPI-441092",
      notes: "Month 3 interest on reduced principal",
      createdBy: admin._id,
      createdByName: admin.name,
    },
  ]);

  await Counter.findByIdAndUpdate("receipt_2026", { seq: 3 }, { upsert: true });

  // Reconcile seeded loans
  for (const loan of [loan1, loan2, loan3]) {
    const entries = await Payment.find({ loanId: loan._id })
      .sort({ paymentDate: 1, createdAt: 1 })
      .lean();
    const rec = reconcileLoanFromLedger({
      loan: {
        principalPaise: loan.principalPaise,
        ratePercent: loan.ratePercent,
        ratePeriod: loan.ratePeriod,
        collectionFrequency: loan.collectionFrequency,
        interestMethod: loan.interestMethod,
        dayCountConvention: loan.dayCountConvention,
        roundingMode: loan.roundingMode,
        gracePeriodDays: loan.gracePeriodDays,
        allocationOrder: loan.allocationOrder,
        earlySettlementRule: loan.earlySettlementRule,
        startDate: loan.startDate,
        tenurePeriods: loan.tenurePeriods,
      },
      entries: entries.map((e) => ({
        _id: String(e._id),
        entryKind: e.entryKind,
        paymentType: e.paymentType,
        amountPaise: e.amountPaise,
        principalAllocatedPaise: e.principalAllocatedPaise,
        interestAllocatedPaise: e.interestAllocatedPaise,
        feeAllocatedPaise: e.feeAllocatedPaise,
        creditAppliedPaise: e.creditAppliedPaise,
        paymentDate: e.paymentDate,
      })),
      asOfDate: todayKey,
      timeZone: "Asia/Kolkata",
    });

    loan.outstandingPrincipalPaise = rec.outstandingPrincipalPaise;
    loan.totalPrincipalPaidPaise = rec.totalPrincipalPaidPaise;
    loan.totalInterestPaidPaise = rec.totalInterestPaidPaise;
    loan.lastPaymentDate = rec.lastPaymentDate;
    loan.nextDueDate = rec.nextDueDate;
    loan.status = rec.status;
    await loan.save();
  }

  await syncLoanReminders();
  console.log("Seed completed successfully with sample customers, loans, payments, and reminders.");
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error("Seed error:", err);
  process.exit(1);
});
