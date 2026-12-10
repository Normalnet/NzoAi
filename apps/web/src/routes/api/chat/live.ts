import { createServerFileRoute } from "@/lib/server-route";
import { and, asc, eq, gt } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { db } from "../../../db";
import { chat, message } from "../../../db/schema";
import { getRedisClient } from "../../../lib/redis";
import { verifyHmacToken } from "../../../lib/security/crypto";
import { REALTIME_TOKEN_PURPOSE, type RealtimeRoomTokenPayload } from "./realtime-token";

// Ephemeral in-memory fallback when Redis is not configured
const memoryEphemeral = new Map<string, number>();

async function setEphemeralFlag(key: string, ttlSeconds: number): Promise<void> {
  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.set(key, "1", "EX", ttlSeconds);
      return;
    } catch {}
  }
  memoryEphemeral.set(key, Date.now() + ttlSeconds * 1000);
}

async function clearEphemeralFlag(key: string): Promise<void> {
  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.del(key);
    } catch {}
  }
  memoryEphemeral.delete(key);
}

async function hasEphemeralFlag(key: string): Promise<boolean> {
  const redis = getRedisClient();
  if (redis) {
    try {
      const val = await redis.get(key);
      if (val) return true;
    } catch {}
  }
  const exp = memoryEphemeral.get(key);
  if (!exp) return false;
  if (Date.now() > exp) {
    memoryEphemeral.delete(key);
    return false;
  }
  return true;
}

function authenticateRealtimeRequest(request: Request): RealtimeRoomTokenPayload | null {
  const url = new URL(request.url);
  const rawToken = request.headers.get("x-realtime-token") || url.searchParams.get("token") || "";
  return verifyHmacToken<RealtimeRoomTokenPayload>(rawToken, REALTIME_TOKEN_PURPOSE);
}

export const ServerRoute = createServerFileRoute("/api/chat/live").methods({
  GET: async ({ request }) => {
    const claims = authenticateRealtimeRequest(request);
    if (!claims) {
      return new Response(JSON.stringify({ error: "Unauthorized realtime token" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    try {
      const url = new URL(request.url);
      const sinceParam = url.searchParams.get("since");

      // Refresh caller's live presence TTL (20s)
      await setEphemeralFlag(`rt:presence:${claims.chatId}:${claims.role}`, 20);

      const targetChat = await db.query.chat.findFirst({
        where: eq(chat.id, claims.chatId),
      });

      if (!targetChat) {
        return new Response(JSON.stringify({ error: "Chat not found" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }

      const conditions = [eq(message.chatId, claims.chatId)];
      if (sinceParam) {
        const sinceDate = new Date(sinceParam);
        if (!Number.isNaN(sinceDate.getTime())) {
          conditions.push(gt(message.createdAt, sinceDate));
        }
      }

      const rows = await db.query.message.findMany({
        where: and(...conditions),
        orderBy: [asc(message.createdAt)],
        limit: 100,
      });

      const counterpartRole = claims.role === "agent" ? "user" : "agent";
      const [agentOnline, counterpartTyping] = await Promise.all([
        hasEphemeralFlag(`rt:presence:${claims.chatId}:agent`),
        hasEphemeralFlag(`rt:typing:${claims.chatId}:${counterpartRole}`),
      ]);

      return new Response(
        JSON.stringify({
          chatId: claims.chatId,
          status: targetChat.status,
          agentOnline,
          isTyping: counterpartTyping,
          messages: rows.map((m) => ({
            id: m.id,
            chatId: m.chatId,
            role: m.role,
            parts: m.parts,
            createdAt: m.createdAt instanceof Date ? m.createdAt.toISOString() : m.createdAt,
          })),
          serverTime: new Date().toISOString(),
        }),
        {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
          },
        }
      );
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message || "Realtime poll failed" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }
  },

  POST: async ({ request }) => {
    const claims = authenticateRealtimeRequest(request);
    if (!claims) {
      return new Response(JSON.stringify({ error: "Unauthorized realtime token" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    try {
      const body = await request.json();
      const actionType = body?.action || body?.type;

      if (actionType === "join") {
        await setEphemeralFlag(`rt:presence:${claims.chatId}:${claims.role}`, 20);
        return new Response(JSON.stringify({ ok: true, joined: true }), {
          headers: { "Content-Type": "application/json" },
        });
      }

      if (actionType === "leave") {
        await clearEphemeralFlag(`rt:presence:${claims.chatId}:${claims.role}`);
        await clearEphemeralFlag(`rt:typing:${claims.chatId}:${claims.role}`);
        return new Response(JSON.stringify({ ok: true, left: true }), {
          headers: { "Content-Type": "application/json" },
        });
      }

      if (actionType === "typing") {
        const isTyping = Boolean(body?.isTyping);
        if (isTyping) {
          await setEphemeralFlag(`rt:typing:${claims.chatId}:${claims.role}`, 5);
        } else {
          await clearEphemeralFlag(`rt:typing:${claims.chatId}:${claims.role}`);
        }
        return new Response(JSON.stringify({ ok: true }), {
          headers: { "Content-Type": "application/json" },
        });
      }

      if (actionType === "message") {
        const text = typeof body?.text === "string" ? body.text.trim() : "";
        if (!text || text.length > 4000) {
          return new Response(JSON.stringify({ error: "Message text must be between 1 and 4000 characters" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }

        const activeChat = await db.query.chat.findFirst({
          where: eq(chat.id, claims.chatId),
        });

        if (!activeChat || activeChat.status !== "escalated") {
          return new Response(JSON.stringify({ error: "Chat is not currently escalated" }), {
            status: 409,
            headers: { "Content-Type": "application/json" },
          });
        }

        const msgRole = claims.role === "agent" ? "human" : "user";
        const newMsgId = uuidv4();
        const parts = [{ type: "text", text }];
        const now = new Date();

        await db.insert(message).values({
          id: newMsgId,
          chatId: claims.chatId,
          role: msgRole,
          parts,
          createdAt: now,
        });

        await db
          .update(chat)
          .set({ updatedAt: now })
          .where(eq(chat.id, claims.chatId));

        await clearEphemeralFlag(`rt:typing:${claims.chatId}:${claims.role}`);
        await setEphemeralFlag(`rt:presence:${claims.chatId}:${claims.role}`, 20);

        return new Response(
          JSON.stringify({
            ok: true,
            message: {
              id: newMsgId,
              chatId: claims.chatId,
              role: msgRole,
              parts,
              createdAt: now.toISOString(),
            },
          }),
          { headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(JSON.stringify({ error: `Unsupported action: ${actionType}` }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message || "Realtime action failed" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }
  },
});
