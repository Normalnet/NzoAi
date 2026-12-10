import { v4 as uuidv4 } from "uuid";
import { db, pool } from "../db";
import { auditLog } from "../db/schema";
import { getClientIp } from "./security/request-meta";

let auditTableEnsured = false;

async function ensureAuditTable(): Promise<void> {
  if (auditTableEnsured) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS "audit_log" (
        "id" text PRIMARY KEY NOT NULL,
        "actor_user_id" text,
        "actor_email" text,
        "action" text NOT NULL,
        "target_type" text,
        "target_id" text,
        "organization_id" text,
        "ip_address" text,
        "metadata" jsonb,
        "created_at" timestamp DEFAULT now() NOT NULL
      );
    `);
    auditTableEnsured = true;
  } catch (err) {
    console.warn("[audit] Could not auto-ensure audit_log table:", err);
  }
}

export interface AuditEntryInput {
  request?: Request;
  actorUserId?: string | null;
  actorEmail?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  organizationId?: string | null;
  metadata?: Record<string, any>;
}

/**
 * Records an immutable security/governance audit event without ever failing the caller's request.
 */
export async function recordAuditLog(entry: AuditEntryInput): Promise<void> {
  const ipAddress = entry.request ? getClientIp(entry.request) : null;

  console.info(
    JSON.stringify({
      level: "audit",
      action: entry.action,
      actorUserId: entry.actorUserId || null,
      actorEmail: entry.actorEmail || null,
      targetType: entry.targetType || null,
      targetId: entry.targetId || null,
      organizationId: entry.organizationId || null,
      ipAddress,
      timestamp: new Date().toISOString(),
    })
  );

  try {
    await ensureAuditTable();
    await db.insert(auditLog).values({
      id: uuidv4(),
      actorUserId: entry.actorUserId || null,
      actorEmail: entry.actorEmail || null,
      action: entry.action,
      targetType: entry.targetType || null,
      targetId: entry.targetId || null,
      organizationId: entry.organizationId || null,
      ipAddress,
      metadata: entry.metadata || {},
      createdAt: new Date(),
    });
  } catch (err) {
    console.warn("[audit] Non-fatal error persisting audit log row:", err);
  }
}
