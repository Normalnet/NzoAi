import { createServerFileRoute } from "@/lib/server-route";
import { streamText, convertToCoreMessages } from "ai";
import { resolveChatModelForOrg, sanitizeIncomingChatMessages } from "../../../../lib/ai/providers";
import { systemPrompt } from "../../../../lib/ai/prompts/system-prompt";
import { getActiveActionsForChatbot } from "../../../../lib/ai/get-active-tools";
import { buildActiveTools } from "../../../../lib/ai/build-active-tools";
import {
  getOrCreateChat,
  saveUserMessage,
  saveAssistantMessage,
  getChatbotByEmbedTokenOrName,
} from "../../../../lib/ai/chat-functions";
import { generateChatTitle } from "../../../../lib/ai/generate-titles";
import { checkRateLimit } from "../../../../middlewares/rate-limit";
import { getClientGeo } from "../../../../lib/security/request-meta";
import { isOriginAllowedForChatbot } from "../../../../lib/security/cors";
import { checkOrganizationCredits, recordOrganizationCreditUsage } from "../../../../lib/subscription/credits";

export const ServerRoute = createServerFileRoute("/api/embed/chat/$platformIdentifier").methods({
  OPTIONS: async ({ request }) => {
    const origin = request.headers.get("origin") || "*";
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With",
        Vary: "Origin",
      },
    });
  },

  POST: async ({ params, request }) => {
    const origin = request.headers.get("origin") || "*";
    const corsHeaders = {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      Vary: "Origin",
    };

    try {
      const { platformIdentifier } = params;
      const geo = getClientGeo(request);

      // 1. Rate limiting (20/min/IP per widget)
      const rateResult = await checkRateLimit("widget-chat", `${platformIdentifier}:${geo.ip}`, 20, 60);
      if (!rateResult.success) {
        return new Response(
          JSON.stringify({ error: "Too many requests. Please wait a minute." }),
          {
            status: 429,
            headers: {
              ...corsHeaders,
              "Content-Type": "application/json",
              "Retry-After": String(rateResult.reset),
            },
          }
        );
      }

      // 2. Lookup chatbot
      const bot = await getChatbotByEmbedTokenOrName(platformIdentifier);
      if (!bot) {
        return new Response(JSON.stringify({ error: "Chatbot not found" }), {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (!bot.isEmbeddingEnabled) {
        return new Response(JSON.stringify({ error: "Chatbot embedding is currently disabled" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // 3. Domain validation (including parent ?origin= passed to /bubble or /talk iframe)
      if (!isOriginAllowedForChatbot(bot.allowedDomains as string[], request)) {
        return new Response(JSON.stringify({ error: "Origin domain not permitted" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // 4. Credit check (soft-metering by default unless ENFORCE_HARD_CREDIT_LIMIT=true)
      const creditCheck = await checkOrganizationCredits(bot.organizationId);
      if (!creditCheck.allowed) {
        return new Response(
          JSON.stringify({
            message: "This support assistant is temporarily unavailable. Please leave your contact details or try again later.",
          }),
          {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      const body = await request.json();
      const { id: chatId, messages: rawMessages } = body;

      if (!chatId || typeof chatId !== "string" || !rawMessages || !Array.isArray(rawMessages)) {
        return new Response(JSON.stringify({ error: "Missing required parameters: id, messages" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const messages = sanitizeIncomingChatMessages(rawMessages);

      // 5. Get or create Chat (verifies cross-tenant chat ownership)
      const currentChat = await getOrCreateChat({
        chatId,
        chatbotId: bot.id,
        channel: "widget",
        metadata: {
          country: geo.country,
          city: geo.city,
          ip: geo.ip,
        },
      });

      if (currentChat.status === "escalated") {
        return new Response(
          JSON.stringify({ message: "AI responses are disabled. A human agent will join shortly." }),
          {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      const lastUserMsg = messages[messages.length - 1];
      if (lastUserMsg && lastUserMsg.role === "user") {
        const textContent =
          typeof lastUserMsg.content === "string"
            ? lastUserMsg.content
            : lastUserMsg.parts?.find((p: any) => p.type === "text")?.text || "";

        await saveUserMessage(chatId, [{ type: "text", text: textContent }]);

        if (messages.length <= 1) {
          generateChatTitle(chatId, textContent);
        }
      }

      const actionsMap = await getActiveActionsForChatbot(bot.id);
      const prompt = systemPrompt(bot.name, bot.personality, actionsMap);
      const tools = buildActiveTools(chatId, bot.id, actionsMap);

      const { model: resolvedLanguageModel } = await resolveChatModelForOrg(
        (bot as any).model,
        bot.organizationId,
        { strictTierCheck: false }
      );

      const result = streamText({
        model: resolvedLanguageModel,
        system: prompt,
        messages: convertToCoreMessages(messages),
        tools,
        maxSteps: 5,
        onError: ({ error }) => {
          console.error("[api/embed/chat streamText error]:", error);
        },
        onFinish: async ({ response }) => {
          await recordOrganizationCreditUsage(bot.organizationId, 1);
          if (response?.messages) {
            for (const msg of response.messages) {
              if (msg.role === "assistant") {
                const parts = Array.isArray(msg.content)
                  ? msg.content
                  : [{ type: "text", text: String(msg.content || "") }];
                await saveAssistantMessage(chatId, parts);
              }
            }
          }
        },
      });

      const responseStream = result.toDataStreamResponse({
        getErrorMessage: (err: unknown) => {
          if (err instanceof Error) return err.message;
          return String(err || "An unexpected error occurred");
        },
      });
      for (const [key, value] of Object.entries(corsHeaders)) {
        responseStream.headers.set(key, value);
      }
      return responseStream;
    } catch (err: any) {
      console.error("[api/embed/chat error]:", err);
      return new Response(JSON.stringify({ error: err.message }), {
        status: err.statusCode || 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  },
});
