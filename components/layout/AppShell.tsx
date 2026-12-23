"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useIsFetching, useIsMutating, useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Users,
  Landmark,
  ReceiptIndianRupee,
  BellRing,
  BarChart3,
  Settings,
  Search,
  Bell,
  LogOut,
  Menu,
  X,
  Sprout,
  Loader2,
  Wallet,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { hasPermission } from "@/lib/permissions";
import type { SessionUser, UserPermission } from "@/types";

const NAV_ITEMS: Array<{
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  permission?: UserPermission;
  superadminOnly?: boolean;
}> = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, permission: "dashboard:view" },
  { href: "/wallet", label: "Wallet / Cash", icon: Wallet, permission: "wallet:view" },
  { href: "/customers", label: "Customers", icon: Users, permission: "customers:view" },
  { href: "/loans", label: "Loans", icon: Landmark, permission: "loans:view" },
  { href: "/payments", label: "Payments", icon: ReceiptIndianRupee, permission: "payments:view" },
  { href: "/reminders", label: "Reminders", icon: BellRing, permission: "reminders:view" },
  { href: "/reports", label: "Reports", icon: BarChart3, permission: "reports:view" },
  { href: "/settings", label: "Settings", icon: Settings, permission: "settings:manage" },
  { href: "/users", label: "Users & Access", icon: ShieldCheck, superadminOnly: true },
];

export function AppShell({
  user,
  businessName,
  pendingReminderCount,
  children,
}: {
  user: SessionUser;
  businessName: string;
  pendingReminderCount: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const isFetchingCount = useIsFetching();
  const isMutatingCount = useIsMutating();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [navigatingTo, setNavigatingTo] = React.useState<string | null>(null);

  React.useEffect(() => {
    setNavigatingTo(null);
  }, [pathname]);

  React.useEffect(() => {
    if (!navigatingTo) return;
    const timer = setTimeout(() => setNavigatingTo(null), 8000);
    return () => clearTimeout(timer);
  }, [navigatingTo]);

  const isBusy = Boolean(navigatingTo) || isFetchingCount > 0 || isMutatingCount > 0;

  const handleGlobalSearch = React.useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const q = searchQuery.trim();
      if (q) {
        router.push(`/customers?q=${encodeURIComponent(q)}`);
      } else {
        router.push("/customers");
      }
    },
    [router, searchQuery]
  );

  const handleLogout = React.useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    queryClient.clear();
    router.push("/login");
    router.refresh();
  }, [queryClient, router]);

  const handlePrefetchRoute = React.useCallback(
    (href: string) => {
      router.prefetch(href);
    },
    [router]
  );

  const initial = user.name.trim().charAt(0).toUpperCase() || "A";

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#064E3B] text-white">
      {/* Brand */}
      <div className="flex items-center gap-3 px-5 py-5 border-b border-emerald-800/70">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-sm">
          <Sprout className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold leading-tight tracking-tight truncate">
            {businessName || "Smart Loan Manager"}
          </p>
          <p className="text-[11px] text-emerald-200/80">Lending &amp; Ledger</p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 px-3 py-4 overflow-y-auto">
        {NAV_ITEMS.filter((item) => {
          if (item.superadminOnly) return user.role === "superadmin";
          if (item.permission) return hasPermission(user, item.permission);
          return true;
        }).map((item) => {
          const isActive =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          const isNavigatingItem = navigatingTo === item.href && !isActive;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onMouseEnter={() => handlePrefetchRoute(item.href)}
              onClick={() => {
                setMobileOpen(false);
                if (!isActive) {
                  setNavigatingTo(item.href);
                }
              }}
              className={cn(
                "flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors",
                isActive
                  ? "bg-emerald-500 text-white shadow-sm"
                  : isNavigatingItem
                    ? "bg-emerald-800 text-white"
                    : "text-emerald-100/85 hover:bg-emerald-800/70 hover:text-white"
              )}
            >
              <span className="flex items-center gap-3">
                {isNavigatingItem ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                ) : (
                  <Icon className="h-4 w-4 shrink-0" />
                )}
                {item.label}
              </span>
              {item.href === "/reminders" && pendingReminderCount > 0 && (
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                    isActive
                      ? "bg-white text-emerald-700"
                      : "bg-red-500 text-white"
                  )}
                >
                  {pendingReminderCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Bottom User Profile */}
      <div className="border-t border-emerald-800/70 p-3.5">
        <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-900/60 px-3 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-500/30 border border-emerald-400/40 text-sm font-bold text-white">
              {initial}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{user.name}</p>
              <p className="text-[11px] text-emerald-200/80 capitalize">{user.role}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="rounded-lg p-1.5 text-emerald-200 hover:bg-emerald-800 hover:text-white transition cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F3F7F5]">
      {/* Top Progress Bar during route navigation or data sync */}
      {isBusy && (
        <div
          className="fixed top-0 left-0 right-0 z-50 h-1 overflow-hidden bg-emerald-100"
          role="progressbar"
          aria-label="Loading"
        >
          <div className="h-full w-1/2 bg-emerald-500 animate-[pulse_0.9s_ease-in-out_infinite] translate-x-1/2 rounded-full" />
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[80vw] h-full shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-emerald-100 hover:bg-emerald-800"
              aria-label="Close navigation"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/95 backdrop-blur px-4 sm:px-6">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <form
              onSubmit={handleGlobalSearch}
              className="relative flex-1 max-w-md hidden sm:block"
            >
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search customer (name / mobile)..."
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </form>
          </div>

          <div className="flex items-center gap-3">
            {isBusy && (
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {navigatingTo ? "Opening screen..." : "Syncing data..."}
              </span>
            )}
            <Link
              href="/reminders"
              className="relative rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition"
              title="View Reminders"
            >
              <Bell className="h-4 w-4" />
              {pendingReminderCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                  {pendingReminderCount}
                </span>
              )}
            </Link>
            <div className="hidden md:flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span className="text-xs font-medium text-slate-700">{user.name}</span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
