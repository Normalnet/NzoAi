import { createServerFileRoute } from "@/lib/server-route";
import { v4 as uuidv4 } from "uuid";
import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { websiteSource } from "../../db/schema";
import { verifyWebhookParam } from "../../lib/security/crypto";

export const ServerRoute = createServerFileRoute("/api/firecrawl-webhook").methods({
  POST: async ({ request }) => {
    try {
      const reqUrl = new URL(request.url);
      const queryChatbotId = reqUrl.searchParams.get("chatbotId");
      const sig = reqUrl.searchParams.get("sig");

      const body = await request.json();
      const eventType = body.type || body.event;
      const jobId = String(body.id || body.jobId || "unknown");
      const targetChatbotId = queryChatbotId || body.chatbotId || body.metadata?.chatbotId;

      if (!targetChatbotId) {
        console.warn("[firecrawl-webhook] Received event without chatbotId:", eventType, jobId);
        return new Response(JSON.stringify({ error: "Missing chatbotId parameter" }), { status: 400 });
      }

      // Verify HMAC webhook signature so external callers cannot poison tenant knowledge bases
      if (!verifyWebhookParam(targetChatbotId, sig, "firecrawl-webhook")) {
        console.warn(`[firecrawl-webhook] Invalid or missing webhook signature for chatbot ${targetChatbotId}`);
        return new Response(JSON.stringify({ error: "Invalid webhook signature" }), { status: 401 });
      }

      const upsertCrawledPages = async (pages: any[]) => {
        for (const page of pages) {
          if (!page) continue;
          const pageUrl = page.metadata?.sourceURL || page.metadata?.url || page.url;
          const markdown = page.markdown || "";
          if (!pageUrl || !markdown) continue;

          // Deduplicate within the same chatbot + crawl job + URL
          const existing = await db.query.websiteSource.findFirst({
            where: and(
              eq(websiteSource.chatbotId, targetChatbotId),
              eq(websiteSource.crawlJobId, jobId),
              eq(websiteSource.url, pageUrl)
            ),
          });

          if (existing) continue;

          await db.insert(websiteSource).values({
            id: uuidv4(),
            chatbotId: targetChatbotId,
            url: pageUrl,
            markdown,
            metadata: page.metadata || { title: pageUrl },
            type: "crawl",
            urlsCrawled: 1,
            crawlJobId: jobId,
          });
        }
      };

      if (eventType === "crawl.page" || eventType === "page") {
        const pages = Array.isArray(body.data) ? body.data : [body.data];
        await upsertCrawledPages(pages);
      } else if (eventType === "crawl.completed" || eventType === "completed") {
        if (Array.isArray(body.data)) {
          await upsertCrawledPages(body.data);
        }
        console.log(`[firecrawl-webhook] Crawl job ${jobId} completed successfully.`);
      }

      return new Response(JSON.stringify({ success: true }), {
        headers: { "Content-Type": "application/json" },
      });
    } catch (err: any) {
      console.error("[firecrawl-webhook] Error processing webhook:", err);
      return new Response(JSON.stringify({ error: err.message }), { status: 500 });
    }
  },
});
