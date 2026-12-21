import { z } from "zod";

export const customerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Customer name must be at least 2 characters")
    .max(140, "Customer name is too long"),
  phone: z
    .string()
    .trim()
    .regex(/^[+0-9\s-]{8,20}$/, "Enter a valid phone number (8-20 digits)"),
  alternatePhone: z
    .string()
    .trim()
    .regex(/^[+0-9\s-]{8,20}$/, "Enter a valid alternate phone number")
    .optional()
    .or(z.literal("")),
  address: z
    .string()
    .trim()
    .min(4, "Address must be at least 4 characters")
    .max(500, "Address is too long"),
  occupation: z.string().trim().max(120).optional().or(z.literal("")),
  referenceName: z.string().trim().max(120).optional().or(z.literal("")),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
  status: z.enum(["active", "inactive"]).default("active"),
});

export type CustomerInput = z.infer<typeof customerSchema>;
