-- Additive, zero-downtime production hardening migration for NzoAI
-- Safe to run multiple times against live Neon / PostgreSQL deployments

CREATE EXTENSION IF NOT EXISTS vector;

-- 1. pgvector HNSW cosine similarity index for fast RAG retrieval
CREATE INDEX IF NOT EXISTS "knowledge_embedding_hnsw_idx"
  ON "knowledge" USING hnsw ("embedding" vector_cosine_ops);

-- 2. High-traffic foreign-key & inbox/analytics pagination indexes
CREATE INDEX IF NOT EXISTS "chat_chatbot_created_idx"
  ON "Chat" ("chatbot_id", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "chat_chatbot_status_idx"
  ON "Chat" ("chatbot_id", "status");

CREATE INDEX IF NOT EXISTS "message_chat_created_idx"
  ON "Message" ("chatId", "createdAt" ASC);

CREATE INDEX IF NOT EXISTS "member_user_org_idx"
  ON "member" ("user_id", "organization_id");

CREATE INDEX IF NOT EXISTS "member_org_idx"
  ON "member" ("organization_id");

CREATE INDEX IF NOT EXISTS "subscription_reference_idx"
  ON "subscription" ("reference_id");

CREATE INDEX IF NOT EXISTS "visitor_analytics_chatbot_created_idx"
  ON "visitor_analytics" ("chatbot_id", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "website_source_dedup_idx"
  ON "website_source" ("chatbot_id", "crawl_job_id", "url");

CREATE INDEX IF NOT EXISTS "credits_usage_user_date_idx"
  ON "credits_usage" ("user_id", "date");

-- 3. Immutable security & superadmin audit log table
CREATE TABLE IF NOT EXISTS "audit_log" (
  "id" text PRIMARY KEY NOT NULL,
  "actor_user_id" text,
  "actor_email" text,
  "action" text NOT NULL,
  "target_type" text,
  "target_id" text,
  "organization_id" text,
  "ip_address" text,
  "metadata" jsonb,
  "created_at" timestamp DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "audit_log_actor_idx"
  ON "audit_log" ("actor_user_id");

CREATE INDEX IF NOT EXISTS "audit_log_org_idx"
  ON "audit_log" ("organization_id", "created_at" DESC);
