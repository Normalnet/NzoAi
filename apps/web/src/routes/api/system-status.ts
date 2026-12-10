import { createServerFileRoute } from "@/lib/server-route";
import { db } from "@/db";
import { sql } from "drizzle-orm";
import { getStorageClient, BUCKET_NAME } from "@/lib/storage";
import { getRedisClient } from "@/lib/redis";
import { getSessionFromRequest, isSuperAdmin } from "../../middlewares/auth";

export const ServerRoute = createServerFileRoute("/api/system-status").methods({
  GET: async ({ request }) => {
    const session = await getSessionFromRequest(request);
    const isSuper = Boolean(session?.user && isSuperAdmin(session.user));

    let dbConnected = false;
    let dbLatencyMs: number | null = null;
    let pgvectorEnabled = false;
    let dbError: string | null = null;

    let redisConnected = false;
    const redis = getRedisClient();

    const dbStart = Date.now();
    await Promise.all([
      (async () => {
        try {
          await db.execute(sql`SELECT 1`);
          dbConnected = true;
          dbLatencyMs = Date.now() - dbStart;
          const extRes: any = await db.execute(
            sql`SELECT EXISTS(SELECT 1 FROM pg_extension WHERE extname = 'vector') AS has_vector`
          );
          const firstRow = Array.isArray(extRes?.rows) ? extRes.rows[0] : extRes?.[0];
          pgvectorEnabled = Boolean(firstRow?.has_vector);
        } catch (err: any) {
          dbError = err.message;
        }
      })(),
      (async () => {
        if (!redis) return;
        try {
          const pong = await redis.ping();
          redisConnected = pong === "PONG";
        } catch {}
      })(),
    ]);

    // Sanitized public health response for external uptime checks
    if (!isSuper) {
      return new Response(
        JSON.stringify({
          status: dbConnected ? "ok" : "degraded",
          services: {
            web: { status: "healthy" },
            database: { connected: dbConnected },
          },
          timestamp: new Date().toISOString(),
        }),
        {
          status: dbConnected ? 200 : 503,
          headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
        }
      );
    }

    // Detailed diagnostics strictly for authenticated Superadmins
    const serverUrl =
      process.env.SERVER_URL || (process.env.NODE_ENV !== "production" ? "http://localhost:3000" : undefined);
    let serverReachable = false;
    let serverHealthData: any = null;

    const neonFunctionUrl = process.env.NEON_FUNCTION_HELLO_BASE_URL;
    let neonFunctionReachable = false;
    let neonFunctionData: any = null;

    await Promise.all([
      (async () => {
        if (!serverUrl) return;
        try {
          const res = await fetch(new URL("/api/health", serverUrl), {
            signal: AbortSignal.timeout(1500),
          });
          if (res.ok) {
            serverHealthData = await res.json();
            serverReachable = true;
          }
        } catch (err: any) {
          serverHealthData = { error: err.message };
        }
      })(),
      (async () => {
        if (!neonFunctionUrl) return;
        try {
          const res = await fetch(neonFunctionUrl, {
            signal: AbortSignal.timeout(1500),
          });
          if (res.ok) {
            neonFunctionData = await res.text();
            neonFunctionReachable = true;
          } else {
            neonFunctionData = { status: res.status, statusText: res.statusText };
          }
        } catch (err: any) {
          neonFunctionData = { error: err.message };
        }
      })(),
    ]);

    const storageClient = getStorageClient();
    const objectStorageConfigured = Boolean(storageClient);
    const neonAuthConfigured = Boolean(process.env.NEON_AUTH_BASE_URL);
    const neonRealtimeConfigured = Boolean(process.env.NEON_REALTIME_URL);

    return new Response(
      JSON.stringify({
        status: dbConnected ? "ok" : "degraded",
        services: {
          web: { status: "healthy" },
          server: {
            reachable: serverReachable,
            boundUrlProvided: Boolean(process.env.SERVER_URL),
            vercelNativeFallback: true,
            details: serverHealthData,
          },
          redis: {
            configured: Boolean(process.env.REDIS_URL),
            connected: redisConnected,
          },
          ai: {
            configured: Boolean(process.env.NEON_AI_GATEWAY_TOKEN || process.env.OPENAI_API_KEY),
            gatewayActive: Boolean(process.env.NEON_AI_GATEWAY_BASE_URL),
          },
          neon: {
            postgres: {
              connected: dbConnected,
              pgvectorEnabled,
              latencyMs: dbLatencyMs,
              error: dbError,
            },
            functions: {
              configured: Boolean(neonFunctionUrl),
              reachable: neonFunctionReachable,
              response: neonFunctionData,
            },
            objectStorage: {
              configured: objectStorageConfigured,
              bucket: BUCKET_NAME,
            },
            auth: {
              configured: neonAuthConfigured,
            },
            realtime: {
              configured: neonRealtimeConfigured,
            },
          },
        },
        timestamp: new Date().toISOString(),
      }),
      { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } }
    );
  },
});
