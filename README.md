# Smart Loan Manager

Web-based loan management, collection ledger, reminder, and financial reporting application built with **Next.js App Router + TypeScript + Mongoose + MongoDB Atlas** (no separate Express backend).

## Key Features

- **Dashboard**: Total customers, active principal portfolio, period-filtered interest collected, pending/overdue dues, stacked BarChart (`Collection Overview`), Donut (`Loan Status`), and Upcoming Reminders.
- **Customer Management**: Searchable customer register, customer profiles, active/closed loans, and downloadable PDF & Excel customer statements.
- **Loan Management**: Explicit separation of **rate period** (`per_month` vs `per_year`) and **collection frequency** (`monthly` vs `yearly`), simple interest on original vs reducing principal, day-count conventions (`30/360`, `Actual/365`, `Actual/Actual` leap-year aware), rounding rules, allocation order, early settlement rules, and mandatory pre-save convention confirmation.
- **Immutable Payment Ledger & Settlements**: Integer-paise financial math, unique receipt numbers (`SLM-RCP-YYYY-NNNN`), PDF receipts, dated settlement quotes, atomic MongoDB transactions, and immutable reversal entries (never mutating/deleting historical payments).
- **Reminders & Scheduled Cron**: In-app upcoming/due-today/overdue queue, WhatsApp deep-link templates, and protected `/api/cron/reminders` endpoint for Vercel Cron.
- **Reports & Exports**: Daily/monthly collections, interest income vs principal repayment, outstanding portfolio & unpaid interest, and customer statements with PDF (`jsPDF`) and Excel (`.xlsx` via `ExcelJS`) downloads.

## Setup Instructions

1. **Configure Environment Variables**
   Copy `.env.example` to `.env.local` and fill in your MongoDB Atlas credentials and strong secrets:

   ```bash
   cp .env.example .env.local
   ```

   Required variables:
   - `MONGODB_URI`: MongoDB Atlas SRV connection string (server-only)
   - `AUTH_SECRET`: Cryptographically random 32+ character secret
   - `CRON_SECRET`: Bearer token for `/api/cron/reminders`

2. **Seed Initial Admin & Sample Data**

   ```bash
   npm run seed
   ```

   Default seeded admin credentials come from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` in `.env.local`.

3. **Run Locally**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

4. **Run Automated Tests & Typecheck**

   ```bash
   npm run typecheck
   npm test
   npm run build
   ```

## Security & Legal Notice

- MongoDB credentials and all database access remain strictly on the server (`Server Actions`, `Route Handlers`, and `Server Components`).
- Every protected route and Server Action verifies the signed `httpOnly` JWT session cookie.
- Before using for real lending, verify applicable Tamil Nadu and Indian money-lending, interest-rate cap, licensing, KYC, privacy, tax, and record-retention requirements with a qualified local professional.
