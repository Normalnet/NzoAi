import { createServerFileRoute } from "@/lib/server-route";
import { eq } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { db } from "../../db";
import { lead, chatbot } from "../../db/schema";
import { getSessionFromRequest } from "../../middlewares/auth";
import { getChatbotByEmbedTokenOrName } from "../../lib/ai/chat-functions";
import { checkRateLimit } from "../../middlewares/rate-limit";
import { getClientGeo } from "../../lib/security/request-meta";
import { isOriginAllowedForChatbot } from "../../lib/security/cors";

export const ServerRoute = createServerFileRoute("/api/leads").methods({
  OPTIONS: async ({ request }) => {
    const origin = request.headers.get("origin") || "*";
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        Vary: "Origin",
      },
    });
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
      const rate = await checkRateLimit("widget-leads", geo.ip, 15, 60);
      if (!rate.success) {
        return new Response(JSON.stringify({ error: "Too many submissions. Please wait a minute." }), {
          status: 429,
          headers: { ...corsHeaders, "Retry-After": String(rate.reset) },
        });
      }

      const body = await request.json();
      const { name, contact, message, embedToken, chatbotId: explicitBotId } = body;

      if (!name || typeof name !== "string" || !contact || typeof contact !== "string") {
        return new Response(JSON.stringify({ error: "name and contact are required" }), {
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

      const [created] = await db
        .insert(lead)
        .values({
          id: uuidv4(),
          chatbotId: resolvedBot.id,
          name: name.trim().slice(0, 200),
          contact: contact.trim().slice(0, 250),
          message: typeof message === "string" ? message.trim().slice(0, 4000) : null,
          location: { ip: geo.ip, country: geo.country, city: geo.city },
        })
        .returning();

      return new Response(JSON.stringify({ success: true, lead: created }), {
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
