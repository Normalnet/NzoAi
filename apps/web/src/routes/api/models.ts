import { createServerFileRoute } from "@/lib/server-route";
import { fetchPlatformModelsFromDB } from "../../lib/ai/models";

export const ServerRoute = createServerFileRoute("/api/models").methods({
  GET: async () => {
    try {
      const allModels = await fetchPlatformModelsFromDB();
      // Never expose apiKey or apiEndpoint to client/public callers
      const activeModels = allModels
        .filter((m) => m.isActive)
        .map(({ apiKey: _k, apiEndpoint: _e, hasCustomApiKey: _h, ...safeModel }) => safeModel);

      return new Response(JSON.stringify({ models: activeModels }), {
        headers: { "Content-Type": "application/json" },
      });
    } catch (err: any) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 });
    }
  },
});
