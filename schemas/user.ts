import { z } from "zod";
import { ALL_PERMISSIONS } from "@/lib/permissions";

const permissionEnum = z.enum(
  ALL_PERMISSIONS as unknown as [
    (typeof ALL_PERMISSIONS)[number],
    ...(typeof ALL_PERMISSIONS)[number][],
  ]
);

export const createUserSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
  email: z.string().trim().email("Enter a valid email address").toLowerCase(),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .max(120),
  role: z.enum(["superadmin", "admin", "staff"]),
  permissions: z.array(permissionEnum).default([]),
  isActive: z.boolean().default(true),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({
  userId: z.string().min(1, "User ID is required"),
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
  role: z.enum(["superadmin", "admin", "staff"]),
  permissions: z.array(permissionEnum).default([]),
  isActive: z.boolean(),
  newPassword: z
    .string()
    .min(6, "New password must be at least 6 characters")
    .max(120)
    .optional()
    .or(z.literal("")),
});

export type UpdateUserInput = z.infer<typeof updateUserSchema>;
