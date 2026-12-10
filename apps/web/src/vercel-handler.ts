import type { IncomingMessage, ServerResponse } from "node:http";
import crypto from "node:crypto";
import { handleDevApiRequest } from "./dev-api-dispatcher";

/**
 * Single Vercel serverless entry for every /api/* request.
 * Bundled by vercel-build.mjs into .vercel/output/functions/api.func.
 * The route config forwards the original sub-path as `__path` so we can
 * rebuild the real URL regardless of how the platform rewrites req.url.
 */
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const requestId = (req.headers["x-vercel-id"] as string) || crypto.randomUUID();
  res.setHeader("X-Request-Id", requestId);

  try {
    const url = new URL(req.url || "/", "http://internal");
    const forwardedPath = url.searchParams.get("__path");
    if (forwardedPath !== null) {
      url.searchParams.delete("__path");
      const qs = url.searchParams.toString();
      req.url = `/api/${forwardedPath.replace(/^\/+/, "")}${qs ? `?${qs}` : ""}`;
    }

    const handled = await handleDevApiRequest(req, res);
    if (!handled) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "API route not found", requestId }));
    }
  } catch (err: any) {
    console.error(
      JSON.stringify({
        level: "error",
        msg: "Unhandled Vercel API handler exception",
        requestId,
        method: req.method,
        url: req.url,
        error: err?.message || String(err),
        timestamp: new Date().toISOString(),
      })
    );
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
    }
    res.end(JSON.stringify({ error: "Internal server error", requestId }));
  }
}
