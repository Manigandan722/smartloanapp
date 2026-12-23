import type { SessionUser, UserPermission, UserRole } from "@/types";

export const ALL_PERMISSIONS: readonly UserPermission[] = [
  "dashboard:view",
  "wallet:view",
  "wallet:manage",
  "customers:view",
  "customers:manage",
  "loans:view",
  "loans:create",
  "loans:modify",
  "payments:view",
  "payments:record",
  "payments:reverse",
  "reminders:view",
  "reminders:manage",
  "reports:view",
  "settings:manage",
] as const;

const PERMISSION_SET = new Set<string>(ALL_PERMISSIONS);

export const DEFAULT_ADMIN_PERMISSIONS: UserPermission[] = [...ALL_PERMISSIONS];

export const DEFAULT_STAFF_PERMISSIONS: UserPermission[] = [
  "dashboard:view",
  "customers:view",
  "loans:view",
  "payments:view",
  "payments:record",
  "reminders:view",
];

export const PERMISSION_GROUPS: Array<{
  group: string;
  items: Array<{ key: UserPermission; label: string; description: string }>;
}> = [
  {
    group: "Dashboard",
    items: [
      {
        key: "dashboard:view",
        label: "View Dashboard",
        description: "Access portfolio KPIs, charts, and upcoming dues summary",
      },
    ],
  },
  {
    group: "Wallet & Cash Drawer",
    items: [
      {
        key: "wallet:view",
        label: "View Wallet & Balance",
        description: "View available cash in drawer and wallet ledger entries",
      },
      {
        key: "wallet:manage",
        label: "Deposit / Withdraw Cash",
        description: "Add capital or withdraw cash from the business wallet",
      },
    ],
  },
  {
    group: "Customers",
    items: [
      {
        key: "customers:view",
        label: "View Customers",
        description: "View customer directory, profiles, and customer statements",
      },
      {
        key: "customers:manage",
        label: "Create & Edit Customers",
        description: "Add new customers and update customer details",
      },
    ],
  },
  {
    group: "Loans",
    items: [
      {
        key: "loans:view",
        label: "View Loans & Schedules",
        description: "View loan list, amortization schedules, and settlement quotes",
      },
      {
        key: "loans:create",
        label: "Create / Issue Loans",
        description: "Issue new loans with fees, deposits, and EMI/interest terms",
      },
      {
        key: "loans:modify",
        label: "Modify & Reconcile Loans",
        description: "Modify loan terms, record prior reductions, and reconcile ledgers",
      },
    ],
  },
  {
    group: "Payments & Ledger",
    items: [
      {
        key: "payments:view",
        label: "View Payments & Receipts",
        description: "Browse payment ledger and download PDF receipts",
      },
      {
        key: "payments:record",
        label: "Record Payments & Settlements",
        description: "Collect interest, principal, EMI, partial payments, and settlements",
      },
      {
        key: "payments:reverse",
        label: "Reverse Posted Payments",
        description: "Post offsetting reversal entries for erroneous payments",
      },
    ],
  },
  {
    group: "Reminders, Reports & Settings",
    items: [
      {
        key: "reminders:view",
        label: "View Reminders",
        description: "View upcoming, due-today, and overdue payment reminders",
      },
      {
        key: "reminders:manage",
        label: "Manage & Sync Reminders",
        description: "Run due-date sync and mark reminders sent/paid/dismissed",
      },
      {
        key: "reports:view",
        label: "View & Export Reports",
        description: "Access daily/monthly financial reports and PDF/Excel exports",
      },
      {
        key: "settings:manage",
        label: "Manage Settings & Audit Trail",
        description: "Edit business settings, calculation defaults, and view audit logs",
      },
    ],
  },
];

export const PERMISSION_PRESETS: Array<{
  id: string;
  label: string;
  role: "admin" | "staff";
  permissions: UserPermission[];
}> = [
  {
    id: "full_admin",
    label: "Full Operational Admin",
    role: "admin",
    permissions: [...ALL_PERMISSIONS],
  },
  {
    id: "collection_staff",
    label: "Collection Agent (View + Collect Payments)",
    role: "staff",
    permissions: [
      "dashboard:view",
      "customers:view",
      "loans:view",
      "payments:view",
      "payments:record",
      "reminders:view",
      "reminders:manage",
    ],
  },
  {
    id: "loan_officer",
    label: "Loan Officer (Customers + Issue Loans + Collect)",
    role: "staff",
    permissions: [
      "dashboard:view",
      "wallet:view",
      "customers:view",
      "customers:manage",
      "loans:view",
      "loans:create",
      "payments:view",
      "payments:record",
      "reminders:view",
    ],
  },
  {
    id: "auditor_readonly",
    label: "Read-Only Viewer / Auditor",
    role: "staff",
    permissions: [
      "dashboard:view",
      "wallet:view",
      "customers:view",
      "loans:view",
      "payments:view",
      "reminders:view",
      "reports:view",
    ],
  },
];

export function getDefaultPermissionsForRole(role: UserRole): UserPermission[] {
  if (role === "superadmin" || role === "admin") {
    return [...ALL_PERMISSIONS];
  }
  return [...DEFAULT_STAFF_PERMISSIONS];
}

export function resolveUserPermissions(
  role: UserRole,
  explicitPermissions?: string[] | null
): UserPermission[] {
  if (role === "superadmin") {
    return [...ALL_PERMISSIONS];
  }
  if (Array.isArray(explicitPermissions)) {
    const unique = new Set<UserPermission>();
    for (const p of explicitPermissions) {
      if (PERMISSION_SET.has(p)) {
        unique.add(p as UserPermission);
      }
    }
    return [...unique];
  }
  return getDefaultPermissionsForRole(role);
}

export function hasPermission(
  user: Pick<SessionUser, "role" | "permissions"> | null | undefined,
  permission: UserPermission
): boolean {
  if (!user) return false;
  if (user.role === "superadmin") return true;
  return Array.isArray(user.permissions) && user.permissions.includes(permission);
}

export function hasAnyPermission(
  user: Pick<SessionUser, "role" | "permissions"> | null | undefined,
  permissions: UserPermission[]
): boolean {
  if (!user) return false;
  if (user.role === "superadmin") return true;
  return permissions.some((p) => hasPermission(user, p));
}
