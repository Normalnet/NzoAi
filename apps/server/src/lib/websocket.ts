import crypto from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";
import type { Server } from "http";
import { v4 as uuidv4 } from "uuid";
import { eq } from "drizzle-orm";
import { db } from "./db.js";
import { chat, message } from "../db/schema.js";

interface ClientMeta {
  chatId?: string;
  organizationId?: string;
  role?: "user" | "agent";
  isAlive: boolean;
}

interface RealtimeRoomTokenPayload {
  chatId: string;
  chatbotId: string;
  organizationId: string;
  role: "user" | "agent";
  userId?: string;
  exp: number;
}

const DEV_FALLBACK_SECRET = "a_very_secret_key_minimum_32_characters_long_12345";

function deriveServerKey(purpose: string): Buffer {
  const master = process.env.ENCRYPTION_KEY || process.env.BETTER_AUTH_SECRET || DEV_FALLBACK_SECRET;
  return Buffer.from(
    crypto.hkdfSync(
      "sha256",
      Buffer.from(master.trim(), "utf8"),
      Buffer.from("nzoai-salt-v1", "utf8"),
      Buffer.from(purpose, "utf8"),
      32
    )
  );
}

export function verifyServerHmacToken<T extends Record<string, any>>(token: string, purpose: string): T | null {
  if (!token || typeof token !== "string") return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;

  const encodedPayload = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  const key = deriveServerKey(purpose);
  const expectedSig = crypto.createHmac("sha256", key).update(encodedPayload).digest("base64url");

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")) as T;
    if (typeof (parsed as any).exp === "number" && Date.now() > (parsed as any).exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

const clientMetadata = new WeakMap<WebSocket, ClientMeta>();
const rooms = new Map<string, Set<WebSocket>>();
let wssInstance: WebSocketServer | null = null;

export function setupWebSocket(server: Server) {
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 64 * 1024 });
  wssInstance = wss;

  const heartbeat = setInterval(() => {
    wss.clients.forEach((ws) => {
      const meta = clientMetadata.get(ws);
      if (!meta || !meta.isAlive) {
        return ws.terminate();
      }
      meta.isAlive = false;
      ws.ping();
    });
  }, 30000);

  wss.on("close", () => {
    clearInterval(heartbeat);
  });

  wss.on("connection", (ws: WebSocket) => {
    clientMetadata.set(ws, { isAlive: true });

    ws.on("pong", () => {
      const meta = clientMetadata.get(ws);
      if (meta) meta.isAlive = true;
    });

    ws.on("message", async (data: Buffer | string) => {
      try {
        const payload = JSON.parse(data.toString());
        await handleMessage(ws, payload);
      } catch (err: any) {
        sendError(ws, err.message || "Invalid payload");
      }
    });

    ws.on("close", async () => {
      await handleDisconnect(ws);
    });

    ws.on("error", (err) => {
      console.error("[WebSocket error]:", err);
    });
  });

  return wss;
}

function sendJson(ws: WebSocket, data: any) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

function sendError(ws: WebSocket, error: string) {
  sendJson(ws, { type: "error", error });
}

function broadcastToRoom(chatId: string, data: any, excludeWs?: WebSocket) {
  const room = rooms.get(chatId);
  if (!room) return;
  for (const client of room) {
    if (client !== excludeWs && client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(data));
    }
  }
}

async function handleMessage(ws: WebSocket, payload: any) {
  const meta = clientMetadata.get(ws) || { isAlive: true };

  switch (payload.type) {
    case "join": {
      const { chatId, role, token } = payload;
      if (!chatId || (role !== "user" && role !== "agent") || !token) {
        return sendError(ws, "Authenticated room token is required to join");
      }

      const claims = verifyServerHmacToken<RealtimeRoomTokenPayload>(token, "realtime-room-token");
      if (!claims || claims.chatId !== chatId || claims.role !== role) {
        return sendError(ws, "Invalid or expired realtime room token");
      }

      const existingChat = await db.query.chat.findFirst({
        where: eq(chat.id, chatId),
      });

      if (!existingChat) {
        return sendError(ws, "Chat not found");
      }

      if (existingChat.status !== "escalated") {
        return sendError(ws, "Chat is not escalated");
      }

      if (!rooms.has(chatId)) {
        rooms.set(chatId, new Set());
      }
      rooms.get(chatId)!.add(ws);
      meta.chatId = chatId;
      meta.organizationId = claims.organizationId;
      meta.role = claims.role;
      clientMetadata.set(ws, meta);

      sendJson(ws, { type: "joined", chatId, role: claims.role });

      if (claims.role === "agent") {
        broadcastToRoom(chatId, { type: "agent_joined", chatId }, ws);
      }
      break;
    }

    case "leave": {
      const { chatId } = payload;
      await handleLeave(ws, chatId);
      break;
    }

    case "typing": {
      const { chatId, isTyping } = payload;
      if (!chatId || !meta.chatId || meta.chatId !== chatId || !meta.role) return;
      broadcastToRoom(chatId, { type: "typing", chatId, role: meta.role, isTyping: Boolean(isTyping) }, ws);
      break;
    }

    case "message": {
      const { chatId, text } = payload;
      const trimmed = typeof text === "string" ? text.trim() : "";
      if (!chatId || !trimmed || trimmed.length > 4000 || !meta.chatId || meta.chatId !== chatId || !meta.role) {
        return sendError(ws, "Not authorized or invalid message payload");
      }

      const activeChat = await db.query.chat.findFirst({
        where: eq(chat.id, chatId),
      });

      if (!activeChat || activeChat.status !== "escalated") {
        return sendError(ws, "Chat is not escalated");
      }

      // Use authoritative role from verified session metadata, never client message payload
      const msgRole = meta.role === "agent" ? "human" : "user";
      const newMsgId = uuidv4();
      const parts = [{ type: "text", text: trimmed }];
      const now = new Date();

      await db.insert(message).values({
        id: newMsgId,
        chatId,
        role: msgRole,
        parts,
        createdAt: now,
      });

      const outboundMessage = {
        type: "message",
        chatId,
        message: {
          id: newMsgId,
          chatId,
          role: msgRole,
          parts,
          createdAt: now.toISOString(),
        },
      };

      broadcastToRoom(chatId, outboundMessage);
      break;
    }

    default:
      sendError(ws, `Unknown message type: ${payload.type}`);
  }
}

async function handleLeave(ws: WebSocket, chatId?: string) {
  const meta = clientMetadata.get(ws);
  const targetChatId = chatId || meta?.chatId;
  if (!targetChatId) return;

  const room = rooms.get(targetChatId);
  if (room) {
    room.delete(ws);
    if (room.size === 0) {
      rooms.delete(targetChatId);
    }
  }

  sendJson(ws, { type: "left", chatId: targetChatId });

  if (meta?.role === "agent") {
    let remainingAgents = 0;
    if (room) {
      for (const client of room) {
        if (clientMetadata.get(client)?.role === "agent") {
          remainingAgents++;
        }
      }
    }

    if (remainingAgents === 0) {
      await db
        .update(chat)
        .set({ status: "unresolved", updatedAt: new Date() })
        .where(eq(chat.id, targetChatId));

      broadcastToRoom(targetChatId, { type: "agent_left", chatId: targetChatId });
    }
  }

  if (meta) {
    meta.chatId = undefined;
    meta.organizationId = undefined;
    meta.role = undefined;
  }
}

async function handleDisconnect(ws: WebSocket) {
  await handleLeave(ws);
}

export function broadcastEscalationAlert(chatId: string, organizationId: string | null, alertData: any) {
  if (!wssInstance) return;
  const payload = JSON.stringify({
    type: "escalation_alert",
    chatId,
    timestamp: new Date().toISOString(),
    ...alertData,
  });

  broadcastToRoom(chatId, { type: "escalation_alert", chatId, ...alertData });

  // Tenant-isolated broadcast: only notify connected human agents belonging to the same organization
  if (!organizationId) return;
  wssInstance.clients.forEach((client) => {
    const meta = clientMetadata.get(client);
    if (
      meta?.role === "agent" &&
      meta.organizationId === organizationId &&
      client.readyState === WebSocket.OPEN
    ) {
      client.send(payload);
    }
  });
}
