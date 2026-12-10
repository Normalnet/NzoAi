import { createServerFileRoute } from "@/lib/server-route";
import { eq, and } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { db } from "../../db";
import { chatbot, websiteSource, knowledge } from "../../db/schema";
import { requireAuthSession, requireOrgRole } from "../../middlewares/auth";
import { chunkDocument } from "../../lib/ai/document-chunking";
import { generateBatchEmbeddings } from "../../lib/ai/embeddings";
import { assertSafeExternalUrl, safeExternalFetch } from "../../lib/security/url-guard";

export const ServerRoute = createServerFileRoute("/api/scrape").methods({
  GET: async ({ request }) => {
    try {
      const authSession = await requireAuthSession(request);
      const activeBotId = authSession.session.activeChatbotId;

      if (!activeBotId) {
        return new Response(JSON.stringify({ websiteSources: [] }), { headers: { "Content-Type": "application/json" } });
      }

      const sources = await db.query.websiteSource.findMany({
        where: eq(websiteSource.chatbotId, activeBotId),
        orderBy: [websiteSource.createdAt],
      });

      return new Response(JSON.stringify({ websiteSources: sources }), {
        headers: { "Content-Type": "application/json" },
      });
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message }), { status: err.statusCode || 500 });
    }
  },

  POST: async ({ request }) => {
    try {
      const { session: authSession } = await requireOrgRole(request, ["owner", "admin"]);
      const activeBotId = authSession.session.activeChatbotId;

      if (!activeBotId) {
        return new Response(JSON.stringify({ error: "No active chatbot selected" }), { status: 400 });
      }

      const { url } = await request.json();
      if (!url || typeof url !== "string") {
        return new Response(JSON.stringify({ error: "url is required" }), { status: 400 });
      }

      const safeUrl = (await assertSafeExternalUrl(url)).toString();

      let markdown = "";
      let metadata: any = { url: safeUrl, title: safeUrl };

      // Use Firecrawl if configured
      if (process.env.FIRECRAWL_API_KEY) {
        try {
          const fcRes = await fetch("https://api.firecrawl.dev/v1/scrape", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${process.env.FIRECRAWL_API_KEY}`,
            },
            body: JSON.stringify({ url: safeUrl, formats: ["markdown"] }),
          });

          if (fcRes.ok) {
            const data = await fcRes.json();
            markdown = data?.data?.markdown || "";
            metadata = data?.data?.metadata || metadata;
          }
        } catch (fcErr) {
          console.warn("[scrape] Firecrawl API fallback:", fcErr);
        }
      }

      // Fallback SSRF-safe fetch
      if (!markdown) {
        try {
          const fetchRes = await safeExternalFetch(safeUrl, { headers: { "User-Agent": "NzoAI-Bot/1.0" } });
          const html = await fetchRes.text();
          markdown = html
            .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
            .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
            .replace(/<[^>]+>/g, " ")
            .replace(/\s+/g, " ")
            .trim();
        } catch (fetchErr: any) {
          return new Response(JSON.stringify({ error: `Failed to fetch URL: ${fetchErr.message}` }), { status: 400 });
        }
      }

      const [created] = await db
        .insert(websiteSource)
        .values({
          id: uuidv4(),
          chatbotId: activeBotId,
          url: safeUrl,
          markdown,
          metadata,
          type: "scrape",
          urlsCrawled: 1,
        })
        .returning();

      // Auto-index scraped website immediately
      if (markdown && markdown.trim().length > 0) {
        try {
          const chunks = chunkDocument(markdown, 500, 20);
          if (chunks.length > 0) {
            const embeddings = await generateBatchEmbeddings(chunks);
            const rows = chunks.map((chunk, idx) => ({
              id: uuidv4(),
              chatbotId: activeBotId,
              source: "website",
              sourceId: created.id,
              content: chunk,
              embedding: embeddings[idx] || new Array(768).fill(0),
              metadata: { url, chunkIndex: idx },
            }));
            for (let i = 0; i < rows.length; i += 50) {
              await db.insert(knowledge).values(rows.slice(i, i + 50));
            }
            await db
              .update(chatbot)
              .set({ trainingStatus: "completed", lastTrainedAt: new Date(), updatedAt: new Date() })
              .where(eq(chatbot.id, activeBotId));
          }
        } catch (e) {
          console.warn("[scrape] Auto-indexing warning:", e);
        }
      }

      return new Response(JSON.stringify({ success: true, websiteSource: created }), {
        headers: { "Content-Type": "application/json" },
      });
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message }), { status: err.statusCode || 500 });
    }
  },

  DELETE: async ({ request }) => {
    try {
      const { session: authSession } = await requireOrgRole(request, ["owner", "admin"]);
      const activeBotId = authSession.session.activeChatbotId;
      const url = new URL(request.url);
      const id = url.searchParams.get("id");

      if (!id || !activeBotId) {
        return new Response(JSON.stringify({ error: "id parameter required" }), { status: 400 });
      }

      await db
        .delete(websiteSource)
        .where(and(eq(websiteSource.id, id), eq(websiteSource.chatbotId, activeBotId)));

      await db
        .delete(knowledge)
        .where(and(eq(knowledge.sourceId, id), eq(knowledge.chatbotId, activeBotId)));

      return new Response(JSON.stringify({ success: true }), {
        headers: { "Content-Type": "application/json" },
      });
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message }), { status: err.statusCode || 500 });
    }
  },
});
