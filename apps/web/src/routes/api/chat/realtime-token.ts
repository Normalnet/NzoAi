import { createServerFileRoute } from "@/lib/server-route";
import { eq } from "drizzle-orm";
import { db } from "../../../db";
import { chat, chatbot } from "../../../db/schema";
import { isSuperAdmin, requireAuthSession } from "../../../middlewares/auth";
import { signHmacToken } from "../../../lib/security/crypto";
import { isOriginAllowedForChatbot } from "../../../lib/security/cors";

export interface RealtimeRoomTokenPayload {
  chatId: string;
  chatbotId: string;
  organizationId: string;
  role: "user" | "agent";
  userId?: string;
  exp: number;
}

export const REALTIME_TOKEN_PURPOSE = "realtime-room-token";

export const ServerRoute = createServerFileRoute("/api/chat/realtime-token").methods({
  POST: async ({ request }) => {
    try {
      const body = await request.json();
      const { chatId, role } = body || {};

      if (!chatId || typeof chatId !== "string" || (role !== "user" && role !== "agent")) {
        return new Response(JSON.stringify({ error: "Valid chatId and role ('user' | 'agent') are required" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      const targetChat = await db.query.chat.findFirst({
        where: eq(chat.id, chatId),
      });

      if (!targetChat || !targetChat.chatbot_id) {
        return new Response(JSON.stringify({ error: "Chat not found" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }

      const bot = await db.query.chatbot.findFirst({
        where: eq(chatbot.id, targetChat.chatbot_id),
      });

      if (!bot) {
        return new Response(JSON.stringify({ error: "Associated chatbot not found" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }

      let agentUserId: string | undefined;

      if (role === "agent") {
        const authSession = await requireAuthSession(request);
        const activeOrgId = authSession.session.activeOrganizationId;
        if (!isSuperAdmin(authSession.user) && activeOrgId !== bot.organizationId) {
          return new Response(JSON.stringify({ error: "Forbidden: Chat belongs to another organization" }), {
            status: 403,
            headers: { "Content-Type": "application/json" },
          });
        }
        agentUserId = authSession.user.id;
      } else {
        // Visitor widget validation
        if (!bot.isEmbeddingEnabled && targetChat.channel === "widget") {
          return new Response(JSON.stringify({ error: "Chatbot embedding is disabled" }), {
            status: 403,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (!isOriginAllowedForChatbot(bot.allowedDomains as string[], request)) {
          return new Response(JSON.stringify({ error: "Origin domain not permitted" }), {
            status: 403,
            headers: { "Content-Type": "application/json" },
          });
        }
      }

      const payload: RealtimeRoomTokenPayload = {
        chatId,
        chatbotId: bot.id,
        organizationId: bot.organizationId,
        role,
        userId: agentUserId,
        exp: Date.now() + 2 * 60 * 60 * 1000, // 2 hours
      };

      const token = signHmacToken(payload, REALTIME_TOKEN_PURPOSE);

      return new Response(
        JSON.stringify({
          token,
          expiresAt: payload.exp,
          status: targetChat.status,
        }),
        { headers: { "Content-Type": "application/json" } }
      );
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message || "Failed to issue realtime token" }), {
        status: err.statusCode || 500,
        headers: { "Content-Type": "application/json" },
      });
    }
  },
});
