import { z } from "zod";

export const updateReminderStatusSchema = z.object({
  reminderId: z.string().min(1),
  status: z.enum(["sent", "acknowledged", "dismissed", "paid"]),
  channel: z.enum(["in_app", "whatsapp", "sms", "email", "browser"]).optional(),
});

export type UpdateReminderStatusInput = z.infer<typeof updateReminderStatusSchema>;
