import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { createOpenAI } from "@ai-sdk/openai";
import { wrapLanguageModel, type LanguageModelV1 } from "ai";
import { fetchPlatformModelsFromDB, type AIModelDefinition } from "./models";
import { getOrganizationPlan } from "../subscription/tier-limits";
import { ChatSDKError } from "../errors";

try {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  dotenv.config();
  dotenv.config({ path: path.resolve(__dirname, "../../../.env") });
  dotenv.config({ path: path.resolve(__dirname, "../../../../../.env.local") });
  dotenv.config({ path: path.resolve(__dirname, "../../../../../.env") });
} catch {}

const defaultApiKey = process.env.NEON_AI_GATEWAY_TOKEN || process.env.OPENAI_API_KEY || "";
const defaultBaseURL = process.env.NEON_AI_GATEWAY_BASE_URL
  ? `${process.env.NEON_AI_GATEWAY_BASE_URL}/v1`
  : undefined;

export const openai = createOpenAI({
  apiKey: defaultApiKey,
  baseURL: defaultBaseURL,
});

/** Platform-wide fallback model when a chatbot / request does not specify one. */
export const DEFAULT_CHAT_MODEL_ID = "gpt-6-luna";

const PROVIDER_COMPAT_ENDPOINTS: Record<string, string> = {
  google: "https://generativelanguage.googleapis.com/v1beta/openai",
  groq: "https://api.groq.com/openai/v1",
  mistral: "https://api.mistral.ai/v1",
};

const TIER_RANK: Record<string, number> = {
  all: 0,
  starter: 0,
  growth: 1,
  pro: 2,
  enterprise: 3,
  master: 4,
};

function isReasoningFamily(modelId: string): boolean {
  return /^(gpt-6|gpt-5|o\d)/i.test(modelId);
}

function buildLanguageModelFromDefinition(modelId: string, def?: AIModelDefinition): LanguageModelV1 {
  const customKey = def?.apiKey;
  const customEndpoint =
    def?.apiEndpoint ||
    (customKey && def?.provider ? PROVIDER_COMPAT_ENDPOINTS[def.provider] : undefined);

  const client =
    customKey || customEndpoint
      ? createOpenAI({
          apiKey: customKey || defaultApiKey,
          baseURL: customEndpoint || defaultBaseURL,
          compatibility: customEndpoint ? "compatible" : "strict",
        })
      : openai;

  if (!isReasoningFamily(modelId) || customEndpoint) {
    if (typeof def?.temperature === "number") {
      const normalizedTemp = Math.min(2, Math.max(0, def.temperature / 100));
      return wrapLanguageModel({
        model: client(modelId),
        middleware: {
          transformParams: async ({ params }) => ({
            ...params,
            temperature: params.temperature ?? normalizedTemp,
          }),
        },
      });
    }
    return client(modelId);
  }

  return wrapLanguageModel({
    model: client.responses(modelId),
    middleware: {
      transformParams: async ({ params }) => ({
        ...params,
        temperature: undefined,
        providerMetadata: {
          ...params.providerMetadata,
          openai: {
            ...(params.providerMetadata?.openai || {}),
            strictJsonSchema: false,
          },
        },
      }),
    },
  });
}

export function getChatModel(modelId: string = DEFAULT_CHAT_MODEL_ID): LanguageModelV1 {
  return buildLanguageModelFromDefinition(modelId);
}

/**
 * Resolves a chatbot/request model against the Superadmin `ai_model` catalog,
 * enforcing active status and plan tier requirements with graceful fallback for live widgets.
 */
export async function resolveChatModelForOrg(
  requestedModelId: string | undefined,
  organizationId?: string | null,
  options: { strictTierCheck?: boolean; bypassTierCheck?: boolean } = {}
): Promise<{ model: LanguageModelV1; resolvedModelId: string }> {
  const catalog = await fetchPlatformModelsFromDB();
  const defaultDef =
    catalog.find((m) => m.isActive && m.isDefault) ||
    catalog.find((m) => m.isActive) ||
    undefined;
  const fallbackId = defaultDef?.id || DEFAULT_CHAT_MODEL_ID;

  const targetId = (requestedModelId || fallbackId).trim();
  const matchedDef = catalog.find((m) => m.id.toLowerCase() === targetId.toLowerCase());

  // If model was disabled by Superadmin, gracefully use platform default
  if (matchedDef && !matchedDef.isActive) {
    if (options.strictTierCheck) {
      throw new ChatSDKError("forbidden:model_inactive", `Model "${matchedDef.displayName}" is currently disabled.`, 403);
    }
    return {
      model: buildLanguageModelFromDefinition(fallbackId, defaultDef),
      resolvedModelId: fallbackId,
    };
  }

  // Enforce tier gating if configured on the model
  if (matchedDef && matchedDef.tierRequired && matchedDef.tierRequired !== "all" && organizationId && !options.bypassTierCheck) {
    const plan = await getOrganizationPlan(organizationId);
    const orgRank = TIER_RANK[plan.id] ?? 0;
    const reqRank = TIER_RANK[matchedDef.tierRequired.toLowerCase()] ?? 0;

    if (orgRank < reqRank) {
      if (options.strictTierCheck) {
        throw new ChatSDKError(
          "forbidden:model_tier",
          `Model "${matchedDef.displayName}" requires the ${matchedDef.tierRequired} plan tier or higher.`,
          403
        );
      }
      return {
        model: buildLanguageModelFromDefinition(fallbackId, defaultDef),
        resolvedModelId: fallbackId,
      };
    }
  }

  return {
    model: buildLanguageModelFromDefinition(matchedDef?.id || targetId, matchedDef),
    resolvedModelId: matchedDef?.id || targetId,
  };
}

/**
 * Bounds incoming chat message arrays to prevent unbounded context stuffing and token-exhaustion attacks.
 */
export function sanitizeIncomingChatMessages(
  messages: any[],
  maxMessages = 30,
  maxCharsPerMessage = 8000
): any[] {
  const sliced = messages.slice(-maxMessages);
  return sliced.map((msg) => {
    const next = { ...msg };
    if (typeof next.content === "string" && next.content.length > maxCharsPerMessage) {
      next.content = next.content.slice(0, maxCharsPerMessage);
    }
    if (Array.isArray(next.parts)) {
      next.parts = next.parts.map((part: any) => {
        if (part?.type === "text" && typeof part.text === "string" && part.text.length > maxCharsPerMessage) {
          return { ...part, text: part.text.slice(0, maxCharsPerMessage) };
        }
        return part;
      });
    }
    return next;
  });
}

export const CHAT_MODEL = getChatModel(DEFAULT_CHAT_MODEL_ID);

export const EMBEDDING_MODEL = openai.embedding("text-embedding-3-small", {
  dimensions: 768,
});
