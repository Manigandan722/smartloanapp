import { cache } from "react";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/mongodb";
import { User } from "@/models/User";
import {
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifySessionToken,
  getTokenSessionUser,
} from "@/lib/session";
import {
  hasAnyPermission,
  hasPermission,
  resolveUserPermissions,
} from "@/lib/permissions";
import type { SessionUser, UserPermission, UserRole } from "@/types";

export { SESSION_COOKIE_NAME, signSessionToken, verifySessionToken };

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/**
 * Resolves the signed-in user against live MongoDB state (cached per request)
 * so role changes, authorization updates, or deactivation take effect immediately.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const tokenUser = await getTokenSessionUser();
  if (!tokenUser) return null;

  await connectDB();
  const dbUser = await User.findById(tokenUser.id)
    .select("name email role permissions isActive")
    .lean();

  if (!dbUser || !dbUser.isActive) {
    return null;
  }

  const role = dbUser.role as UserRole;
  return {
    id: String(dbUser._id),
    name: dbUser.name,
    email: dbUser.email,
    role,
    permissions: resolveUserPermissions(role, dbUser.permissions),
  };
});

export async function requireAuth(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    throw new Error("Unauthorized: Authentication required");
  }
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireAuth();
  if (user.role !== "admin" && user.role !== "superadmin") {
    throw new Error("Forbidden: Admin access required");
  }
  return user;
}

export async function requireSuperadmin(): Promise<SessionUser> {
  const user = await requireAuth();
  if (user.role !== "superadmin") {
    throw new Error("Forbidden: Superadmin access required");
  }
  return user;
}

export async function requirePermission(
  permission: UserPermission
): Promise<SessionUser> {
  const user = await requireAuth();
  if (!hasPermission(user, permission)) {
    throw new Error(`Forbidden: Missing authorization (${permission})`);
  }
  return user;
}

export async function requireAnyPermission(
  permissions: UserPermission[]
): Promise<SessionUser> {
  const user = await requireAuth();
  if (!hasAnyPermission(user, permissions)) {
    throw new Error(
      `Forbidden: Missing authorization (${permissions.join(" or ")})`
    );
  }
  return user;
}
