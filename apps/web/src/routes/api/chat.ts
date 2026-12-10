import { createServerFileRoute } from "@/lib/server-route";
import { streamText, convertToCoreMessages } from "ai";
import { eq } from "drizzle-orm";
import { db } from "../../db";
import { chatbot } from "../../db/schema";
import { resolveChatModelForOrg, sanitizeIncomingChatMessages } from "../../lib/ai/providers";
import { systemPrompt } from "../../lib/ai/prompts/system-prompt";
import { getActiveActionsForChatbot } from "../../lib/ai/get-active-tools";
import { buildActiveTools } from "../../lib/ai/build-active-tools";
import { getOrCreateChat, saveUserMessage, saveAssistantMessage } from "../../lib/ai/chat-functions";
import { generateChatTitle } from "../../lib/ai/generate-titles";
import { isSuperAdmin, requireAuthSession } from "../../middlewares/auth";
import { checkRateLimit } from "../../middlewares/rate-limit";
import { getClientIp } from "../../lib/security/request-meta";
import { checkOrganizationCredits, recordOrganizationCreditUsage } from "../../lib/subscription/credits";

export const ServerRoute = createServerFileRoute("/api/chat").methods({
  POST: async ({ request }) => {
    try {
      const authSession = await requireAuthSession(request);
      const activeBotId = authSession.session.activeChatbotId;

      if (!activeBotId) {
        return new Response(JSON.stringify({ error: "No active chatbot selected" }), { status: 404 });
      }

      const clientIp = getClientIp(request);
      const rateResult = await checkRateLimit("playground-chat", `${authSession.user.id}:${clientIp}`, 30, 60);
      if (!rateResult.success) {
        return new Response(JSON.stringify({ error: "Rate limit exceeded. Please wait a moment." }), {
          status: 429,
          headers: { "Retry-After": String(rateResult.reset) },
        });
      }

      const body = await request.json();
      const { id: chatId, messages: rawMessages, model: requestedModel } = body;

      if (!chatId || typeof chatId !== "string" || !rawMessages || !Array.isArray(rawMessages)) {
        return new Response(JSON.stringify({ error: "Missing required parameters: id, messages" }), { status: 400 });
      }

      const messages = sanitizeIncomingChatMessages(rawMessages);

      const bot = await db.query.chatbot.findFirst({
        where: eq(chatbot.id, activeBotId),
      });

      if (!bot) {
        return new Response(JSON.stringify({ error: "Chatbot not found" }), { status: 404 });
      }

      const superadmin = isSuperAdmin(authSession.user);
      if (!superadmin) {
        const creditCheck = await checkOrganizationCredits(bot.organizationId, authSession.user.id);
        if (!creditCheck.allowed) {
          return new Response(
            JSON.stringify({
              error: `Monthly credit limit reached (${creditCheck.used}/${creditCheck.limit}). Please upgrade your workspace plan.`,
            }),
            { status: 402, headers: { "Content-Type": "application/json" } }
          );
        }
      }

      const { model: resolvedLanguageModel } = await resolveChatModelForOrg(
        requestedModel || (bot as any).model,
        bot.organizationId,
        {
          strictTierCheck: Boolean(requestedModel),
          bypassTierCheck: superadmin,
        }
      );

      const currentChat = await getOrCreateChat({
        chatId,
        chatbotId: activeBotId,
        userId: authSession.user.id,
        channel: "web",
      });

      if (currentChat.status === "escalated" && currentChat.channel !== "web") {
        return new Response(
          JSON.stringify({ message: "AI responses are disabled while a human agent is active." }),
          { headers: { "Content-Type": "application/json" } }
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

      const actionsMap = await getActiveActionsForChatbot(activeBotId);
      const prompt = systemPrompt(bot.name, bot.personality, actionsMap);
      const tools = buildActiveTools(chatId, activeBotId, actionsMap);

      const result = streamText({
        model: resolvedLanguageModel,
        system: prompt,
        messages: convertToCoreMessages(messages),
        tools,
        maxSteps: 5,
        onError: ({ error }) => {
          console.error("[api/chat streamText error]:", error);
        },
        onFinish: async ({ response }) => {
          await recordOrganizationCreditUsage(bot.organizationId, 1, authSession.user.id);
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

      return result.toDataStreamResponse({
        getErrorMessage: (error: any) => error?.message || "An error occurred while generating the response.",
      });
    } catch (err: any) {
      console.error("[api/chat error]:", err);
      return new Response(JSON.stringify({ error: err.message }), { status: err.statusCode || 500 });
    }
  },
});
