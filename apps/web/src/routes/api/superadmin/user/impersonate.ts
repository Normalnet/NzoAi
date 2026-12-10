import { createServerFileRoute } from "@/lib/server-route";
import { requireSuperAdmin } from "../../../../middlewares/auth";
import { db } from "../../../../db";
import { session, member, chatbot, user } from "../../../../db/schema";
import { eq } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { nanoid } from "nanoid";
import crypto from "node:crypto";
import { getMasterSecret, signHmacToken } from "../../../../lib/security/crypto";
import { recordAuditLog } from "../../../../lib/audit";

export const ServerRoute = createServerFileRoute("/api/superadmin/user/impersonate").methods({
  POST: async ({ request }) => {
    try {
      const superSession = await requireSuperAdmin(request);
      const body = await request.json();
      const { userId } = body;

      if (!userId || typeof userId !== "string") {
        return new Response(JSON.stringify({ error: "userId is required." }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      const targetUser = await db.query.user.findFirst({
        where: eq(user.id, userId),
      });

      if (!targetUser) {
        return new Response(JSON.stringify({ error: "Target user not found." }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }

      let activeOrgId: string | undefined = undefined;
      let activeBotId: string | undefined = undefined;

      const membership = await db.query.member.findFirst({
        where: eq(member.userId, userId),
      });

      if (membership) {
        activeOrgId = membership.organizationId;
        const bot = await db.query.chatbot.findFirst({
          where: eq(chatbot.organizationId, membership.organizationId),
        });
        if (bot) activeBotId = bot.id;
      }

      // Cap impersonation session lifetime to 1 hour (3600s) for least-privilege security
      const maxAgeSeconds = 60 * 60;
      const sessionId = uuidv4();
      const sessionToken = nanoid(32);
      const expiresAt = new Date(Date.now() + maxAgeSeconds * 1000);

      await db.insert(session).values({
        id: sessionId,
        token: sessionToken,
        userId: targetUser.id,
        expiresAt,
        activeOrganizationId: activeOrgId,
        activeChatbotId: activeBotId,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await recordAuditLog({
        request,
        actorUserId: superSession.user?.id,
        actorEmail: superSession.user?.email,
        action: "superadmin.user.impersonate",
        targetType: "user",
        targetId: targetUser.id,
        organizationId: activeOrgId || null,
        metadata: {
          targetEmail: targetUser.email,
          impersonationSessionId: sessionId,
          expiresAt: expiresAt.toISOString(),
        },
      });

      const response = new Response(
        JSON.stringify({
          success: true,
          message: `Impersonating ${targetUser.email}. Redirecting to tenant dashboard...`,
          redirectUrl: "/admin/overview",
        }),
        { headers: { "Content-Type": "application/json" } }
      );

      const secret = getMasterSecret();
      const signature = crypto
        .createHmac("sha256", secret)
        .update(sessionToken)
        .digest("base64");
      const signedCookieValue = encodeURIComponent(`${sessionToken}.${signature}`);

      const isHttps =
        new URL(request.url).protocol === "https:" ||
        request.headers.get("x-forwarded-proto") === "https";
      const secureAttr = isHttps ? "; Secure" : "";

      // Set Better Auth cookie (and __Secure- prefixed variant on HTTPS Vercel deployments)
      response.headers.append(
        "Set-Cookie",
        `better-auth.session_token=${signedCookieValue}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secureAttr}`
      );
      if (isHttps) {
        response.headers.append(
          "Set-Cookie",
          `__Secure-better-auth.session_token=${signedCookieValue}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}; Secure`
        );
      }

      // Store signed return marker so the superadmin session can be audited / restored cleanly
      if (superSession.session?.token) {
        const returnToken = signHmacToken(
          {
            originalSessionToken: superSession.session.token,
            impersonatedSessionId: sessionId,
            actorUserId: superSession.user?.id,
            exp: Date.now() + maxAgeSeconds * 1000,
          },
          "superadmin-impersonate-return"
        );
        response.headers.append(
          "Set-Cookie",
          `nzoai.superadmin_return=${returnToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secureAttr}`
        );
      }

      return response;
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message }), { status: err.statusCode || 500 });
    }
  },
});
