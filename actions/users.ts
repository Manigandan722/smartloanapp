"use server";

import { revalidatePath } from "next/cache";
import { connectDB } from "@/lib/mongodb";
import { hashPassword, requireSuperadmin } from "@/lib/auth";
import { User } from "@/models/User";
import {
  createUserSchema,
  updateUserSchema,
  type CreateUserInput,
  type UpdateUserInput,
} from "@/schemas/user";
import { resolveUserPermissions } from "@/lib/permissions";
import { recordAuditLog } from "@/lib/audit";
import { getBusinessSettings } from "@/lib/settings-helper";
import { formatBusinessDateTime } from "@/lib/timezone";

export async function listUsers() {
  await requireSuperadmin();
  await connectDB();

  const settings = await getBusinessSettings();
  const timeZone = settings.timezone || "Asia/Kolkata";

  const users = await User.find({})
    .select("name email role permissions isActive lastLoginAt createdAt")
    .sort({ createdAt: 1 })
    .lean();

  return users.map((u) => ({
    id: String(u._id),
    name: u.name,
    email: u.email,
    role: u.role,
    permissions: resolveUserPermissions(u.role, u.permissions),
    isActive: u.isActive,
    lastLoginAt: u.lastLoginAt
      ? formatBusinessDateTime(u.lastLoginAt, timeZone)
      : null,
    createdAt: formatBusinessDateTime(u.createdAt, timeZone),
  }));
}

export async function createUserAction(input: CreateUserInput) {
  const actor = await requireSuperadmin();
  const parsed = createUserSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message || "Invalid user data",
    };
  }

  await connectDB();
  const existing = await User.findOne({
    email: parsed.data.email.toLowerCase(),
  }).lean();
  if (existing) {
    return {
      ok: false as const,
      error: `A user with email ${parsed.data.email} already exists`,
    };
  }

  const effectivePermissions = resolveUserPermissions(
    parsed.data.role,
    parsed.data.permissions
  );

  const created = await User.create({
    name: parsed.data.name,
    email: parsed.data.email.toLowerCase(),
    passwordHash: await hashPassword(parsed.data.password),
    role: parsed.data.role,
    permissions: effectivePermissions,
    isActive: parsed.data.isActive,
  });

  await recordAuditLog({
    actor,
    action: "USER_CREATED",
    entityType: "user",
    entityId: String(created._id),
    summary: `Superadmin created ${created.role} user ${created.name} (${created.email}) with ${effectivePermissions.length} authorizations`,
    metadata: {
      email: created.email,
      role: created.role,
      permissions: effectivePermissions,
      isActive: created.isActive,
    },
  });

  revalidatePath("/users");
  revalidatePath("/settings");
  return { ok: true as const, id: String(created._id) };
}

export async function updateUserAuthorizationAction(input: UpdateUserInput) {
  const actor = await requireSuperadmin();
  const parsed = updateUserSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message || "Invalid user authorization update",
    };
  }

  await connectDB();
  const user = await User.findById(parsed.data.userId);
  if (!user) {
    return { ok: false as const, error: "User not found" };
  }

  // Prevent locking out the last active superadmin
  const isCurrentSuperadmin = user.role === "superadmin" && user.isActive;
  const staysActiveSuperadmin =
    parsed.data.role === "superadmin" && parsed.data.isActive;
  if (isCurrentSuperadmin && !staysActiveSuperadmin) {
    const otherSuperadmins = await User.countDocuments({
      _id: { $ne: user._id },
      role: "superadmin",
      isActive: true,
    });
    if (otherSuperadmins === 0) {
      return {
        ok: false as const,
        error:
          "Cannot deactivate or downgrade the only active Superadmin account.",
      };
    }
  }

  const effectivePermissions = resolveUserPermissions(
    parsed.data.role,
    parsed.data.permissions
  );

  user.name = parsed.data.name;
  user.role = parsed.data.role;
  user.permissions = effectivePermissions;
  user.isActive = parsed.data.isActive;
  if (parsed.data.newPassword && parsed.data.newPassword.trim().length >= 6) {
    user.passwordHash = await hashPassword(parsed.data.newPassword.trim());
  }
  await user.save();

  await recordAuditLog({
    actor,
    action: "USER_AUTHORIZATION_UPDATED",
    entityType: "user",
    entityId: String(user._id),
    summary: `Updated authorizations for ${user.name} (${user.role}, active: ${user.isActive}, permissions: ${effectivePermissions.length})`,
    metadata: {
      email: user.email,
      role: user.role,
      permissions: effectivePermissions,
      isActive: user.isActive,
      passwordReset: Boolean(parsed.data.newPassword?.trim()),
    },
  });

  revalidatePath("/users");
  revalidatePath("/settings");
  return { ok: true as const };
}
