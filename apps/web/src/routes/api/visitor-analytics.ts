import { createServerFileRoute } from "@/lib/server-route";
import { eq, desc } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { db } from "../../db";
import { visitorAnalytics, chatbot } from "../../db/schema";
import { getSessionFromRequest, requireAuthSession } from "../../middlewares/auth";
import { getChatbotByEmbedTokenOrName } from "../../lib/ai/chat-functions";
import { checkRateLimit } from "../../middlewares/rate-limit";
import { getClientGeo } from "../../lib/security/request-meta";
import { isOriginAllowedForChatbot } from "../../lib/security/cors";

export const ServerRoute = createServerFileRoute("/api/visitor-analytics").methods({
  OPTIONS: async ({ request }) => {
    const origin = request.headers.get("origin") || "*";
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        Vary: "Origin",
      },
    });
  },

  GET: async ({ request }) => {
    try {
      const authSession = await requireAuthSession(request);
      const activeBotId = authSession.session.activeChatbotId;

      if (!activeBotId) {
        return new Response(JSON.stringify({ events: [] }), { headers: { "Content-Type": "application/json" } });
      }

      const events = await db.query.visitorAnalytics.findMany({
        where: eq(visitorAnalytics.chatbotId, activeBotId),
        orderBy: [desc(visitorAnalytics.createdAt)],
        limit: 500,
      });

      return new Response(JSON.stringify({ events }), {
        headers: { "Content-Type": "application/json" },
      });
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message }), { status: err.statusCode || 500 });
    }
  },

  POST: async ({ request }) => {
    const origin = request.headers.get("origin") || "*";
    const corsHeaders = {
      "Access-Control-Allow-Origin": origin,
      "Content-Type": "application/json",
      Vary: "Origin",
    };

    try {
      const geo = getClientGeo(request);
      const rate = await checkRateLimit("widget-analytics", geo.ip, 60, 60);
      if (!rate.success) {
        return new Response(JSON.stringify({ error: "Rate limit exceeded" }), {
          status: 429,
          headers: { ...corsHeaders, "Retry-After": String(rate.reset) },
        });
      }

      const body = await request.json();
      const { visitorId, event, durationMs, extra, embedToken, chatbotId: explicitBotId } = body;

      if (!visitorId || typeof visitorId !== "string" || !event || typeof event !== "string") {
        return new Response(JSON.stringify({ error: "visitorId and event are required" }), {
          status: 400,
          headers: corsHeaders,
        });
      }

      let resolvedBot = embedToken ? await getChatbotByEmbedTokenOrName(embedToken) : null;
      if (!resolvedBot && explicitBotId) {
        resolvedBot = (await db.query.chatbot.findFirst({ where: eq(chatbot.id, explicitBotId) })) || null;
      }

      let isAuthenticatedSession = false;
      if (!resolvedBot) {
        const session = await getSessionFromRequest(request);
        if (session?.session?.activeChatbotId) {
          isAuthenticatedSession = true;
          resolvedBot =
            (await db.query.chatbot.findFirst({ where: eq(chatbot.id, session.session.activeChatbotId) })) || null;
        }
      }

      if (!resolvedBot) {
        return new Response(JSON.stringify({ error: "Target chatbot not resolved" }), {
          status: 400,
          headers: corsHeaders,
        });
      }

      if (!isAuthenticatedSession && !isOriginAllowedForChatbot(resolvedBot.allowedDomains as string[], request)) {
        return new Response(JSON.stringify({ error: "Origin domain not permitted" }), {
          status: 403,
          headers: corsHeaders,
        });
      }

      const referer = (request.headers.get("referer") || "").slice(0, 500);
      const userAgent = request.headers.get("user-agent") || "";

      let device = "Desktop";
      if (/mobile|android|iphone|ipad/i.test(userAgent)) {
        device = "Mobile";
      }

      const [created] = await db
        .insert(visitorAnalytics)
        .values({
          id: uuidv4(),
          chatbotId: resolvedBot.id,
          visitorId: visitorId.trim().slice(0, 128),
          event: event.trim().slice(0, 64),
          durationMs: Math.max(0, Math.min(86_400_000, Number(durationMs || 0))),
          device,
          city: geo.city,
          region: geo.region,
          country: geo.country,
          ip: geo.ip,
          referer,
          extra: extra && typeof extra === "object" ? extra : {},
        })
        .returning();

      return new Response(JSON.stringify({ success: true, event: created }), {
        status: 201,
        headers: corsHeaders,
      });
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message }), {
        status: 500,
        headers: corsHeaders,
      });
    }
  },
});
