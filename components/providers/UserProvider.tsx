"use client";

import * as React from "react";
import type { SessionUser, UserPermission } from "@/types";
import { hasPermission } from "@/lib/permissions";

const UserContext = React.createContext<SessionUser | null>(null);

export function UserProvider({
  user,
  children,
}: {
  user: SessionUser;
  children: React.ReactNode;
}) {
  return <UserContext.Provider value={user}>{children}</UserContext.Provider>;
}

export function useSessionUser(): SessionUser | null {
  return React.useContext(UserContext);
}

export function useHasPermission(permission: UserPermission): boolean {
  const user = useSessionUser();
  return hasPermission(user, permission);
}
