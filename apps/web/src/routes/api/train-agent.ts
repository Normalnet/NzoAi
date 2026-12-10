import { createServerFileRoute } from "@/lib/server-route";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { db } from "../../db";
import {
  chatbot,
  knowledge,
  textSource,
  question,
  websiteSource,
  documentSource,
} from "../../db/schema";
import { chunkDocument, extractTextFromDocument } from "../../lib/ai/document-chunking";
import { generateBatchEmbeddings } from "../../lib/ai/embeddings";
import { requireOrgRole } from "../../middlewares/auth";
import { safeExternalFetch } from "../../lib/security/url-guard";

function chunkCacheKey(source: string, sourceId: string, content: string): string {
  const hash = crypto.createHash("sha256").update(content, "utf8").digest("hex");
  return `${source}:${sourceId}:${hash}`;
}

function isNonZeroEmbedding(vec: number[] | null | undefined): vec is number[] {
  if (!Array.isArray(vec) || vec.length !== 768) return false;
  return vec.some((v) => v !== 0);
}

export const ServerRoute = createServerFileRoute("/api/train-agent").methods({
  POST: async ({ request }) => {
    try {
      const { session: authSession } = await requireOrgRole(request, ["owner", "admin"]);
      const activeBotId = authSession.session.activeChatbotId;

      if (!activeBotId) {
        return new Response(JSON.stringify({ error: "No active chatbot selected" }), { status: 400 });
      }

      // 1. Mark training in progress without deleting live knowledge rows yet
      await db
        .update(chatbot)
        .set({ trainingStatus: "in-progress", updatedAt: new Date() })
        .where(eq(chatbot.id, activeBotId));

      try {
        // 2. Snapshot existing embeddings by content hash for incremental re-indexing
        const existingKnowledge = await db.query.knowledge.findMany({
          where: eq(knowledge.chatbotId, activeBotId),
        });
        const cachedEmbeddings = new Map<string, number[]>();
        for (const row of existingKnowledge) {
          if (isNonZeroEmbedding(row.embedding)) {
            cachedEmbeddings.set(chunkCacheKey(row.source, row.sourceId, row.content), row.embedding);
          }
        }

        // 3. Load all sources in parallel
        const [textSourcesList, questionsList, websiteSourcesList, documentSourcesList] = await Promise.all([
          db.query.textSource.findMany({ where: eq(textSource.chatbotId, activeBotId) }),
          db.query.question.findMany({ where: eq(question.chatbotId, activeBotId) }),
          db.query.websiteSource.findMany({ where: eq(websiteSource.chatbotId, activeBotId) }),
          db.query.documentSource.findMany({ where: eq(documentSource.chatbotId, activeBotId) }),
        ]);

        const totalSourcesCount =
          textSourcesList.length + questionsList.length + websiteSourcesList.length + documentSourcesList.length;

        interface PendingChunk {
          id: string;
          chatbotId: string;
          source: string;
          sourceId: string;
          content: string;
          embedInput: string;
          embedding?: number[];
          metadata: any;
        }

        const pendingChunks: PendingChunk[] = [];

        // Text sources
        for (const ts of textSourcesList) {
          const chunks = chunkDocument(ts.content, 500, 20);
          chunks.forEach((chunk, idx) => {
            pendingChunks.push({
              id: uuidv4(),
              chatbotId: activeBotId,
              source: "text",
              sourceId: ts.id,
              content: chunk,
              embedInput: chunk,
              embedding: cachedEmbeddings.get(chunkCacheKey("text", ts.id, chunk)),
              metadata: { title: ts.title, chunkIndex: idx },
            });
          });
        }

        // Q&A questions
        for (const q of questionsList) {
          const fullContent = `Question: ${q.question}\nAnswer: ${q.answer}`;
          pendingChunks.push({
            id: uuidv4(),
            chatbotId: activeBotId,
            source: "qna",
            sourceId: q.id,
            content: fullContent,
            embedInput: q.question,
            embedding: cachedEmbeddings.get(chunkCacheKey("qna", q.id, fullContent)),
            metadata: { question: q.question, answer: q.answer },
          });
        }

        // Website sources
        for (const ws of websiteSourcesList) {
          const chunks = chunkDocument(ws.markdown, 500, 20);
          chunks.forEach((chunk, idx) => {
            pendingChunks.push({
              id: uuidv4(),
              chatbotId: activeBotId,
              source: "website",
              sourceId: ws.id,
              content: chunk,
              embedInput: chunk,
              embedding: cachedEmbeddings.get(chunkCacheKey("website", ws.id, chunk)),
              metadata: { url: ws.url, chunkIndex: idx },
            });
          });
        }

        // Document sources
        for (const ds of documentSourcesList) {
          try {
            let text = ds.content || "";
            if (!text) {
              if (ds.url && ds.url.startsWith("data:")) {
                const match = ds.url.match(/^data:([^;]+);base64,(.+)$/);
                if (match) {
                  const mimeType = match[1];
                  const buffer = Buffer.from(match[2], "base64");
                  text = await extractTextFromDocument(buffer, mimeType, ds.name);
                }
              } else if (ds.url && (ds.url.startsWith("http://") || ds.url.startsWith("https://"))) {
                const fileRes = await safeExternalFetch(ds.url);
                if (fileRes.ok) {
                  const arrayBuf = await fileRes.arrayBuffer();
                  text = await extractTextFromDocument(Buffer.from(arrayBuf), ds.type, ds.name);
                }
              }
            }

            if (text && text.trim().length > 0) {
              const chunks = chunkDocument(text, 500, 20);
              chunks.forEach((chunk, idx) => {
                pendingChunks.push({
                  id: uuidv4(),
                  chatbotId: activeBotId,
                  source: "document",
                  sourceId: ds.id,
                  content: chunk,
                  embedInput: chunk,
                  embedding: cachedEmbeddings.get(chunkCacheKey("document", ds.id, chunk)),
                  metadata: { documentName: ds.name, chunkIndex: idx },
                });
              });
            }
          } catch (docErr) {
            console.warn(`[train] Skipped document ${ds.name}:`, docErr);
          }
        }

        // 4. Generate embeddings ONLY for new/changed chunks with bounded concurrency (4 parallel batches of 50)
        const uncached = pendingChunks.filter((c) => !c.embedding);
        const reusedChunksCount = pendingChunks.length - uncached.length;
        const BATCH_SIZE = 50;
        const CONCURRENCY = 4;

        const batches: PendingChunk[][] = [];
        for (let i = 0; i < uncached.length; i += BATCH_SIZE) {
          batches.push(uncached.slice(i, i + BATCH_SIZE));
        }

        for (let i = 0; i < batches.length; i += CONCURRENCY) {
          const group = batches.slice(i, i + CONCURRENCY);
          await Promise.all(
            group.map(async (batch) => {
              const vectors = await generateBatchEmbeddings(batch.map((b) => b.embedInput));
              batch.forEach((item, idx) => {
                item.embedding = vectors[idx] || new Array(768).fill(0);
              });
            })
          );
        }

        const rowsToInsert = pendingChunks.map((c) => ({
          id: c.id,
          chatbotId: c.chatbotId,
          source: c.source,
          sourceId: c.sourceId,
          content: c.content,
          embedding: c.embedding || new Array(768).fill(0),
          metadata: c.metadata,
        }));

        // 5. Atomic DB swap inside a single transaction: zero live RAG downtime on failure/timeout
        await db.transaction(async (tx) => {
          await tx.delete(knowledge).where(eq(knowledge.chatbotId, activeBotId));

          for (let i = 0; i < rowsToInsert.length; i += 50) {
            await tx.insert(knowledge).values(rowsToInsert.slice(i, i + 50));
          }

          await tx
            .update(chatbot)
            .set({
              trainingStatus: "completed",
              lastTrainedAt: new Date(),
              sourcesCount: totalSourcesCount,
              updatedAt: new Date(),
            })
            .where(eq(chatbot.id, activeBotId));
        });

        return new Response(
          JSON.stringify({
            success: true,
            totalSources: totalSourcesCount,
            totalChunks: rowsToInsert.length,
            reusedChunks: reusedChunksCount,
            newlyEmbeddedChunks: uncached.length,
          }),
          { headers: { "Content-Type": "application/json" } }
        );
      } catch (trainErr: any) {
        console.error("[train error]:", trainErr);
        await db
          .update(chatbot)
          .set({ trainingStatus: "failed", updatedAt: new Date() })
          .where(eq(chatbot.id, activeBotId));

        return new Response(JSON.stringify({ error: trainErr.message }), { status: 500 });
      }
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message }), { status: err.statusCode || 500 });
    }
  },
});
