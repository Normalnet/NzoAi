import { and, eq, sql } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { db } from "../../db";
import { creditsUsage, member } from "../../db/schema";
import { getOrganizationPlan } from "./tier-limits";

function getCurrentPeriodKey(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function getNextMonthResetDate(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0));
}

async function resolveBillingUserId(organizationId: string, fallbackUserId?: string | null): Promise<string | null> {
  if (organizationId) {
    const ownerMember = await db.query.member.findFirst({
      where: and(eq(member.organizationId, organizationId), eq(member.role, "owner")),
    });
    if (ownerMember?.userId) return ownerMember.userId;

    const anyMember = await db.query.member.findFirst({
      where: eq(member.organizationId, organizationId),
    });
    if (anyMember?.userId) return anyMember.userId;
  }
  return fallbackUserId || null;
}

export interface CreditStatus {
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
  hardEnforcement: boolean;
  period: string;
}

/**
 * Checks current monthly credit usage for an organization.
 * Defaults to soft-metering mode unless `ENFORCE_HARD_CREDIT_LIMIT=true` is set,
 * ensuring existing live Vercel chatbots are never unexpectedly cut off on rollout.
 */
export async function checkOrganizationCredits(
  organizationId: string,
  fallbackUserId?: string | null
): Promise<CreditStatus> {
  const period = getCurrentPeriodKey();
  const hardEnforcement = process.env.ENFORCE_HARD_CREDIT_LIMIT === "true";

  try {
    const [plan, billingUserId] = await Promise.all([
      getOrganizationPlan(organizationId),
      resolveBillingUserId(organizationId, fallbackUserId),
    ]);

    const limit = plan.monthlyCredits || 1000;
    if (!billingUserId) {
      return { allowed: true, used: 0, limit, remaining: limit, hardEnforcement, period };
    }

    const row = await db.query.creditsUsage.findFirst({
      where: and(eq(creditsUsage.userId, billingUserId), eq(creditsUsage.date, period)),
    });

    const used = row?.creditCount || 0;
    const remaining = Math.max(0, limit - used);
    const allowed = hardEnforcement ? used < limit : true;

    return { allowed, used, limit, remaining, hardEnforcement, period };
  } catch (err) {
    console.warn("[credits] Failed to read credit usage, allowing request:", err);
    return { allowed: true, used: 0, limit: 1000, remaining: 1000, hardEnforcement, period };
  }
}

/**
 * Atomically increments monthly credit consumption for an organization.
 */
export async function recordOrganizationCreditUsage(
  organizationId: string,
  creditsToAdd = 1,
  fallbackUserId?: string | null
): Promise<void> {
  if (!organizationId && !fallbackUserId) return;
  const amount = Math.max(1, Math.round(creditsToAdd));
  const period = getCurrentPeriodKey();

  try {
    const billingUserId = await resolveBillingUserId(organizationId, fallbackUserId);
    if (!billingUserId) return;

    const existing = await db.query.creditsUsage.findFirst({
      where: and(eq(creditsUsage.userId, billingUserId), eq(creditsUsage.date, period)),
    });

    if (existing) {
      await db
        .update(creditsUsage)
        .set({
          creditCount: sql`${creditsUsage.creditCount} + ${amount}`,
        })
        .where(eq(creditsUsage.id, existing.id));
    } else {
      await db.insert(creditsUsage).values({
        id: uuidv4(),
        userId: billingUserId,
        creditCount: amount,
        date: period,
        resetAt: getNextMonthResetDate(),
      });
    }
  } catch (err) {
    console.warn("[credits] Non-fatal error recording credit usage:", err);
  }
}
