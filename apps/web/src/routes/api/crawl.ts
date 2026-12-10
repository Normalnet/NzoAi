import { createServerFileRoute } from "@/lib/server-route";
import { requireOrgRole } from "../../middlewares/auth";
import { checkFeatureAccess } from "../../lib/subscription/tier-limits";
import { assertSafeExternalUrl } from "../../lib/security/url-guard";
import { signWebhookParam } from "../../lib/security/crypto";

export const ServerRoute = createServerFileRoute("/api/crawl").methods({
  POST: async ({ request }) => {
    try {
      const { session: authSession } = await requireOrgRole(request, ["owner", "admin"]);
      const orgId = authSession.session.activeOrganizationId;
      const activeBotId = authSession.session.activeChatbotId;

      if (!activeBotId || !orgId) {
        return new Response(JSON.stringify({ error: "No active chatbot or organization selected" }), { status: 400 });
      }

      // Enforce Tier Feature Limit: Crawl is restricted to Growth and Pro tiers
      const featureCheck = await checkFeatureAccess(orgId, "crawl");
      if (!featureCheck.allowed) {
        return new Response(
          JSON.stringify({
            error: featureCheck.error,
            tier: featureCheck.tier.name,
            feature: "crawl",
            upgradeRequired: true,
          }),
          { status: 403, headers: { "Content-Type": "application/json" } }
        );
      }

      const { url, maxPages = 50 } = await request.json();
      if (!url || typeof url !== "string") {
        return new Response(JSON.stringify({ error: "url is required" }), { status: 400 });
      }

      const validatedUrl = await assertSafeExternalUrl(url);
      const boundedMaxPages = Math.min(200, Math.max(1, Number(maxPages) || 50));

      if (!process.env.FIRECRAWL_API_KEY) {
        return new Response(
          JSON.stringify({ error: "FIRECRAWL_API_KEY is not configured on this server" }),
          { status: 503, headers: { "Content-Type": "application/json" } }
        );
      }

      const reqOrigin = new URL(request.url).origin;
      const webhookBase = process.env.WEBHOOK_BASE_URL || process.env.BETTER_AUTH_URL || reqOrigin;
      const sig = signWebhookParam(activeBotId, "firecrawl-webhook");
      const webhookUrl = `${webhookBase.replace(/\/$/, "")}/api/firecrawl-webhook?chatbotId=${encodeURIComponent(
        activeBotId
      )}&sig=${encodeURIComponent(sig)}`;

      const crawlRes = await fetch("https://api.firecrawl.dev/v1/crawl", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.FIRECRAWL_API_KEY}`,
        },
        body: JSON.stringify({
          url: validatedUrl.toString(),
          limit: boundedMaxPages,
          webhook: webhookUrl,
          scrapeOptions: { formats: ["markdown"] },
        }),
      });

      const data = await crawlRes.json();
      return new Response(JSON.stringify(data), {
        status: crawlRes.ok ? 200 : crawlRes.status,
        headers: { "Content-Type": "application/json" },
      });
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message }), {
        status: err.statusCode || 500,
        headers: { "Content-Type": "application/json" },
      });
    }
  },
});
