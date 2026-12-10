import { createServerFileRoute } from "@/lib/server-route";
import { requireSuperAdmin } from "../../../middlewares/auth";
import { fetchPlatformModelsFromDB, AIModelDefinition } from "../../../lib/ai/models";
import { db } from "../../../db";
import { aiModel } from "../../../db/schema";
import { eq } from "drizzle-orm";
import { encryptSecret, MASKED_SECRET_SENTINEL } from "../../../lib/security/crypto";

function sanitizeSuperadminModels(models: AIModelDefinition[]) {
  return models.map((m) => ({
    ...m,
    hasCustomApiKey: Boolean(m.apiKey || m.hasCustomApiKey),
    apiKey: m.apiKey || m.hasCustomApiKey ? MASKED_SECRET_SENTINEL : "",
  }));
}

async function resolveStoredApiKey(modelId: string, incomingApiKey: string | null | undefined): Promise<string | null> {
  const trimmed = typeof incomingApiKey === "string" ? incomingApiKey.trim() : "";
  if (!trimmed) return null;
  if (trimmed === MASKED_SECRET_SENTINEL) {
    const existing = await db.query.aiModel.findFirst({
      where: eq(aiModel.id, modelId),
    });
    return existing?.apiKey ?? null;
  }
  return encryptSecret(trimmed);
}

export const ServerRoute = createServerFileRoute("/api/superadmin/models").methods({
  GET: async ({ request }) => {
    try {
      await requireSuperAdmin(request);
      const models = await fetchPlatformModelsFromDB();
      return new Response(JSON.stringify({ models: sanitizeSuperadminModels(models) }), {
        headers: { "Content-Type": "application/json" },
      });
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message }), { status: err.statusCode || 500 });
    }
  },

  // Add or Edit a model
  POST: async ({ request }) => {
    try {
      await requireSuperAdmin(request);
      const body = await request.json();

      // If array is passed, bulk update
      if (Array.isArray(body?.models)) {
        for (const m of body.models) {
          const cleanModelId = String(m.id || "").trim().toLowerCase();
          if (!cleanModelId) continue;
          const storedApiKey = await resolveStoredApiKey(cleanModelId, m.apiKey);

          await db
            .insert(aiModel)
            .values({
              id: cleanModelId,
              displayName: m.displayName,
              provider: m.provider,
              description: m.description,
              badge: m.badge || null,
              category: m.category || "standard",
              apiKey: storedApiKey,
              apiEndpoint: m.apiEndpoint || null,
              temperature: m.temperature || 70,
              tierRequired: m.tierRequired || "all",
              isActive: m.isActive !== false,
              isDefault: !!m.isDefault,
              orderIndex: m.orderIndex || 0,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: aiModel.id,
              set: {
                displayName: m.displayName,
                provider: m.provider,
                description: m.description,
                badge: m.badge || null,
                category: m.category || "standard",
                apiKey: storedApiKey,
                apiEndpoint: m.apiEndpoint || null,
                temperature: m.temperature || 70,
                tierRequired: m.tierRequired || "all",
                isActive: m.isActive !== false,
                isDefault: !!m.isDefault,
                updatedAt: new Date(),
              },
            });
        }
        const updated = await fetchPlatformModelsFromDB();
        return new Response(
          JSON.stringify({
            success: true,
            message: "Models updated successfully.",
            models: sanitizeSuperadminModels(updated),
          }),
          { headers: { "Content-Type": "application/json" } }
        );
      }

      // Single model create or update
      const {
        id,
        displayName,
        provider,
        description,
        badge,
        category,
        apiKey,
        apiEndpoint,
        temperature,
        tierRequired,
        isActive,
        isDefault,
      } = body;

      if (!id || !displayName || !provider) {
        return new Response(
          JSON.stringify({ error: "Model identifier, display name, and provider are required." }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        );
      }

      const cleanId = id.trim().toLowerCase();
      const storedApiKey = await resolveStoredApiKey(cleanId, apiKey);

      if (isDefault) {
        await db.update(aiModel).set({ isDefault: false });
      }

      await db
        .insert(aiModel)
        .values({
          id: cleanId,
          displayName: displayName.trim(),
          provider: provider.trim().toLowerCase(),
          description: description?.trim() || `Advanced ${provider} AI model.`,
          badge: badge?.trim() || null,
          category: category || "standard",
          apiKey: storedApiKey,
          apiEndpoint: apiEndpoint?.trim() || null,
          temperature: typeof temperature === "number" ? temperature : 70,
          tierRequired: tierRequired || "all",
          isActive: isActive !== false,
          isDefault: !!isDefault,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: aiModel.id,
          set: {
            displayName: displayName.trim(),
            provider: provider.trim().toLowerCase(),
            description: description?.trim() || `Advanced ${provider} AI model.`,
            badge: badge?.trim() || null,
            category: category || "standard",
            apiKey: storedApiKey,
            apiEndpoint: apiEndpoint?.trim() || null,
            temperature: typeof temperature === "number" ? temperature : 70,
            tierRequired: tierRequired || "all",
            isActive: isActive !== false,
            isDefault: !!isDefault,
            updatedAt: new Date(),
          },
        });

      const updatedList = await fetchPlatformModelsFromDB();

      return new Response(
        JSON.stringify({
          success: true,
          message: `Model "${displayName}" saved to AI stack successfully.`,
          models: sanitizeSuperadminModels(updatedList),
        }),
        { headers: { "Content-Type": "application/json" } }
      );
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message }), { status: err.statusCode || 500 });
    }
  },

  DELETE: async ({ request }) => {
    try {
      await requireSuperAdmin(request);
      const url = new URL(request.url);
      const modelId = url.searchParams.get("id");

      if (!modelId) {
        return new Response(JSON.stringify({ error: "Model ID is required." }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      await db.delete(aiModel).where(eq(aiModel.id, modelId));
      const updatedList = await fetchPlatformModelsFromDB();

      return new Response(
        JSON.stringify({
          success: true,
          message: `Model "${modelId}" removed from platform catalog.`,
          models: sanitizeSuperadminModels(updatedList),
        }),
        { headers: { "Content-Type": "application/json" } }
      );
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message }), { status: err.statusCode || 500 });
    }
  },

  PATCH: async ({ request }) => {
    try {
      await requireSuperAdmin(request);
      const body = await request.json();
      const { id, isActive, isDefault } = body;

      if (!id) {
        return new Response(JSON.stringify({ error: "Model ID is required." }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      const updates: any = { updatedAt: new Date() };
      if (typeof isActive === "boolean") updates.isActive = isActive;

      if (isDefault) {
        await db.update(aiModel).set({ isDefault: false });
        updates.isDefault = true;
      }

      await db.update(aiModel).set(updates).where(eq(aiModel.id, id));
      const updatedList = await fetchPlatformModelsFromDB();

      return new Response(
        JSON.stringify({
          success: true,
          models: sanitizeSuperadminModels(updatedList),
        }),
        { headers: { "Content-Type": "application/json" } }
      );
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message }), { status: err.statusCode || 500 });
    }
  },
});
