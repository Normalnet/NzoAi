import { createServerFileRoute } from "@/lib/server-route";
import { getStorageClient, getSignedStorageReadUrl } from "@/lib/storage";
import { requireAuthSession } from "../../../middlewares/auth";

export const ServerRoute = createServerFileRoute("/api/assets/$key").methods({
  GET: async ({ params, request }) => {
    try {
      const rawKey = decodeURIComponent(params.key || "").replace(/^\/+/, "");

      // Prevent path traversal and enforce known prefixes
      if (!rawKey || rawKey.includes("..") || (!rawKey.startsWith("images/") && !rawKey.startsWith("documents/"))) {
        return new Response(JSON.stringify({ error: "Invalid asset key" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      // Private documents require an authenticated workspace session
      if (rawKey.startsWith("documents/")) {
        await requireAuthSession(request);
      }

      if (!getStorageClient()) {
        return new Response(JSON.stringify({ error: "Object storage is not configured" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }

      const signedUrl = await getSignedStorageReadUrl(rawKey, 3600);
      const isPublicImage = rawKey.startsWith("images/");

      return new Response(null, {
        status: 302,
        headers: {
          Location: signedUrl,
          "Cache-Control": isPublicImage
            ? "public, max-age=1800, stale-while-revalidate=86400"
            : "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message || "Failed to load asset" }), {
        status: err.statusCode || 500,
        headers: { "Content-Type": "application/json" },
      });
    }
  },
});
