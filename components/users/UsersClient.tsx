"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ShieldCheck,
  UserPlus,
  UserCog,
  CheckCircle2,
  Ban,
  KeyRound,
} from "lucide-react";
import {
  ALL_PERMISSIONS,
  PERMISSION_GROUPS,
  PERMISSION_PRESETS,
  getDefaultPermissionsForRole,
} from "@/lib/permissions";
import {
  createUserSchema,
  updateUserSchema,
  type CreateUserInput,
  type UpdateUserInput,
} from "@/schemas/user";
import {
  useCreateUserMutation,
  useUpdateUserAuthorizationMutation,
  useUsersQuery,
} from "@/hooks/useLoanManagerQueries";
import type { UserPermission, UserRole } from "@/types";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Table, Td, Th } from "@/components/ui/table";
import { FetchingIndicator } from "@/components/ui/skeleton";

export interface UserRow {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  permissions: UserPermission[];
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export function UsersClient({
  initialUsers,
  currentUserId,
}: {
  initialUsers: UserRow[];
  currentUserId: string;
}) {
  const router = useRouter();
  const { data: users = initialUsers, isFetching } = useUsersQuery(initialUsers);
  const createUserMutation = useCreateUserMutation();
  const updateUserMutation = useUpdateUserAuthorizationMutation();

  const [createOpen, setCreateOpen] = React.useState(false);
  const [editingUser, setEditingUser] = React.useState<UserRow | null>(null);
  const [serverError, setServerError] = React.useState("");

  const createForm = useForm<CreateUserInput>({
    resolver: zodResolver(createUserSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
      role: "staff",
      permissions: getDefaultPermissionsForRole("staff"),
      isActive: true,
    },
  });

  const editForm = useForm<UpdateUserInput>({
    resolver: zodResolver(updateUserSchema),
  });

  const createRole = createForm.watch("role");
  const createPerms = createForm.watch("permissions");

  const editRole = editForm.watch("role");
  const editPerms = editForm.watch("permissions") || [];

  const openCreateModal = React.useCallback(() => {
    setServerError("");
    createForm.reset({
      name: "",
      email: "",
      password: "",
      role: "staff",
      permissions: getDefaultPermissionsForRole("staff"),
      isActive: true,
    });
    setCreateOpen(true);
  }, [createForm]);

  const openEditModal = React.useCallback(
    (u: UserRow) => {
      setServerError("");
      editForm.reset({
        userId: u.id,
        name: u.name,
        role: u.role,
        permissions: u.permissions,
        isActive: u.isActive,
        newPassword: "",
      });
      setEditingUser(u);
    },
    [editForm]
  );

  const toggleCreatePermission = (perm: UserPermission) => {
    if (createRole === "superadmin") return;
    const current = new Set(createPerms);
    if (current.has(perm)) current.delete(perm);
    else current.add(perm);
    createForm.setValue("permissions", [...current]);
  };

  const toggleEditPermission = (perm: UserPermission) => {
    if (editRole === "superadmin") return;
    const current = new Set(editPerms);
    if (current.has(perm)) current.delete(perm);
    else current.add(perm);
    editForm.setValue("permissions", [...current]);
  };

  const onCreateSubmit = async (values: CreateUserInput) => {
    setServerError("");
    const res = await createUserMutation.mutateAsync(values);
    if (!res.ok) {
      setServerError(res.error);
      return;
    }
    setCreateOpen(false);
    router.refresh();
  };

  const onEditSubmit = async (values: UpdateUserInput) => {
    setServerError("");
    const res = await updateUserMutation.mutateAsync(values);
    if (!res.ok) {
      setServerError(res.error);
      return;
    }
    setEditingUser(null);
    router.refresh();
  };

  const stats = React.useMemo(() => {
    const active = users.filter((u) => u.isActive).length;
    const superadmins = users.filter((u) => u.role === "superadmin").length;
    const adminsAndStaff = users.length - superadmins;
    return { total: users.length, active, superadmins, adminsAndStaff };
  }, [users]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-emerald-700" />
            Users &amp; Authorizations
          </h1>
          <p className="text-sm text-slate-500">
            Superadmin control panel: create staff/admin accounts, set roles, and assign exact module permissions.
          </p>
        </div>
        <Button onClick={openCreateModal}>
          <UserPlus className="h-4 w-4" />
          Create User
        </Button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card>
          <CardContent>
            <p className="text-xs text-slate-500">Total Accounts</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{stats.total}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-slate-500">Active Users</p>
            <p className="text-2xl font-bold text-emerald-700 mt-1">{stats.active}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-slate-500">Superadmins</p>
            <p className="text-2xl font-bold text-amber-700 mt-1">{stats.superadmins}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xs text-slate-500">Admins &amp; Staff</p>
            <p className="text-2xl font-bold text-blue-700 mt-1">
              {stats.adminsAndStaff}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Users Table */}
      <Card>
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <p className="text-sm font-semibold text-slate-800">
            Registered Users ({users.length})
          </p>
          <FetchingIndicator isFetching={isFetching} label="Refreshing users..." />
        </div>
        <Table>
          <thead>
            <tr>
              <Th>User</Th>
              <Th>Role</Th>
              <Th>Authorizations</Th>
              <Th>Last Sign-In (IST)</Th>
              <Th>Status</Th>
              <Th className="text-right">Action</Th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="hover:bg-slate-50/70">
                <Td>
                  <div className="font-semibold text-slate-900">
                    {u.name}
                    {u.id === currentUserId && (
                      <span className="ml-1.5 text-[10px] font-semibold text-emerald-700">
                        (You)
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">{u.email}</p>
                </Td>
                <Td>
                  <Badge
                    variant={
                      u.role === "superadmin"
                        ? "warning"
                        : u.role === "admin"
                          ? "success"
                          : "info"
                    }
                  >
                    {u.role.toUpperCase()}
                  </Badge>
                </Td>
                <Td className="text-xs">
                  {u.role === "superadmin" ? (
                    <span className="font-semibold text-amber-800">
                      Full System + User Management
                    </span>
                  ) : (
                    <div>
                      <span className="font-semibold text-slate-800">
                        {u.permissions.length} / {ALL_PERMISSIONS.length} permissions
                      </span>
                      <span className="block text-[11px] text-slate-500 truncate max-w-xs">
                        {u.permissions.length === 0
                          ? "No modules authorized"
                          : u.permissions.slice(0, 4).join(", ") +
                            (u.permissions.length > 4
                              ? ` +${u.permissions.length - 4} more`
                              : "")}
                      </span>
                    </div>
                  )}
                </Td>
                <Td className="text-xs text-slate-500 whitespace-nowrap">
                  {u.lastLoginAt || "Never"}
                </Td>
                <Td>
                  {u.isActive ? (
                    <Badge variant="success">
                      <CheckCircle2 className="h-3 w-3" />
                      ACTIVE
                    </Badge>
                  ) : (
                    <Badge variant="danger">
                      <Ban className="h-3 w-3" />
                      DISABLED
                    </Badge>
                  )}
                </Td>
                <Td className="text-right">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openEditModal(u)}
                  >
                    <UserCog className="h-3.5 w-3.5" />
                    Authorize / Edit
                  </Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      {/* Create User Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create New User Account"
        subtitle="Create a staff, admin, or superadmin user and select exact module authorizations."
        maxWidthClass="max-w-3xl"
      >
        <form
          onSubmit={createForm.handleSubmit(onCreateSubmit)}
          className="space-y-4"
        >
          {serverError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {serverError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="cu-name">Full Name *</Label>
              <Input id="cu-name" placeholder="e.g. Karthik Staff" {...createForm.register("name")} />
              {createForm.formState.errors.name && (
                <p className="mt-1 text-xs text-red-600">
                  {createForm.formState.errors.name.message}
                </p>
              )}
            </div>
            <div>
              <Label htmlFor="cu-email">Email Address *</Label>
              <Input
                id="cu-email"
                type="email"
                placeholder="staff@smartloanmanager.local"
                {...createForm.register("email")}
              />
              {createForm.formState.errors.email && (
                <p className="mt-1 text-xs text-red-600">
                  {createForm.formState.errors.email.message}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <Label htmlFor="cu-password">Password *</Label>
              <Input
                id="cu-password"
                type="password"
                placeholder="Minimum 6 characters"
                {...createForm.register("password")}
              />
              {createForm.formState.errors.password && (
                <p className="mt-1 text-xs text-red-600">
                  {createForm.formState.errors.password.message}
                </p>
              )}
            </div>
            <div>
              <Label htmlFor="cu-role">Role *</Label>
              <Select
                id="cu-role"
                {...createForm.register("role", {
                  onChange: (e) => {
                    const nextRole = e.target.value as UserRole;
                    createForm.setValue(
                      "permissions",
                      getDefaultPermissionsForRole(nextRole)
                    );
                  },
                })}
              >
                <option value="staff">Staff (Custom Authorizations)</option>
                <option value="admin">Admin (Operational Access)</option>
                <option value="superadmin">Superadmin (Full Control)</option>
              </Select>
            </div>
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                className="rounded border-slate-300 text-emerald-600"
                {...createForm.register("isActive")}
              />
              Account Active (Can Sign In)
            </label>
          </div>

          {/* Authorization Presets & Matrix */}
          <AuthorizationMatrix
            role={createRole}
            selected={createPerms}
            onToggle={toggleCreatePermission}
            onSelectAll={() => createForm.setValue("permissions", [...ALL_PERMISSIONS])}
            onClearAll={() => createForm.setValue("permissions", [])}
            onApplyPreset={(preset) => {
              createForm.setValue("role", preset.role);
              createForm.setValue("permissions", [...preset.permissions]);
            }}
          />

          <div className="flex justify-end gap-2.5 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={createForm.formState.isSubmitting}
            >
              {createForm.formState.isSubmitting ? "Creating..." : "Create User"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit User Authorizations Modal */}
      <Modal
        open={Boolean(editingUser)}
        onClose={() => setEditingUser(null)}
        title={`Authorize & Edit — ${editingUser?.name || ""}`}
        subtitle={`${editingUser?.email || ""} | Changes take effect immediately on the user's next request.`}
        maxWidthClass="max-w-3xl"
      >
        <form
          onSubmit={editForm.handleSubmit(onEditSubmit)}
          className="space-y-4"
        >
          {serverError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {serverError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <Label htmlFor="eu-name">Full Name *</Label>
              <Input id="eu-name" {...editForm.register("name")} />
              {editForm.formState.errors.name && (
                <p className="mt-1 text-xs text-red-600">
                  {editForm.formState.errors.name.message}
                </p>
              )}
            </div>
            <div>
              <Label htmlFor="eu-role">Role *</Label>
              <Select
                id="eu-role"
                {...editForm.register("role", {
                  onChange: (e) => {
                    const nextRole = e.target.value as UserRole;
                    if (nextRole === "superadmin" || nextRole === "admin") {
                      editForm.setValue(
                        "permissions",
                        getDefaultPermissionsForRole(nextRole)
                      );
                    }
                  },
                })}
              >
                <option value="staff">Staff (Custom Authorizations)</option>
                <option value="admin">Admin (Operational Access)</option>
                <option value="superadmin">Superadmin (Full Control)</option>
              </Select>
            </div>
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                className="rounded border-slate-300 text-emerald-600"
                {...editForm.register("isActive")}
              />
              Account Active
            </label>
          </div>

          <div>
            <Label htmlFor="eu-pass" className="flex items-center gap-1.5">
              <KeyRound className="h-3.5 w-3.5 text-slate-500" />
              Reset Password (Optional — leave blank to keep existing)
            </Label>
            <Input
              id="eu-pass"
              type="password"
              placeholder="Enter new password (min 6 chars) to reset"
              {...editForm.register("newPassword")}
            />
            {editForm.formState.errors.newPassword && (
              <p className="mt-1 text-xs text-red-600">
                {editForm.formState.errors.newPassword.message}
              </p>
            )}
          </div>

          <AuthorizationMatrix
            role={editRole}
            selected={editPerms}
            onToggle={toggleEditPermission}
            onSelectAll={() => editForm.setValue("permissions", [...ALL_PERMISSIONS])}
            onClearAll={() => editForm.setValue("permissions", [])}
            onApplyPreset={(preset) => {
              editForm.setValue("role", preset.role);
              editForm.setValue("permissions", [...preset.permissions]);
            }}
          />

          <div className="flex justify-end gap-2.5 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingUser(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={editForm.formState.isSubmitting}
            >
              {editForm.formState.isSubmitting
                ? "Saving..."
                : "Save Authorizations"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function AuthorizationMatrix({
  role,
  selected,
  onToggle,
  onSelectAll,
  onClearAll,
  onApplyPreset,
}: {
  role: UserRole;
  selected: UserPermission[];
  onToggle: (p: UserPermission) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
  onApplyPreset: (preset: (typeof PERMISSION_PRESETS)[number]) => void;
}) {
  const isSuper = role === "superadmin";

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-slate-800 uppercase tracking-wider">
            User Authorizations ({isSuper ? ALL_PERMISSIONS.length : selected.length} /{" "}
            {ALL_PERMISSIONS.length})
          </p>
          <p className="text-[11px] text-slate-500">
            {isSuper
              ? "Superadmin always holds full access to every module plus Users & Authorizations."
              : "Choose a quick preset or check individual permissions for this user."}
          </p>
        </div>
        {!isSuper && (
          <div className="flex items-center gap-1.5">
            <Button type="button" variant="outline" size="sm" onClick={onSelectAll}>
              Select All
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={onClearAll}>
              Clear All
            </Button>
          </div>
        )}
      </div>

      {!isSuper && (
        <div className="flex flex-wrap gap-1.5">
          {PERMISSION_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onApplyPreset(preset)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-emerald-500 hover:text-emerald-700 transition cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-64 overflow-y-auto pr-1">
        {PERMISSION_GROUPS.map((grp) => (
          <div
            key={grp.group}
            className="rounded-lg border border-slate-200 bg-white p-3 space-y-2"
          >
            <p className="text-xs font-bold text-slate-800 border-b border-slate-100 pb-1">
              {grp.group}
            </p>
            <div className="space-y-1.5">
              {grp.items.map((item) => {
                const checked = isSuper || selected.includes(item.key);
                return (
                  <label
                    key={item.key}
                    className={`flex items-start gap-2 text-xs ${
                      isSuper ? "opacity-75" : "cursor-pointer"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isSuper}
                      onChange={() => onToggle(item.key)}
                      className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                    />
                    <div>
                      <span className="font-medium text-slate-800 block leading-tight">
                        {item.label}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {item.description}
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
