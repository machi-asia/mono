import { describe, it, expect, beforeEach, vi } from "vitest";
import { extractEmotion, ROSE_EMOTIONS } from "./roseEmotions";
import { getToolByName, TOOLS } from "./tools";
import { askQuestionTool } from "./tools/askQuestion";
import { webSearchTool } from "./tools/webSearch";
import { getAgentCommandCategories } from "./commandRegistry";
import { memoryDbResetForTests, setMemoryToolContext } from "./tools/memory-store";

describe("Rose Agent Core", () => {
  beforeEach(() => {
    memoryDbResetForTests();
    setMemoryToolContext("test-user-memory-store");
  });

  describe("Emotion Extraction", () => {
    it("extracts valid emotion and strips emotion tags", () => {
      const input = "Here is the answer you requested!\n\n<emotion>bright</emotion>";
      const result = extractEmotion(input);
      expect(result.emotion).toBe("bright");
      expect(result.cleanText).toBe("Here is the answer you requested!");
    });

    it("defaults to happy when no emotion is provided", () => {
      const input = "A simple response without tags.";
      const result = extractEmotion(input);
      expect(result.emotion).toBe("happy");
      expect(result.cleanText).toBe("A simple response without tags.");
    });

    it("handles all standard emotions", () => {
      const emotions = ["happy", "bright", "coding", "confused", "researching", "sad", "sleeping", "surprised", "thinking"];
      emotions.forEach((emo) => {
        expect(ROSE_EMOTIONS[emo]).toBeDefined();
        const res = extractEmotion(`Hello <emotion>${emo}</emotion>`);
        expect(res.emotion).toBe(emo);
      });
    });
  });

  describe("Tools", () => {
    it("registers webSearch, askQuestion, memory tools, and all 8 budgeter tools", () => {
      expect(TOOLS.length).toBe(15);
      expect(getToolByName("webSearch")).toBeDefined();
      expect(getToolByName("searchDocs")).toBeDefined();
      expect(getToolByName("askQuestion")).toBeDefined();
      expect(getToolByName("learn")).toBeDefined();
      expect(getToolByName("recall")).toBeDefined();
      expect(getToolByName("remember")).toBeDefined();
      expect(getToolByName("forget")).toBeDefined();
      expect(getToolByName("rememberTool")).toBeDefined();
      expect(getToolByName("addBudgetTransaction")).toBeDefined();
      expect(getToolByName("addBudgetSubscription")).toBeDefined();
      expect(getToolByName("updateBudgetWallet")).toBeDefined();
      expect(getToolByName("getBudgetSummary")).toBeDefined();
      expect(getToolByName("manageBudgetEntry")).toBeDefined();
      expect(getToolByName("addBudgetDebt")).toBeDefined();
      expect(getToolByName("recordDebtPayment")).toBeDefined();
      expect(getToolByName("manageBudgetDebt")).toBeDefined();
      expect(getToolByName("nonExistentTool")).toBeUndefined();
    });

    it("learn creates a new memory index with a full description", async () => {
      const { learnTool } = await import("./tools/learn");
      const res = await learnTool.execute({
        index: "portfolio",
        description: "Modern growth portfolio: 60% equity ETFs, 40% bonds, rebalanced quarterly.",
        importance: "high",
      });
      const parsed = JSON.parse(res);
      expect(parsed.success).toBe(true);
      expect(parsed.memory.category).toBe("portfolio");
      expect(parsed.memory.content).toContain("equity ETFs");
      expect(parsed.memory.importance).toBe("high");
    });

    it("learn rejects a duplicate memory index", async () => {
      const { learnTool } = await import("./tools/learn");
      await learnTool.execute({ index: "goals", description: "Run a marathon by 2027." });
      const res = await learnTool.execute({ index: "goals", description: "Duplicate attempt." });
      const parsed = JSON.parse(res);
      expect(parsed.error).toBeDefined();
      expect(parsed.error).toMatch(/already exists/i);
    });

    it("recall reads the full description of an existing index", async () => {
      const { learnTool } = await import("./tools/learn");
      const { recallTool } = await import("./tools/recall");
      await learnTool.execute({ index: "portfolio", description: "Stock portfolio breakdown." });
      const res = await recallTool.execute({ index: "portfolio" });
      const parsed = JSON.parse(res);
      expect(parsed.success).toBe(true);
      expect(parsed.index).toBe("portfolio");
      expect(parsed.description).toBe("Stock portfolio breakdown.");
    });

    it("recall reports a missing index for recall", async () => {
      const { recallTool } = await import("./tools/recall");
      const res = await recallTool.execute({ index: "portfolio" });
      const parsed = JSON.parse(res);
      expect(parsed.notFound).toBe(true);
    });

    it("remember edits an existing memory index", async () => {
      const { learnTool } = await import("./tools/learn");
      const { rememberTool } = await import("./tools/remember");
      const { recallTool } = await import("./tools/recall");
      await learnTool.execute({ index: "portfolio", description: "Original allocation." });
      const editRes = await rememberTool.execute({
        index: "portfolio",
        description: "Updated allocation: 70% equities, 30% cash.",
      });
      const editParsed = JSON.parse(editRes);
      expect(editParsed.success).toBe(true);
      expect(editParsed.memory.content).toContain("70% equities");

      const recallRes = await recallTool.execute({ index: "portfolio" });
      const recallParsed = JSON.parse(recallRes);
      expect(recallParsed.description).toBe("Updated allocation: 70% equities, 30% cash.");
    });

    it("remember renames an existing memory index", async () => {
      const { learnTool } = await import("./tools/learn");
      const { rememberTool } = await import("./tools/remember");
      await learnTool.execute({ index: "invest", description: "Holdings." });
      const res = await rememberTool.execute({
        index: "invest",
        newIndex: "portfolio",
        description: "Holdings, renamed.",
      });
      const parsed = JSON.parse(res);
      expect(parsed.success).toBe(true);
      expect(parsed.memory.category).toBe("portfolio");
    });

    it("remember reports missing index for edit", async () => {
      const { rememberTool } = await import("./tools/remember");
      const res = await rememberTool.execute({ index: "nope", description: "Nothing here yet." });
      const parsed = JSON.parse(res);
      expect(parsed.error).toBeDefined();
      expect(parsed.error).toMatch(/was not found/i);
    });

    it("forget deletes a memory index", async () => {
      const { learnTool } = await import("./tools/learn");
      const { forgetTool } = await import("./tools/forget");
      const { recallTool } = await import("./tools/recall");
      await learnTool.execute({ index: "portfolio", description: "Temporary." });
      const res = await forgetTool.execute({ index: "portfolio" });
      const parsed = JSON.parse(res);
      expect(parsed.success).toBe(true);
      expect(parsed.deleted).toBe(true);
      const after = JSON.parse(await recallTool.execute({ index: "portfolio" }));
      expect(after.notFound).toBe(true);
    });

    it("forget is idempotent for missing indexes", async () => {
      const { forgetTool } = await import("./tools/forget");
      const res = await forgetTool.execute({ index: "never-existed" });
      const parsed = JSON.parse(res);
      expect(parsed.success).toBe(true);
      expect(parsed.deleted).toBe(false);
    });

    it("learn and remember validate required parameters", async () => {
      const { learnTool } = await import("./tools/learn");
      const { rememberTool } = await import("./tools/remember");
      const { recallTool } = await import("./tools/recall");
      const { forgetTool } = await import("./tools/forget");
      for (const tool of [learnTool, rememberTool, recallTool, forgetTool]) {
        const res = JSON.parse(await tool.execute({}));
        expect(res.error).toBeDefined();
      }
    });

    it("askQuestion executes and produces interactive payload", async () => {
      const res = await askQuestionTool.execute({
        question: "Which topic would you like to explore?",
        options: ["TypeScript", "Next.js", "AI Agents"],
        allowMultiple: true,
      });
      const parsed = JSON.parse(res);
      expect(parsed.type).toBe("interactive_options");
      expect(parsed.question).toBe("Which topic would you like to explore?");
      expect(parsed.options).toEqual(["TypeScript", "Next.js", "AI Agents"]);
      expect(parsed.allowMultiple).toBe(true);
    });

    it("webSearch validates missing query", async () => {
      const res = await webSearchTool.execute({});
      const parsed = JSON.parse(res);
      expect(parsed.error).toBeDefined();
    });

    it("webSearch returns results with imageUrl support", async () => {
      const fakeFetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (input: any) => {
        const url = String(input);
        if (url.includes("action=query")) {
          return {
            ok: true,
            json: async () => ({
              query: {
                search: [{ title: "Mapua University", snippet: "Private research university" }],
              },
            }),
          } as any;
        }
        if (url.includes("api/rest_v1/page/summary")) {
          return {
            ok: true,
            json: async () => ({
              thumbnail: { source: "https://example.com/logo.png" },
            }),
          } as any;
        }
        return { ok: false } as any;
      });

      try {
        const res = await webSearchTool.execute({ query: "Mapua University", numResults: 1 });
        const parsed = JSON.parse(res);
        expect(parsed.query).toBe("Mapua University");
        expect(parsed.results[0].title).toBe("Mapua University");
        expect(parsed.results[0].imageUrl).toBe("https://example.com/logo.png");
      } finally {
        fakeFetch.mockRestore();
      }
    });
  });

  describe("Command Registry", () => {
    it("returns default slash command categories", () => {
      const categories = getAgentCommandCategories();
      expect(categories.some((c) => c.command === "/web")).toBe(true);
      expect(categories.some((c) => c.command === "/picker")).toBe(true);
      expect(categories.some((c) => c.command === "/tools")).toBe(true);
    });
  });

  describe("Langfuse Observability", () => {
    it("creates disabled trace when keys are not configured", async () => {
      const { createLangfuseTrace } = await import("./langfuse");
      const trace = createLangfuseTrace({ userId: "u123", input: "test message" }, { publicKey: "", secretKey: "" });
      expect(trace.isEnabled()).toBe(false);
      const genId = trace.startGeneration("gemini", "gemini-2.0-flash", "test");
      expect(genId).toBeDefined();
      trace.endGeneration(genId, "test output");
      const spanId = trace.startSpan("tool-webSearch", { query: "test" });
      trace.endSpan(spanId, "{}");
      expect(() => trace.complete("final response")).not.toThrow();
    });

    it("creates active trace when keys are configured", async () => {
      const { createLangfuseTrace } = await import("./langfuse");
      const trace = createLangfuseTrace(
        { userId: "u123", sessionId: "sess-1", input: "hello" },
        { publicKey: "pk-test", secretKey: "sk-test", baseUrl: "https://test.langfuse.com" }
      );
      expect(trace.isEnabled()).toBe(true);
      expect(trace.traceId).toMatch(/^[0-9a-f]{32}$/);
    });
  });

  describe("Tool Call Extraction from Output Text", () => {
    it("catches and extracts askQuestion JSON tool call and strips from text", async () => {
      const { extractToolCallsFromText } = await import("./agentRunner");
      const rawText = `Here is a summary of the options.

\`\`\`json
{
  "action": "askQuestion",
  "action_input": {
    "question": "Which framework do you prefer?",
    "options": ["Next.js", "Remix", "Astro"],
    "allowMultiple": false
  }
}
\`\`\``;
      const result = extractToolCallsFromText(rawText);
      expect(result.cleanText).toBe("Here is a summary of the options.");
      expect(result.toolCalls.length).toBe(1);
      expect(result.toolCalls[0].name).toBe("askQuestion");
      expect(result.optionsPayload).toBeDefined();
      expect(result.optionsPayload?.question).toBe("Which framework do you prefer?");
      expect(result.optionsPayload?.options).toEqual(["Next.js", "Remix", "Astro"]);
      expect(result.optionsPayload?.allowMultiple).toBe(false);
    });

    it("catches and extracts webSearch JSON tool call and strips from text", async () => {
      const { extractToolCallsFromText } = await import("./agentRunner");
      const rawText = `I will look that up for you.\n\n\`\`\`json\n{\n  "action": "webSearch",\n  "action_input": {\n    "query": "Next.js 15 features"\n  }\n}\n\`\`\``;
      const result = extractToolCallsFromText(rawText);
      expect(result.cleanText).toBe("I will look that up for you.");
      expect(result.toolCalls.length).toBe(1);
      expect(result.toolCalls[0].name).toBe("webSearch");
      expect(result.toolCalls[0].args).toEqual({ query: "Next.js 15 features" });
    });

    it("catches and extracts learn JSON tool call and strips from text", async () => {
      const { extractToolCallsFromText } = await import("./agentRunner");
      const rawText = `I will keep that in mind for future conversations.\n\n\`\`\`json\n{\n  "action": "learn",\n  "action_input": {\n    "index": "preference",\n    "description": "User prefers dark mode and gold accents",\n    "importance": "high"\n  }\n}\n\`\`\``;
      const result = extractToolCallsFromText(rawText);
      expect(result.cleanText).toBe("I will keep that in mind for future conversations.");
      expect(result.toolCalls.length).toBe(1);
      expect(result.toolCalls[0].name).toBe("learn");
      expect(result.toolCalls[0].args).toEqual({
        index: "preference",
        description: "User prefers dark mode and gold accents",
        importance: "high",
      });
    });

    it("handles inline json with name and parameters", async () => {
      const { extractToolCallsFromText } = await import("./agentRunner");
      const rawText = `Let's decide on next steps: {"name": "askQuestion", "parameters": {"question": "Continue?", "options": ["Yes", "No"]}}`;
      const result = extractToolCallsFromText(rawText);
      expect(result.cleanText).toBe("Let's decide on next steps:");
      expect(result.toolCalls.length).toBe(1);
      expect(result.toolCalls[0].name).toBe("askQuestion");
      expect(result.optionsPayload?.question).toBe("Continue?");
      expect(result.optionsPayload?.options).toEqual(["Yes", "No"]);
    });

    it("returns plain text unchanged when no tool call JSON is present", async () => {
      const { extractToolCallsFromText } = await import("./agentRunner");
      const rawText = "Just normal conversational response.";
      const result = extractToolCallsFromText(rawText);
      expect(result.cleanText).toBe("Just normal conversational response.");
      expect(result.toolCalls).toEqual([]);
      expect(result.optionsPayload).toBeUndefined();
    });

    it("synthesizes a final done response after addBudgetTransaction even with placeholder GROQ_API_KEY", async () => {
      const prevGroq = process.env.GROQ_API_KEY;
      const prevGateway = process.env.AI_GATEWAY_API_KEY;
      const prevOllama = process.env.OLLAMA_ENABLED;
      process.env.GROQ_API_KEY = "your-groq-api-key";
      process.env.AI_GATEWAY_API_KEY = "test-gateway-key";
      process.env.OLLAMA_ENABLED = "false";

      const { budgeterStoreResetForTests } = await import("./tools/budgeter-store");
      budgeterStoreResetForTests();

      const encoder = new TextEncoder();
      let callCount = 0;
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
        callCount += 1;
        if (callCount === 1) {
          const stream = new ReadableStream({
            start(controller) {
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({
                    choices: [
                      {
                        delta: {
                          tool_calls: [
                            {
                              index: 0,
                              function: {
                                name: "addBudgetTransaction",
                                arguments: JSON.stringify({ title: "Burrito", amount: 200 }),
                              },
                            },
                          ],
                        },
                        finish_reason: "tool_calls",
                      },
                    ],
                  })}\n\n`
                )
              );
              controller.close();
            },
          });
          return new Response(stream, { status: 200 });
        }
        const synthStream = new ReadableStream({
          start(controller) {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  choices: [
                    {
                      delta: { content: "Logged Burrito (₱200) under Food & Dining! <emotion>happy</emotion>" },
                      finish_reason: "stop",
                    },
                  ],
                })}\n\n`
              )
            );
            controller.close();
          },
        });
        return new Response(synthStream, { status: 200 });
      });

      try {
        const { runAgentChatStream } = await import("./agentRunner");
        const events = [];
        for await (const ev of runAgentChatStream([], "I ate a 200 peso burrito today")) {
          events.push(ev);
        }
        const doneEv = events.find((e) => e.type === "done") as { type: "done"; text: string } | undefined;
        expect(doneEv).toBeDefined();
        expect(doneEv?.text).toContain("Burrito");
        expect(callCount).toBe(2);
      } finally {
        fetchSpy.mockRestore();
        process.env.GROQ_API_KEY = prevGroq;
        process.env.AI_GATEWAY_API_KEY = prevGateway;
        process.env.OLLAMA_ENABLED = prevOllama;
      }
    });

    it("extracts multiple tool calls from one fence or JSON array, handles trailing commas, and preserves non-tool JSON", async () => {
      const { extractToolCallsFromText } = await import("./agentRunner");

      const multiFence = `Adding both subscriptions:

\`\`\`json
{"action": "addBudgetSubscription", "action_input": {"title": "Proton Pass", "amount": 200,}}
{"action": "addBudgetSubscription", "action_input": {"title": "iCloud+", "amount": 49}}
\`\`\``;
      const multiRes = extractToolCallsFromText(multiFence);
      expect(multiRes.toolCalls).toHaveLength(2);
      expect(multiRes.toolCalls[0].name).toBe("addBudgetSubscription");
      expect(multiRes.toolCalls[0].args.title).toBe("Proton Pass");
      expect(multiRes.toolCalls[1].args.title).toBe("iCloud+");
      expect(multiRes.cleanText).toBe("Adding both subscriptions:");

      const arrayFence = `\`\`\`json
[
  {"action": "addBudgetSubscription", "action_input": {"title": "Netflix", "amount": 549}},
  {"action": "addBudgetSubscription", "action_input": {"title": "Spotify", "amount": 149}}
]
\`\`\``;
      const arrayRes = extractToolCallsFromText(arrayFence);
      expect(arrayRes.toolCalls).toHaveLength(2);
      expect(arrayRes.toolCalls[0].args.title).toBe("Netflix");
      expect(arrayRes.toolCalls[1].args.title).toBe("Spotify");

      const nonTool = `Here is the summary:\n\n\`\`\`json\n{"name": "Proton Pass", "price": 200}\n\`\`\``;
      const nonToolRes = extractToolCallsFromText(nonTool);
      expect(nonToolRes.toolCalls).toEqual([]);
      expect(nonToolRes.cleanText).toContain('"Proton Pass"');
    });

    it("does not truncate final done text when a non-tool ```json block is streamed", async () => {
      const prevGroq = process.env.GROQ_API_KEY;
      const prevGateway = process.env.AI_GATEWAY_API_KEY;
      const prevOllama = process.env.OLLAMA_ENABLED;
      process.env.GROQ_API_KEY = "your-groq-api-key";
      process.env.AI_GATEWAY_API_KEY = "test-gateway-key";
      process.env.OLLAMA_ENABLED = "false";

      const encoder = new TextEncoder();
      const chunks = [
        "### Proton Pass (Monthly)\n\n```",
        'json\n{"name": "Proton Pass", "price": 200}\n```',
        "\n\nAll set! <emotion>happy</emotion>",
      ];
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementationOnce(async () => {
        const stream = new ReadableStream({
          start(controller) {
            for (const c of chunks) {
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\n\n`
                )
              );
            }
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n\n`
              )
            );
            controller.close();
          },
        });
        return new Response(stream, { status: 200 });
      });

      try {
        const { runAgentChatStream } = await import("./agentRunner");
        const events = [];
        for await (const ev of runAgentChatStream([], "Show my Proton Pass entry")) {
          events.push(ev);
        }
        const doneEv = events.find((e) => e.type === "done") as { type: "done"; text: string } | undefined;
        expect(doneEv).toBeDefined();
        expect(doneEv?.text).toContain('"Proton Pass"');
        expect(doneEv?.text).toContain("All set!");
      } finally {
        fetchSpy.mockRestore();
        process.env.GROQ_API_KEY = prevGroq;
        process.env.AI_GATEWAY_API_KEY = prevGateway;
        process.env.OLLAMA_ENABLED = prevOllama;
      }
    });

    it("emits reset when pre-tool prose precedes an extracted tool call and returns synthesized reply", async () => {
      const prevGroq = process.env.GROQ_API_KEY;
      const prevGateway = process.env.AI_GATEWAY_API_KEY;
      const prevOllama = process.env.OLLAMA_ENABLED;
      process.env.GROQ_API_KEY = "your-groq-api-key";
      process.env.AI_GATEWAY_API_KEY = "test-gateway-key";
      process.env.OLLAMA_ENABLED = "false";

      const { budgeterStoreResetForTests } = await import("./tools/budgeter-store");
      budgeterStoreResetForTests();

      const encoder = new TextEncoder();
      let callCount = 0;
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
        callCount += 1;
        if (callCount === 1) {
          const stream = new ReadableStream({
            start(controller) {
              const parts = [
                "Converting to recurring!\n\n```",
                'json\n{"action": "addBudgetSubscription", "action_input": {"title": "Proton Pass", "amount": 200}}\n```',
              ];
              for (const p of parts) {
                controller.enqueue(
                  encoder.encode(
                    `data: ${JSON.stringify({ choices: [{ delta: { content: p } }] })}\n\n`
                  )
                );
              }
              controller.close();
            },
          });
          return new Response(stream, { status: 200 });
        }
        const synthStream = new ReadableStream({
          start(controller) {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  choices: [
                    {
                      delta: { content: "Added Proton Pass monthly subscription (₱200)! <emotion>happy</emotion>" },
                      finish_reason: "stop",
                    },
                  ],
                })}\n\n`
              )
            );
            controller.close();
          },
        });
        return new Response(synthStream, { status: 200 });
      });

      try {
        const { runAgentChatStream } = await import("./agentRunner");
        const events = [];
        for await (const ev of runAgentChatStream([], "Add Proton Pass 200 monthly")) {
          events.push(ev);
        }
        expect(events.some((e) => e.type === "reset")).toBe(true);
        const doneEv = events.find((e) => e.type === "done") as { type: "done"; text: string } | undefined;
        expect(doneEv?.text).toContain("Added Proton Pass");
        expect(callCount).toBe(2);
      } finally {
        fetchSpy.mockRestore();
        process.env.GROQ_API_KEY = prevGroq;
        process.env.AI_GATEWAY_API_KEY = prevGateway;
        process.env.OLLAMA_ENABLED = prevOllama;
      }
    });
  });
});
