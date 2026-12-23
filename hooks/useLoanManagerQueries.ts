"use client";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { createCustomer, updateCustomer } from "@/actions/customers";
import {
  createLoan,
  getSettlementQuoteAction,
  modifyLoan,
  reconcileLoanAction,
} from "@/actions/loans";
import { recordPayment, reversePayment } from "@/actions/payments";
import { recordWalletAdjustment } from "@/actions/wallet";
import { createUserAction, updateUserAuthorizationAction } from "@/actions/users";
import {
  runReminderSyncAction,
  updateReminderStatusAction,
} from "@/actions/reminders";
import { updateBusinessSettings } from "@/actions/settings";
import type { CustomerInput } from "@/schemas/customer";
import type { CreateLoanInput, ModifyLoanInput } from "@/schemas/loan";
import type { RecordPaymentInput, ReversePaymentInput } from "@/schemas/payment";
import type { UpdateReminderStatusInput } from "@/schemas/reminder";
import type { SettingsInput } from "@/schemas/settings";
import type { WalletAdjustmentInput } from "@/schemas/wallet";
import type { CreateUserInput, UpdateUserInput } from "@/schemas/user";
import type { DashboardData } from "@/components/dashboard/DashboardClient";
import type { CustomerRow } from "@/components/customers/CustomersClient";
import type { LoanRow } from "@/components/loans/LoansClient";
import type { PaymentRow } from "@/components/payments/PaymentsClient";
import type { ReminderRow } from "@/components/reminders/RemindersClient";
import type { ReportPayload } from "@/components/reports/ReportsClient";
import type { WalletPayload } from "@/components/wallet/WalletClient";
import type { UserRow } from "@/components/users/UsersClient";
import type { SettlementQuote } from "@/types";

export const queryKeys = {
  dashboard: (period: string) => ["dashboard", period] as const,
  customers: (search: string) => ["customers", search] as const,
  loans: (status: string, search: string) => ["loans", status, search] as const,
  settlementQuote: (loanId: string, asOfDate: string) =>
    ["settlementQuote", loanId, asOfDate] as const,
  payments: (search: string) => ["payments", search] as const,
  reminders: () => ["reminders"] as const,
  wallet: (type: string, search: string) => ["wallet", type, search] as const,
  users: () => ["users"] as const,
  reports: (params: {
    reportType: string;
    fromDate: string;
    toDate: string;
    customerId: string;
  }) => ["reports", params] as const,
};

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { credentials: "same-origin" });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return res.json();
}

export function useDashboardQuery(
  period: "this_month" | "this_year" | "all_time",
  initialData: DashboardData,
  useInitial: boolean
) {
  return useQuery({
    queryKey: queryKeys.dashboard(period),
    queryFn: () =>
      fetchJson<DashboardData>(
        `/api/data/dashboard?period=${encodeURIComponent(period)}`
      ),
    initialData: useInitial ? initialData : undefined,
    placeholderData: keepPreviousData,
  });
}

export function useCustomersQuery(
  search: string,
  initialData: CustomerRow[],
  useInitial: boolean
) {
  return useQuery({
    queryKey: queryKeys.customers(search),
    queryFn: () =>
      fetchJson<CustomerRow[]>(
        `/api/data/customers${search ? `?q=${encodeURIComponent(search)}` : ""}`
      ),
    initialData: useInitial ? initialData : undefined,
    placeholderData: keepPreviousData,
  });
}

export function useCreateCustomerMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CustomerInput) => createCustomer(input),
    onSuccess: (res) => {
      if (res.ok) {
        qc.invalidateQueries({ queryKey: ["customers"] });
        qc.invalidateQueries({ queryKey: ["dashboard"] });
      }
    },
  });
}

export function useUpdateCustomerMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: CustomerInput }) =>
      updateCustomer(id, input),
    onSuccess: (res) => {
      if (res.ok) {
        qc.invalidateQueries({ queryKey: ["customers"] });
        qc.invalidateQueries({ queryKey: ["dashboard"] });
      }
    },
  });
}

export function useLoansQuery(
  status: string,
  search: string,
  initialData: LoanRow[],
  useInitial: boolean
) {
  return useQuery({
    queryKey: queryKeys.loans(status, search),
    queryFn: () => {
      const sp = new URLSearchParams();
      if (status && status !== "all") sp.set("status", status);
      if (search) sp.set("q", search);
      const qs = sp.toString();
      return fetchJson<LoanRow[]>(`/api/data/loans${qs ? `?${qs}` : ""}`);
    },
    initialData: useInitial ? initialData : undefined,
    placeholderData: keepPreviousData,
  });
}

export function useCreateLoanMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateLoanInput) => createLoan(input),
    onSuccess: (res) => {
      if (res.ok) {
        qc.invalidateQueries({ queryKey: ["loans"] });
        qc.invalidateQueries({ queryKey: ["customers"] });
        qc.invalidateQueries({ queryKey: ["payments"] });
        qc.invalidateQueries({ queryKey: ["dashboard"] });
        qc.invalidateQueries({ queryKey: ["wallet"] });
        qc.invalidateQueries({ queryKey: ["reminders"] });
      }
    },
  });
}

export function useModifyLoanMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ModifyLoanInput) => modifyLoan(input),
    onSuccess: (res) => {
      if (res.ok) {
        qc.invalidateQueries({ queryKey: ["loans"] });
        qc.invalidateQueries({ queryKey: ["customers"] });
        qc.invalidateQueries({ queryKey: ["payments"] });
        qc.invalidateQueries({ queryKey: ["dashboard"] });
        qc.invalidateQueries({ queryKey: ["wallet"] });
        qc.invalidateQueries({ queryKey: ["reminders"] });
        qc.invalidateQueries({ queryKey: ["reports"] });
        qc.invalidateQueries({ queryKey: ["settlementQuote"] });
      }
    },
  });
}

export function useSettlementQuoteQuery(
  loanId: string,
  asOfDate: string,
  initialQuote?: SettlementQuote,
  useInitial: boolean = false
) {
  return useQuery({
    queryKey: queryKeys.settlementQuote(loanId, asOfDate),
    queryFn: async () => {
      const res = await getSettlementQuoteAction(loanId, asOfDate);
      if (!res.ok) throw new Error(res.error);
      return res.quote;
    },
    initialData: useInitial ? initialQuote : undefined,
    enabled: Boolean(loanId && asOfDate),
    placeholderData: keepPreviousData,
  });
}

export function useReconcileLoanMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (loanId: string) => reconcileLoanAction(loanId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["loans"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["settlementQuote"] });
    },
  });
}

export function usePaymentsQuery(
  search: string,
  initialData: PaymentRow[],
  useInitial: boolean
) {
  return useQuery({
    queryKey: queryKeys.payments(search),
    queryFn: () =>
      fetchJson<PaymentRow[]>(
        `/api/data/payments${search ? `?q=${encodeURIComponent(search)}` : ""}`
      ),
    initialData: useInitial ? initialData : undefined,
    placeholderData: keepPreviousData,
  });
}

export function useRecordPaymentMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: RecordPaymentInput) => recordPayment(input),
    onSuccess: (res) => {
      if (res.ok) {
        qc.invalidateQueries({ queryKey: ["payments"] });
        qc.invalidateQueries({ queryKey: ["loans"] });
        qc.invalidateQueries({ queryKey: ["dashboard"] });
        qc.invalidateQueries({ queryKey: ["wallet"] });
        qc.invalidateQueries({ queryKey: ["reminders"] });
        qc.invalidateQueries({ queryKey: ["reports"] });
        qc.invalidateQueries({ queryKey: ["settlementQuote"] });
      }
    },
  });
}

export function useReversePaymentMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ReversePaymentInput) => reversePayment(input),
    onSuccess: (res) => {
      if (res.ok) {
        qc.invalidateQueries({ queryKey: ["payments"] });
        qc.invalidateQueries({ queryKey: ["loans"] });
        qc.invalidateQueries({ queryKey: ["dashboard"] });
        qc.invalidateQueries({ queryKey: ["wallet"] });
        qc.invalidateQueries({ queryKey: ["reminders"] });
        qc.invalidateQueries({ queryKey: ["reports"] });
        qc.invalidateQueries({ queryKey: ["settlementQuote"] });
      }
    },
  });
}

export function useRemindersQuery(initialData: ReminderRow[]) {
  return useQuery({
    queryKey: queryKeys.reminders(),
    queryFn: () => fetchJson<ReminderRow[]>("/api/data/reminders"),
    initialData,
  });
}

export function useSyncRemindersMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => runReminderSyncAction(),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reminders"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useUpdateReminderMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateReminderStatusInput) =>
      updateReminderStatusAction(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reminders"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useReportsQuery(
  params: {
    reportType: "collection" | "interest_income" | "outstanding" | "customer_statement";
    fromDate: string;
    toDate: string;
    customerId: string;
  },
  initialData: ReportPayload,
  useInitial: boolean
) {
  return useQuery({
    queryKey: queryKeys.reports(params),
    queryFn: () => {
      const sp = new URLSearchParams({
        type: params.reportType,
        from: params.fromDate,
        to: params.toDate,
      });
      if (params.customerId) sp.set("customerId", params.customerId);
      return fetchJson<ReportPayload>(`/api/data/reports?${sp.toString()}`);
    },
    initialData: useInitial ? initialData : undefined,
    placeholderData: keepPreviousData,
  });
}

export function useUpdateSettingsMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SettingsInput) => updateBusinessSettings(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["loans"] });
      qc.invalidateQueries({ queryKey: ["reminders"] });
    },
  });
}

export function useWalletQuery(
  type: string,
  search: string,
  initialData?: WalletPayload,
  useInitial: boolean = false,
  enabled: boolean = true
) {
  return useQuery({
    queryKey: queryKeys.wallet(type, search),
    queryFn: () => {
      const sp = new URLSearchParams();
      if (type && type !== "all") sp.set("type", type);
      if (search) sp.set("q", search);
      const qs = sp.toString();
      return fetchJson<WalletPayload>(`/api/data/wallet${qs ? `?${qs}` : ""}`);
    },
    initialData: useInitial ? initialData : undefined,
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useUsersQuery(initialData: UserRow[]) {
  return useQuery({
    queryKey: queryKeys.users(),
    queryFn: () => fetchJson<UserRow[]>("/api/data/users"),
    initialData,
  });
}

export function useCreateUserMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateUserInput) => createUserAction(input),
    onSuccess: (res) => {
      if (res.ok) {
        qc.invalidateQueries({ queryKey: ["users"] });
        qc.invalidateQueries({ queryKey: ["settings"] });
      }
    },
  });
}

export function useUpdateUserAuthorizationMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateUserInput) => updateUserAuthorizationAction(input),
    onSuccess: (res) => {
      if (res.ok) {
        qc.invalidateQueries({ queryKey: ["users"] });
        qc.invalidateQueries({ queryKey: ["settings"] });
      }
    },
  });
}

export function useWalletAdjustmentMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: WalletAdjustmentInput) => recordWalletAdjustment(input),
    onSuccess: (res) => {
      if (res.ok) {
        qc.invalidateQueries({ queryKey: ["wallet"] });
        qc.invalidateQueries({ queryKey: ["dashboard"] });
        qc.invalidateQueries({ queryKey: ["loans"] });
      }
    },
  });
}
