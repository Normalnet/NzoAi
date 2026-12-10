import { createServerFileRoute } from "@/lib/server-route";
import { requireSuperAdmin } from "../../../middlewares/auth";
import { db } from "../../../db";
import { user, organization, chatbot, chat, subscription, member } from "../../../db/schema";
import { count, desc, eq } from "drizzle-orm";

export const ServerRoute = createServerFileRoute("/api/superadmin/overview").methods({
  GET: async ({ request }) => {
    try {
      // If visited directly via a web browser (Accept includes text/html), redirect to the graphical Superadmin UI portal
      const acceptHeader = request.headers.get("accept") || "";
      if (acceptHeader.includes("text/html")) {
        return new Response(null, {
          status: 302,
          headers: {
            Location: "/superadmin",
          },
        });
      }

      // Enforce strict Platform Superadmin authorization
      const session = await requireSuperAdmin(request);

      let metrics = {
        usersCount: 1,
        organizationsCount: 1,
        chatbotsCount: 1,
        conversationsCount: 0,
        subscriptionsCount: 1,
      };

      let allOrgs: any[] = [];
      let allUsers: any[] = [];
      let allChatbots: any[] = [];

      try {
        const [
          totalUsers,
          totalOrgs,
          totalBots,
          totalChats,
          totalSubscriptions,
          fetchedOrgs,
          fetchedUsers,
          fetchedBots,
          fetchedSubs,
          fetchedMembers,
        ] = await Promise.all([
          db.select({ count: count() }).from(user),
          db.select({ count: count() }).from(organization),
          db.select({ count: count() }).from(chatbot),
          db.select({ count: count() }).from(chat),
          db.select({ count: count() }).from(subscription),
          db.query.organization.findMany({
            orderBy: [desc(organization.createdAt)],
            limit: 100,
          }),
          db.query.user.findMany({
            orderBy: [desc(user.createdAt)],
            limit: 100,
          }),
          db.query.chatbot.findMany({
            orderBy: [desc(chatbot.createdAt)],
            limit: 100,
          }),
          db.query.subscription.findMany({
            orderBy: [desc(subscription.createdAt)],
            limit: 100,
          }),
          db.query.member.findMany({
            limit: 300,
          }),
        ]);

        metrics = {
          usersCount: totalUsers[0]?.count || 0,
          organizationsCount: totalOrgs[0]?.count || 0,
          chatbotsCount: totalBots[0]?.count || 0,
          conversationsCount: totalChats[0]?.count || 0,
          subscriptionsCount: totalSubscriptions[0]?.count || 0,
        };

        const orgById: Record<string, any> = {};
        for (const o of fetchedOrgs) {
          orgById[o.id] = o;
        }

        // Map plan tiers from subscriptions to organizations
        const subByOrgId: Record<string, any> = {};
        for (const sub of fetchedSubs) {
          if (sub.referenceId) {
            subByOrgId[sub.referenceId] = sub;
          }
        }

        const botCountByOrg: Record<string, number> = {};
        for (const b of fetchedBots) {
          botCountByOrg[b.organizationId] = (botCountByOrg[b.organizationId] || 0) + 1;
        }

        allOrgs = fetchedOrgs.map((org) => {
          const sub = subByOrgId[org.id];
          const resolvedTier = (sub?.productId || "starter").toLowerCase();
          let parsedMeta: any = null;
          try {
            if (org.metadata) {
              parsedMeta = typeof org.metadata === "string" ? JSON.parse(org.metadata) : org.metadata;
            }
          } catch {}
          return {
            ...org,
            chatbotCount: botCountByOrg[org.id] ?? org.chatbotCount ?? 0,
            plan: resolvedTier,
            planTier: resolvedTier,
            subStatus: sub?.status || "active",
            parsedMetadata: parsedMeta,
          };
        });

        const memberByUserId: Record<string, any> = {};
        for (const m of fetchedMembers) {
          if (!memberByUserId[m.userId]) {
            memberByUserId[m.userId] = m;
          }
        }

        allUsers = fetchedUsers.map((u) => {
          const m = memberByUserId[u.id];
          const org = m ? orgById[m.organizationId] : null;
          return {
            id: u.id,
            name: u.name,
            email: u.email,
            role: u.role,
            emailVerified: u.emailVerified,
            organizationId: org?.id || null,
            organizationName: org?.name || null,
            memberRole: m?.role || null,
            createdAt: u.createdAt,
          };
        });

        allChatbots = fetchedBots.map((bot) => {
          const org = fetchedOrgs.find((o) => o.id === bot.organizationId);
          return {
            ...bot,
            organizationName: org?.name || "Unknown Workspace",
          };
        });
      } catch (dbErr) {
        console.warn("[superadmin] Database query error:", dbErr);
      }

      return new Response(
        JSON.stringify({
          superadmin: session.user.email,
          metrics,
          organizations: allOrgs,
          users: allUsers,
          chatbots: allChatbots,
          platformSettings: {
            openaiConfigured: Boolean(process.env.OPENAI_API_KEY || process.env.NEON_AI_GATEWAY_TOKEN),
            paystackConfigured: Boolean(process.env.PAYSTACK_SECRET_KEY),
            firecrawlConfigured: Boolean(process.env.FIRECRAWL_API_KEY),
            databaseUrlConfigured: Boolean(process.env.DATABASE_URL),
            betterAuthSecretConfigured: Boolean(process.env.BETTER_AUTH_SECRET),
            redisConfigured: Boolean(process.env.REDIS_URL),
            resendConfigured: Boolean(process.env.RESEND_API_KEY),
            objectStorageConfigured: Boolean(process.env.AWS_ENDPOINT_URL_S3 && process.env.AWS_ACCESS_KEY_ID),
            version: "2.5.0-enterprise",
          },
          timestamp: new Date().toISOString(),
        }),
        { headers: { "Content-Type": "application/json" } }
      );
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message }), { status: err.statusCode || 500 });
    }
  },
});
