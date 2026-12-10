import "dotenv/config";
import crypto from "node:crypto";
import express from "express";
import cors from "cors";
import { createServer } from "http";
import { setupWebSocket, broadcastEscalationAlert, verifyServerHmacToken } from "./lib/websocket.js";

const app = express();
const port = process.env.PORT || 3000;
const rawCorsOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin:
      rawCorsOrigins.length > 0 && !rawCorsOrigins.includes("*")
        ? rawCorsOrigins
        : process.env.NODE_ENV === "production"
        ? ["https://nzoai.vercel.app", ...(process.env.BETTER_AUTH_URL ? [process.env.BETTER_AUTH_URL] : [])]
        : true,
  })
);
app.use(express.json({ limit: "256kb" }));

app.get("/", (_req, res) => {
  res.send("NzoAI Realtime Server running");
});

app.get("/ws/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "server", timestamp: new Date().toISOString() });
});

app.post("/api/escalations/notify", (req, res) => {
  const internalToken = req.header("x-nzoai-internal-token") || "";
  const claims = verifyServerHmacToken<{ chatId: string; organizationId?: string | null; exp?: number }>(
    internalToken,
    "internal-server-notify"
  );

  if (!claims) {
    res.status(401).json({ error: "Unauthorized internal notification" });
    return;
  }

  const { chatId, organizationId, reason, summary } = req.body || {};
  const resolvedChatId = claims.chatId || chatId;
  const resolvedOrgId = claims.organizationId ?? organizationId ?? null;

  console.log(`[server] Verified escalation notification for chat ${resolvedChatId}: ${reason}`);
  if (resolvedChatId) {
    broadcastEscalationAlert(resolvedChatId, resolvedOrgId, { reason, summary });
  }
  res.json({ received: true, chatId: resolvedChatId, summary });
});

const server = createServer(app);
setupWebSocket(server);

server.listen(port, () => {
  console.log(`[server] NzoAI WebSocket server listening on port ${port} (ws://localhost:${port}/ws)`);
});
