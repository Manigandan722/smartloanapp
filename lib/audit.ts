import type mongoose from "mongoose";
import { AuditLog } from "@/models/AuditLog";
import type { SessionUser } from "@/types";

export async function recordAuditLog(params: {
  actor: SessionUser;
  action: string;
  entityType: "user" | "customer" | "loan" | "payment" | "reminder" | "settings" | "wallet";
  entityId: string;
  summary: string;
  metadata?: Record<string, unknown>;
  session?: mongoose.ClientSession | null;
}) {
  const { actor, action, entityType, entityId, summary, metadata, session } = params;
  await AuditLog.create(
    [
      {
        actorId: actor.id,
        actorName: actor.name,
        actorEmail: actor.email,
        action,
        entityType,
        entityId,
        summary,
        metadata,
      },
    ],
    session ? { session } : undefined
  );
}
