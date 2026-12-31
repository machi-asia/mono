import { NextResponse } from "next/server";
import {
  listMemoryIndexes,
  getPersonalization,
  recordAndCheckUsage,
  createClient,
} from "@mono/database";
import {
  runAgentChat,
  runAgentChatStream,
  formatErrorCallout,
  createLangfuseTrace,
  setMemoryToolContext,
  clearMemoryToolContext,
  setBudgeterClientDate,
  clearBudgeterClientDate,
  PERSONALIZATION_CONTEXT_MARKER,
  buildMemoryIndexContext,
  hasMemoryContext,
  type ChatMessage,
  type ChatImageAttachment,
} from "@mono/rose/agent";
import { checkAndIncrementRoseUsage, calculateRoseTurnCost, ROSE_MAX_IMAGES_PER_MESSAGE } from "./usage-calc";
import { resolveRequestAuth } from "../security/guard";
import { getRoseChatStore } from "./chat-store";
import { recordVisitorPresenceFromRequest } from "../usage/tracker";

export async function getAuthUser(
  req: Request
): Promise<{ user: any; supabaseClient: any } | null> {
  const auth = await resolveRequestAuth(req);
  if (!auth.user && !auth.isAuthenticated) {
    return null;
  }
  return {
    user: auth.user || {
      id: auth.userId,
      roles: auth.roles,
      is_anonymous: auth.isAnonymous,
    },
    supabaseClient: auth.supabaseClient,
  };
}

export async function handleRoseChat(req: Request): Promise<Response> {
  try {
    const body = await req.json().catch(() => ({}));
    let message = typeof body.message === "string" ? body.message.trim() : "";
    const history: ChatMessage[] = Array.isArray(body.history) ? body.history : [];

    // Support OpenAI-style messages array from playground if body.message is omitted
    if (!message && Array.isArray(body.messages) && body.messages.length > 0) {
      const last = body.messages[body.messages.length - 1];
      if (last && typeof last.content === "string") {
        message = last.content.trim();
      }
    }

    const wantsStream =
      req.headers.get("accept")?.includes("text/event-stream") ||
      (body.stream === true && body.stream !== false) ||
      (body.stream === undefined && !Array.isArray(body.messages));

    const validImages: ChatImageAttachment[] = [];
    if (body.images !== undefined) {
      if (!Array.isArray(body.images)) {
        return NextResponse.json(
          { error: { code: "bad_request", message: "'images' must be an array." } },
          { status: 400 }
        );
      }
      if (body.images.length > ROSE_MAX_IMAGES_PER_MESSAGE) {
        return NextResponse.json(
          {
            error: {
              code: "bad_request",
              message: `Maximum ${ROSE_MAX_IMAGES_PER_MESSAGE} photos allowed per message.`,
            },
          },
          { status: 400 }
        );
      }
      for (const item of body.images) {
        const rawUrl = typeof item?.dataUrl === "string" ? item.dataUrl.trim() : "";
        const isDataImg = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(rawUrl);
        const isHttpsImg = /^https:\/\/[^\s]+$/i.test(rawUrl);
        if (!rawUrl || (!isDataImg && !isHttpsImg) || rawUrl.length > 4_500_000) {
          return NextResponse.json(
            {
              error: {
                code: "bad_request",
                message: "Each photo must be a valid PNG, JPEG, WebP, or GIF under 3.3 MB.",
              },
            },
            { status: 400 }
          );
        }
        validImages.push({
          dataUrl: rawUrl,
          mimeType: typeof item?.mimeType === "string" ? item.mimeType : "image/png",
          name: typeof item?.name === "string" ? item.name.slice(0, 120) : undefined,
        });
      }
    }

    const photoCount = validImages.length;
    const effectiveMessage =
      message || (photoCount > 0 ? "Please read and analyze the attached photo(s)." : "");
    const persistedUserMessage =
      message && photoCount > 0
        ? `${message}\n[Attached ${photoCount} photo${photoCount > 1 ? "s" : ""}]`
        : message || `[Attached ${photoCount} photo${photoCount > 1 ? "s" : ""}]`;

    if (!effectiveMessage) {
      return NextResponse.json(
        { error: { code: "bad_request", message: "A 'message' string or attached photo is required." } },
        { status: 400 }
      );
    }

    const auth = await resolveRequestAuth(req);
    const userId = auth.userId;
    const userRoles = auth.roles;
    const clientOverride = auth.supabaseClient;
    const conversationId =
      typeof body.conversationId === "string" && body.conversationId.trim()
        ? body.conversationId.trim()
        : `conv_${userId.slice(0, 8)}_${Date.now()}`;
    const userEmail = (auth.user?.email as string | undefined) ?? null;
    const userName =
      (auth.user?.user_metadata?.full_name as string | undefined) ||
      (auth.user?.user_metadata?.name as string | undefined) ||
      (auth.isAnonymous ? "Guest" : userEmail?.split("@")[0] || "User");
    const originApp = typeof body.originApp === "string" && body.originApp.trim() ? body.originApp.trim() : "rose";
    const rawClientDate = typeof body.clientDate === "string" ? body.clientDate.trim() : "";
    const clientDate = /^\d{4}-\d{2}-\d{2}$/.test(rawClientDate)
      ? rawClientDate
      : new Date().toISOString().slice(0, 10);

    await recordVisitorPresenceFromRequest(req, auth, {
      app: originApp,
      pathname: "/chat",
    });

    // 1. Check & increment Rose conversation turns quota (4x per attached photo)
    const turnCost = calculateRoseTurnCost(photoCount);
    const usage = await checkAndIncrementRoseUsage(userId, userRoles, clientOverride, turnCost);
    if (!usage.allowed) {
      const costNote =
        photoCount > 0
          ? ` This message costs ${turnCost} turns (${photoCount} photo${photoCount > 1 ? "s" : ""} × 4x usage).`
          : "";
      const limitReason =
        usage.exceededType === "daily"
          ? `Daily message quota reached (${usage.dailyCount}/${usage.dailyLimit}).${costNote}`
          : `Weekly message quota reached (${usage.count}/${usage.limit}).${costNote}`;

      if (wantsStream) {
        const encoder = new TextEncoder();
        const payload = `data: ${JSON.stringify({
          type: "done",
          text: `> [!warning] Quota Limit Reached\n> ${limitReason}`,
          emotion: "sleeping",
          traces: ["quota_limit"],
          usage,
        })}\n\n`;
        return new Response(encoder.encode(payload), {
          headers: {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache, no-transform",
            Connection: "keep-alive",
          },
        });
      }

      return NextResponse.json(
        {
          error: { code: "usage_limit_exceeded", message: limitReason },
          text: `> [!warning] Quota Limit Reached\n> ${limitReason}`,
          emotion: "sleeping",
          usage,
          quota: {
            locked: true,
            metric: "turns",
            role: auth.role,
            dailyUsed: usage.dailyCount,
            dailyLimit: usage.dailyLimit,
            monthlyUsed: usage.count,
            monthlyLimit: usage.limit,
            remaining: 0,
            exceededType: usage.exceededType,
          },
        },
        { status: 429 }
      );
    }

    const langfuseTrace = createLangfuseTrace({
      userId,
      sessionId: typeof body.conversationId === "string" ? body.conversationId : undefined,
      input: message,
      tags: ["rose", auth.isAnonymous ? "guest" : "authenticated"],
      metadata: {
        wantsStream,
        roles: userRoles,
      },
    });

    let memoryIndexes: any[] = [];
    let userPersonalization: any = null;
    const dbClient = clientOverride || createClient();

    try {
      memoryIndexes = await listMemoryIndexes(dbClient, { userId });
    } catch {
      // ignore memory retrieval errors gracefully
    }

    try {
      userPersonalization = await getPersonalization(dbClient, userId);
    } catch {
      // ignore personalization retrieval errors gracefully
    }

    setMemoryToolContext(userId, dbClient);
    setBudgeterClientDate(clientDate);

    const contextSections: string[] = [];

    if (originApp === "budgeter") {
      contextSections.push(
        `[ACTIVE_APP_CONTEXT: Machi Budgeter]\n- Today's actual current local date is ${clientDate} (do NOT describe it as a future date).\n- You are assisting inside the user's live Budgeter workspace (budgeter.machi.asia), which includes cashflow, subscriptions, one-time transactions, AND integrated peer debts / flexible partial payments.\n- For one-time expenses/income or subscriptions, execute addBudgetTransaction / addBudgetSubscription immediately with exact keys: "title" (item/product/subscription name), "amount" (number), and optional "category" (spending category — omit to auto-infer). Never use "label" as a parameter name.\n- For peer IOUs or partial payments, execute addBudgetDebt / recordDebtPayment / manageBudgetDebt immediately with exact keys: "person", "amount" (number), optional "direction" ("they_owe_me" or "i_owe_them"), optional "note", optional "dueDate".`
      );
    }

    if (userPersonalization) {
      const pItems: string[] = [];
      if (userPersonalization.nickname) {
        pItems.push(`- User's Preferred Nickname/Name: ${userPersonalization.nickname}`);
      }
      if (userPersonalization.tone) {
        pItems.push(`- Desired Tone & Style: ${userPersonalization.tone}`);
      }
      if (userPersonalization.custom_instructions) {
        pItems.push(`- Custom Instructions:\n${userPersonalization.custom_instructions}`);
      }
      if (pItems.length > 0) {
        contextSections.push(`${PERSONALIZATION_CONTEXT_MARKER}\n${pItems.join("\n")}`);
      }
    }

    const memoryIndexContext = buildMemoryIndexContext(memoryIndexes);
    if (memoryIndexContext) {
      contextSections.push(memoryIndexContext);
    }

    const memoryAugmentedHistory: ChatMessage[] = [...history];
    if (contextSections.length > 0) {
      const combinedContext = `${contextSections.join("\n\n")}\n\nStrictly adhere to these personalization rules and user memories across all responses.`;

      const hasSystemContext =
        hasMemoryContext(memoryAugmentedHistory) ||
        memoryAugmentedHistory.some(
          (h) =>
            h.role === "user" &&
            h.parts.some((p: any) => p.text?.includes(PERSONALIZATION_CONTEXT_MARKER))
        );

      if (!hasSystemContext) {
        memoryAugmentedHistory.unshift({
          role: "model",
          parts: [
            {
              text: "Understood. I have loaded your personalization guidelines and long-term memory indexes into active context. <emotion>happy</emotion>",
            },
          ],
        });
        memoryAugmentedHistory.unshift({
          role: "user",
          parts: [{ text: combinedContext }],
        });
      }
    }

    if (wantsStream) {
      const stream = new ReadableStream({
        async start(controller) {
          const encoder = new TextEncoder();
          let controllerClosed = false;
          const send = (data: any) => {
            if (controllerClosed) return;
            try {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
            } catch {
              controllerClosed = true;
            }
          };

          try {
            for await (const event of runAgentChatStream(
              memoryAugmentedHistory,
              effectiveMessage,
              langfuseTrace,
              validImages
            )) {
              if (event.type === "done") {
                clearMemoryToolContext();
                clearBudgeterClientDate();
                const estimatedTokens =
                  Math.max(
                    10,
                    Math.ceil((effectiveMessage.length + (event.text?.length || 0)) / 4)
                  ) +
                  photoCount * 1000;
                await recordAndCheckUsage({
                  userId,
                  app: "rose",
                  metric: "ai_tokens",
                  amount: estimatedTokens,
                  role: auth.role,
                  clientOverride: dbClient,
                }).catch(() => {});

                const chatStore = await getRoseChatStore().catch(() => null);
                await chatStore
                  ?.appendTurnToConversation({
                    userId,
                    conversationId,
                    title: typeof body.title === "string" ? body.title : undefined,
                    userMessage: persistedUserMessage,
                    assistantMessage: event.text || "",
                    emotion: event.emotion,
                    traces: event.traces,
                    history: event.history,
                    estimatedTokens,
                    userEmail,
                    userName,
                    isGuest: auth.isAnonymous,
                    role: auth.role,
                    originApp,
                  })
                  .catch(() => {});

                await langfuseTrace.complete(event.text, {
                  emotion: event.emotion,
                  traces: event.traces,
                });
                send({
                  ...event,
                  usage,
                });
              } else {
                send(event);
              }
            }
          } catch (streamErr: any) {
            clearMemoryToolContext();
            clearBudgeterClientDate();
            const errorMsg =
              streamErr?.message || String(streamErr) || "Stream processing failed";
            console.error("[RoseServer] Stream processing error:", errorMsg);
            await langfuseTrace.complete(null, { error: errorMsg });
            send({
              type: "error",
              message: errorMsg,
              text: formatErrorCallout("System Error", errorMsg),
              emotion: "sad",
            });
          } finally {
            clearMemoryToolContext();
            clearBudgeterClientDate();
            if (!controllerClosed) {
              controllerClosed = true;
              try {
                controller.close();
              } catch {
                // ignore already-closed controller
              }
            }
          }
        },
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        },
      });
    }

    let result: any;
    try {
      result = await runAgentChat(
        memoryAugmentedHistory,
        effectiveMessage,
        undefined,
        langfuseTrace,
        validImages
      );
      const estimatedTokens =
        Math.max(
          10,
          Math.ceil((effectiveMessage.length + (result.text?.length || 0)) / 4)
        ) +
        photoCount * 1000;
      await recordAndCheckUsage({
        userId,
        app: "rose",
        metric: "ai_tokens",
        amount: estimatedTokens,
        role: auth.role,
        clientOverride: dbClient,
      }).catch(() => {});

      const chatStore = await getRoseChatStore().catch(() => null);
      await chatStore
        ?.appendTurnToConversation({
          userId,
          conversationId,
          title: typeof body.title === "string" ? body.title : undefined,
          userMessage: persistedUserMessage,
          assistantMessage: result.text || "",
          emotion: result.emotion,
          traces: result.traces,
          history: result.history,
          estimatedTokens,
          userEmail,
          userName,
          isGuest: auth.isAnonymous,
          role: auth.role,
          originApp,
        })
        .catch(() => {});

      await langfuseTrace.complete(result.text, {
        emotion: result.emotion,
        traces: result.traces,
      });
    } catch (chatErr: any) {
      await langfuseTrace.complete(null, { error: chatErr?.message || String(chatErr) });
      throw chatErr;
    } finally {
      clearMemoryToolContext();
      clearBudgeterClientDate();
    }

    return NextResponse.json({
      text: result.text,
      history: result.history,
      traces: result.traces,
      emotion: result.emotion,
      optionsPayload: result.optionsPayload || null,
      usage,
    });
  } catch (err: unknown) {
    console.error("[RoseServer] Chat error:", err);
    return NextResponse.json(
      {
        error: {
          code: "internal_error",
          message: err instanceof Error ? err.message : "Internal server error occurred.",
        },
        text: "> [!danger] Error Encountered\n> An unexpected server error occurred. Please try again.",
        emotion: "sad",
      },
      { status: 500 }
    );
  }
}
