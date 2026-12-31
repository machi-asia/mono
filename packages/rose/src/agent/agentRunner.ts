import {
  callAiGateway as callGemini,
  callAiGatewayStream as callGeminiStream,
  callAiGateway,
  callAiGatewayStream,
  getAiGatewayApiKey,
  getAiGatewayModel,
  type ChatImageAttachment,
  type GatewayContent as GeminiContent,
  type GatewayPart as GeminiPart,
  type GatewayToolDeclaration as GeminiToolDeclaration,
} from "./gatewayClient";
import { callGroq, callGroqStream, callGroqWithUsage, buildGroqToolPrompt } from "./groqClient";
import {
  callOllamaChat,
  callOllamaStream,
  callOllamaMessagesChat,
  callOllamaMessagesStream,
  getOllamaModelLabel,
  shouldUseOllamaProvider,
} from "./ollamaClient";
import { TOOLS, getToolByName } from "./tools";
import { ROSE_EMOTIONS, extractEmotion } from "./roseEmotions";
import { RoseLangfuseTrace } from "./langfuse";

export { ROSE_EMOTIONS, extractEmotion };

export interface ParsedErrorInfo {
  code?: string | number;
  status?: string;
  message: string;
  rawDetails?: string;
}

export function parseErrorDetails(errorInput: unknown): ParsedErrorInfo {
  if (!errorInput) {
    return { message: "An unknown error occurred." };
  }

  const rawStr =
    typeof errorInput === "string"
      ? errorInput
      : (errorInput as any)?.message || JSON.stringify(errorInput);

  // Check if string contains JSON substring
  const jsonMatch = rawStr.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      if (parsed.error) {
        const errObj = parsed.error;
        return {
          code: errObj.code || (rawStr.match(/\((\d{3})\)/) ? RegExp.$1 : undefined),
          status: errObj.status,
          message: errObj.message || "An unexpected error was returned by the AI provider.",
          rawDetails: JSON.stringify(parsed, null, 2),
        };
      }
      if (parsed.message) {
        return {
          code: parsed.code || parsed.status,
          status: parsed.status,
          message: parsed.message,
          rawDetails: JSON.stringify(parsed, null, 2),
        };
      }
    } catch {
      // ignore
    }
  }

  // Check for HTTP / Status code in plain string
  const statusMatch = rawStr.match(/(?:Error|HTTP)\s*(?:\((\d+)\)|:\s*(\d{3}))/i);
  const code = statusMatch ? statusMatch[1] || statusMatch[2] : undefined;
  const statusStrMatch = rawStr.match(/\[([A-Z_]{4,})\]/);
  const status = statusStrMatch ? statusStrMatch[1] : undefined;

  let cleanMsg = rawStr;
  if (statusStrMatch) {
    cleanMsg = cleanMsg.replace(/\[[A-Z_]{4,}\]\s*/, "");
  }
  if (statusMatch) {
    cleanMsg = cleanMsg.replace(/^.*?(?:Error|HTTP).*?:\s*/i, "");
  }

  return {
    code,
    status,
    message: cleanMsg.trim() || rawStr.trim(),
    rawDetails: rawStr.length > 80 ? rawStr.trim() : undefined,
  };
}

export function formatErrorCallout(
  title: string,
  details: unknown,
  footer = "Error has been sent to admin for logging, we apologies for the issue"
): string {
  const parsed = parseErrorDetails(details);
  const lines: string[] = [];

  // 1. Separate Code & Status Badges
  if (parsed.code || parsed.status) {
    const badges = [
      parsed.code ? `**Code:** \`${parsed.code}\`` : null,
      parsed.status ? `**Status:** \`${parsed.status}\`` : null,
    ]
      .filter(Boolean)
      .join("  •  ");
    lines.push(`> ${badges}`);
    lines.push(`>`);
  }

  // 2. Separate Message paragraph (ensuring multi-line text is fully quoted)
  const messageLines = parsed.message.replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < messageLines.length; i++) {
    const mLine = messageLines[i];
    if (i === 0) {
      lines.push(`> **Message:** ${mLine}`);
    } else {
      lines.push(mLine.trim() ? `> ${mLine}` : `>`);
    }
  }

  // 3. Separate Accordion for Raw Details
  if (parsed.rawDetails && parsed.rawDetails !== parsed.message) {
    lines.push(`>`);
    lines.push(`> > [!bug]- View Diagnostic Details`);
    const isJson = parsed.rawDetails.startsWith("{") || parsed.rawDetails.startsWith("[");
    const lang = isJson ? "json" : "text";
    lines.push(`> > \`\`\`${lang}`);
    for (const rawLine of parsed.rawDetails.replace(/\r\n/g, "\n").split("\n")) {
      lines.push(`> > ${rawLine}`);
    }
    lines.push(`> > \`\`\``);
  }

  // 4. Footer Note
  if (footer) {
    lines.push(`>`);
    for (const fLine of footer.replace(/\r\n/g, "\n").split("\n")) {
      lines.push(fLine.trim() ? `> ${fLine}` : `>`);
    }
  }

  return `> [!danger] ${title}\n${lines.join("\n")} <emotion>sad</emotion>`;
}

const TOOL_LABEL_MAP: Record<string, string> = {
  webSearch: "searching the web",
  searchDocs: "searching /docs",
  askQuestion: "prompting choices",
  learn: "learning a new memory",
  recall: "recalling from memory",
  remember: "updating memory",
  forget: "forgetting memory",
  rememberTool: "updating memory",
  addBudgetTransaction: "logging budget transaction",
  addBudgetSubscription: "saving budget subscription",
  updateBudgetWallet: "updating budget wallet",
  getBudgetSummary: "checking budget & forecast",
  manageBudgetEntry: "updating budget entry",
  addBudgetDebt: "logging peer debt / IOU",
  recordDebtPayment: "recording partial debt payment",
  manageBudgetDebt: "managing debt balances",
};

function hasValidGroqApiKey(): boolean {
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) return false;
  return !/^(?:your[-_]|placeholder|changeme|<)/i.test(key);
}

function describeToolAction(fnName: string, fnArgs: Record<string, unknown>): {
  description: string;
  emotion: string;
} {
  if (fnName === "webSearch") {
    const q = fnArgs?.query as string | undefined;
    return {
      description: q ? `Browsing the library for "${q}"` : "Browsing the archives in the library",
      emotion: "researching",
    };
  }
  if (fnName === "askQuestion") {
    return { description: "Pondering clarifying questions for you", emotion: "thinking" };
  }
  if (fnName === "recall") {
    const i = (fnArgs?.index || fnArgs?.key || fnArgs?.query) as string | undefined;
    return {
      description: i ? `Flipping through diary entries on "${i}"` : "Flipping through diary",
      emotion: "thinking",
    };
  }
  if (fnName === "learn") {
    const i = (fnArgs?.index || fnArgs?.key || fnArgs?.topic) as string | undefined;
    return {
      description: i ? `Writing a new entry on "${i}" in diary` : "Writing a new keepsake in diary",
      emotion: "bright",
    };
  }
  if (fnName === "remember" || fnName === "rememberTool") {
    const c = (fnArgs?.description || fnArgs?.content || fnArgs?.index) as string | undefined;
    return {
      description: c ? `Updating diary entry on "${c.slice(0, 35)}${c.length > 35 ? "..." : ""}"` : "Updating diary",
      emotion: "bright",
    };
  }
  if (fnName === "forget") {
    const i = (fnArgs?.index || fnArgs?.key) as string | undefined;
    return {
      description: i ? `Gently setting aside diary notes on "${i}"` : "Setting aside old diary notes",
      emotion: "thinking",
    };
  }
  if (fnName === "addBudgetTransaction") {
    const t = (fnArgs?.title || fnArgs?.name || fnArgs?.item || fnArgs?.label) as string | undefined;
    return { description: t ? `Logging "${t}" to Budgeter` : "Logging transaction to Budgeter", emotion: "bright" };
  }
  if (fnName === "addBudgetSubscription") {
    const t = (fnArgs?.title || fnArgs?.name || fnArgs?.item || fnArgs?.label) as string | undefined;
    return { description: t ? `Adding "${t}" subscription` : "Saving subscription to Budgeter", emotion: "bright" };
  }
  if (fnName === "updateBudgetWallet") {
    return { description: "Updating your Budgeter wallet", emotion: "bright" };
  }
  if (fnName === "getBudgetSummary") {
    return { description: "Checking your budget & forecast", emotion: "researching" };
  }
  if (fnName === "manageBudgetEntry") {
    return { description: "Updating Budgeter entry", emotion: "thinking" };
  }
  if (fnName === "addBudgetDebt") {
    const p = (fnArgs?.person || fnArgs?.name || fnArgs?.contact) as string | undefined;
    return { description: p ? `Logging debt for "${p}"` : "Logging peer debt / IOU", emotion: "bright" };
  }
  if (fnName === "recordDebtPayment") {
    const p = (fnArgs?.person || fnArgs?.name || fnArgs?.contact) as string | undefined;
    return { description: p ? `Recording payment from/to "${p}"` : "Recording debt payment", emotion: "bright" };
  }
  if (fnName === "manageBudgetDebt") {
    return { description: "Checking or updating debts", emotion: "thinking" };
  }
  return { description: `Consulting notes: ${fnName}`, emotion: "thinking" };
}

function buildDeterministicToolSummary(
  executedToolResults: Array<{ name: string; args: Record<string, unknown>; outputJson: string }>
): string {
  const lines: string[] = [];
  for (const tool of executedToolResults) {
    let parsed: any = null;
    try {
      parsed = JSON.parse(tool.outputJson);
    } catch {
      parsed = null;
    }
    if (parsed?.error) {
      lines.push(`> [!warning] ${tool.name} failed\n> ${parsed.error}`);
      continue;
    }
    if (tool.name === "addBudgetTransaction" && parsed?.transaction) {
      const tx = parsed.transaction;
      const bal = parsed.wallet?.current_balance;
      const cur = parsed.wallet?.currency || "PHP";
      lines.push(
        `> [!success] Logged **${tx.title}**\n> - Amount: **${tx.amount}** (${cur})\n> - Category: **${parsed.category || parsed.labelName || "Uncategorized"}**\n> - Date: \`${tx.date}\`${bal != null ? `\n> - Updated wallet: **${bal}** (${cur})` : ""}`
      );
      continue;
    }
    if (tool.name === "addBudgetSubscription" && parsed?.recurringItem) {
      const sub = parsed.recurringItem;
      lines.push(
        `> [!success] Added subscription **${sub.title}**\n> - Amount: **${sub.amount}** (${sub.cadence})\n> - Category: **${parsed.category || parsed.labelName || "Uncategorized"}**\n> - Starts: \`${sub.start_date}\``
      );
      continue;
    }
    if (tool.name === "updateBudgetWallet" && parsed?.wallet) {
      lines.push(
        `> [!success] Wallet Updated\n> Current balance: **${parsed.wallet.current_balance}** (${parsed.wallet.currency})`
      );
      continue;
    }
    if (tool.name === "getBudgetSummary" && parsed?.wallet) {
      const fc = parsed.forecast
        ? `\n> - Forecast on \`${parsed.forecast.targetDate}\`: **${parsed.forecast.expectedRecurringOnly}** (${parsed.wallet.currency})`
        : "";
      lines.push(
        `> [!info] Budget Summary\n> - Current wallet: **${parsed.wallet.current_balance}** (${parsed.wallet.currency})\n> - Active subscriptions: **${parsed.activeSubscriptionsCount}**${fc}`
      );
      continue;
    }
    if (tool.name === "addBudgetDebt" && parsed?.debt) {
      const d = parsed.debt;
      const dirText = d.direction === "i_owe_them" ? `You owe ${d.person}` : `${d.person} owes you`;
      lines.push(
        `> [!success] Logged Debt — **${dirText}**\n> - Amount: **${d.amount}**\n> - Note: ${d.note || "IOU"}\n> - Date: \`${d.date}\``
      );
      continue;
    }
    if (tool.name === "recordDebtPayment" && Array.isArray(parsed?.debts)) {
      const rows = parsed.debts
        .map((d: any) => `> - **${d.person}** (${d.note || "IOU"}): Paid **${d.paid}**, remaining **${d.remaining}**${d.settled ? " (Settled)" : ""}`)
        .join("\n");
      lines.push(`> [!success] Payment Recorded\n${rows}`);
      continue;
    }
    lines.push(`> [!success] Completed \`${tool.name}\`\n> ${tool.outputJson.slice(0, 300)}`);
  }
  return `${lines.join("\n\n")}\n\n<emotion>happy</emotion>`;
}

export interface ExtractedToolCall {
  name: string;
  args: Record<string, unknown>;
}

function isKnownToolName(name: string): boolean {
  return Boolean(getToolByName(name)) || name === "rememberTool";
}

function parseRelaxedJson(raw: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    try {
      const cleaned = raw
        .replace(/^\s*\/\/.*$/gm, "")
        .replace(/,\s*([}\]])/g, "$1")
        .trim();
      if (!cleaned) return { ok: false };
      return { ok: true, value: JSON.parse(cleaned) };
    } catch {
      return { ok: false };
    }
  }
}

function extractBalancedObjects(input: string): string[] {
  const objects: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escape = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (ch === "\\" && inString) {
      escape = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === "{") {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === "}" && depth > 0) {
      depth--;
      if (depth === 0 && start !== -1) {
        objects.push(input.slice(start, i + 1));
        start = -1;
      }
    }
  }
  return objects;
}

export function extractToolCallsFromText(rawText: string): {
  cleanText: string;
  toolCalls: ExtractedToolCall[];
  optionsPayload?: RunAgentResult["optionsPayload"];
} {
  if (!rawText) return { cleanText: "", toolCalls: [] };

  let text = rawText;
  const toolCalls: ExtractedToolCall[] = [];
  let optionsPayload: RunAgentResult["optionsPayload"] = undefined;

  const handleToolCandidate = (parsed: any): boolean => {
    if (Array.isArray(parsed)) {
      let accepted = false;
      for (const item of parsed) {
        if (handleToolCandidate(item)) accepted = true;
      }
      return accepted;
    }
    if (!parsed || typeof parsed !== "object") return false;

    const candidate =
      parsed.tool_call && typeof parsed.tool_call === "object"
        ? parsed.tool_call
        : parsed.function_call && typeof parsed.function_call === "object"
          ? parsed.function_call
          : parsed;

    const name =
      candidate.action ||
      candidate.tool_name ||
      candidate.function_name ||
      candidate.name ||
      candidate.tool ||
      candidate.function;
    if (typeof name !== "string" || !isKnownToolName(name)) return false;

    let args: Record<string, unknown> = {};
    if (candidate.action_input && typeof candidate.action_input === "object") {
      args = candidate.action_input;
    } else if (candidate.parameters && typeof candidate.parameters === "object") {
      args = candidate.parameters;
    } else if (candidate.args && typeof candidate.args === "object") {
      args = candidate.args;
    } else if (candidate.arguments && typeof candidate.arguments === "object") {
      args = candidate.arguments;
    } else {
      const {
        action,
        tool_name,
        function_name,
        name: _n,
        tool,
        function: _f,
        ...rest
      } = candidate;
      args = rest;
    }

    toolCalls.push({ name, args });

    if (name === "askQuestion") {
      const q = (args as any).question;
      const opts = (args as any).options || (args as any).choices;
      if (Array.isArray(opts)) {
        optionsPayload = {
          question: q ? String(q).trim() : "What's on your mind?",
          options: opts
            .map((opt: unknown) => {
              if (typeof opt === "string") return opt.trim();
              if (opt && typeof opt === "object") {
                const obj = opt as Record<string, unknown>;
                const val = obj.title ?? obj.label ?? obj.text ?? obj.name ?? obj.value;
                if (val != null) return String(val).trim();
                return JSON.stringify(opt);
              }
              return String(opt ?? "").trim();
            })
            .filter(Boolean),
          allowMultiple: Boolean((args as any).allowMultiple),
        };
      }
    }
    return true;
  };

  // 1. Match markdown code fences ```json ... ``` or ``` ... ``` containing tool action signatures
  const fenceRegex = /```(?:json)?\s*([\s\S]*?"(?:action|tool_name|function_name|name|tool|function)"\s*:\s*"[^"]+"[\s\S]*?)```/gi;
  text = text.replace(fenceRegex, (_match, innerJson) => {
    const trimmed = innerJson.trim();
    const direct = parseRelaxedJson(trimmed);
    if (direct.ok && handleToolCandidate(direct.value)) {
      return "";
    }

    const objects = extractBalancedObjects(trimmed);
    if (objects.length > 0) {
      let accepted = 0;
      for (const objStr of objects) {
        const parsedObj = parseRelaxedJson(objStr);
        if (parsedObj.ok && handleToolCandidate(parsedObj.value)) {
          accepted++;
        }
      }
      if (accepted > 0) {
        return "";
      }
    }

    // Fallback regex parsing for malformed askQuestion, webSearch, or remember
    const nameMatch = trimmed.match(/"(?:action|tool_name|function_name|name|tool|function)"\s*:\s*"([^"]+)"/);
    if (nameMatch) {
      const toolName = nameMatch[1];
      if (toolName === "askQuestion") {
        const qMatch = trimmed.match(/"question"\s*:\s*"([^"]+)"/);
        const optsMatch = trimmed.match(/"(?:options|choices)"\s*:\s*\[([\s\S]*?)\]/);
        if (qMatch && optsMatch) {
          const question = qMatch[1];
          const options = Array.from(optsMatch[1].matchAll(/"([^"]+)"/g)).map((m: any) => m[1]);
          if (options.length > 0) {
            const allowMultiple = /"allowMultiple"\s*:\s*true/i.test(trimmed);
            optionsPayload = { question, options, allowMultiple };
            toolCalls.push({ name: "askQuestion", args: { question, options, allowMultiple } });
            return "";
          }
        }
      } else if (toolName === "webSearch") {
        const qMatch = trimmed.match(/"query"\s*:\s*"([^"]+)"/);
        if (qMatch) {
          toolCalls.push({ name: "webSearch", args: { query: qMatch[1] } });
          return "";
        }
      } else if (toolName === "remember" || toolName === "rememberTool") {
        const cMatch = trimmed.match(/"content"\s*:\s*"([^"]+)"/);
        if (cMatch) {
          const catMatch = trimmed.match(/"category"\s*:\s*"([^"]+)"/);
          const impMatch = trimmed.match(/"importance"\s*:\s*"([^"]+)"/);
          toolCalls.push({
            name: "remember",
            args: {
              content: cMatch[1],
              category: catMatch ? catMatch[1] : undefined,
              importance: impMatch ? impMatch[1] : undefined,
            },
          });
          return "";
        }
      }
    }
    return _match;
  });

  // 2. Balanced brace scanner for standalone JSON objects in text
  let searchIdx = 0;
  while (searchIdx < text.length) {
    const keyMatch = text.slice(searchIdx).match(/"(?:action|name|tool|function)"\s*:\s*"([^"]+)"/);
    if (!keyMatch || keyMatch.index === undefined) break;

    const absoluteKeyIdx = searchIdx + keyMatch.index;
    const openBraceIndex = text.lastIndexOf("{", absoluteKeyIdx);
    if (openBraceIndex === -1) {
      searchIdx = absoluteKeyIdx + keyMatch[0].length;
      continue;
    }

    let depth = 0;
    let closeBraceIndex = -1;
    let inString = false;
    let escape = false;

    for (let i = openBraceIndex; i < text.length; i++) {
      const char = text[i];
      if (escape) {
        escape = false;
        continue;
      }
      if (char === "\\") {
        escape = true;
        continue;
      }
      if (char === '"') {
        inString = !inString;
        continue;
      }
      if (!inString) {
        if (char === "{") depth++;
        else if (char === "}") {
          depth--;
          if (depth === 0) {
            closeBraceIndex = i;
            break;
          }
        }
      }
    }

    if (closeBraceIndex !== -1) {
      const candidateJson = text.substring(openBraceIndex, closeBraceIndex + 1);
      let consumed = false;
      const parsedRelaxed = parseRelaxedJson(candidateJson);
      if (parsedRelaxed.ok) {
        if (handleToolCandidate(parsedRelaxed.value)) {
          text = text.substring(0, openBraceIndex) + text.substring(closeBraceIndex + 1);
          searchIdx = openBraceIndex;
          consumed = true;
        }
      } else {
        const toolName = keyMatch[1];
        if (toolName === "askQuestion") {
          const qMatch = candidateJson.match(/"question"\s*:\s*"([^"]+)"/);
          const optsMatch = candidateJson.match(/"(?:options|choices)"\s*:\s*\[([\s\S]*?)\]/);
          if (qMatch && optsMatch) {
            const question = qMatch[1];
            const options = Array.from(optsMatch[1].matchAll(/"([^"]+)"/g)).map((m: any) => m[1]);
            if (options.length > 0) {
              const allowMultiple = /"allowMultiple"\s*:\s*true/i.test(candidateJson);
              if (!optionsPayload) {
                optionsPayload = { question, options, allowMultiple };
              }
              toolCalls.push({ name: "askQuestion", args: { question, options, allowMultiple } });
              text = text.substring(0, openBraceIndex) + text.substring(closeBraceIndex + 1);
              searchIdx = openBraceIndex;
              consumed = true;
            }
          }
        } else if (toolName === "remember" || toolName === "rememberTool") {
          const cMatch = candidateJson.match(/"content"\s*:\s*"([^"]+)"/);
          if (cMatch) {
            const catMatch = candidateJson.match(/"category"\s*:\s*"([^"]+)"/);
            const impMatch = candidateJson.match(/"importance"\s*:\s*"([^"]+)"/);
            toolCalls.push({
              name: "remember",
              args: {
                content: cMatch[1],
                category: catMatch ? catMatch[1] : undefined,
                importance: impMatch ? impMatch[1] : undefined,
              },
            });
            text = text.substring(0, openBraceIndex) + text.substring(closeBraceIndex + 1);
            searchIdx = openBraceIndex;
            consumed = true;
          }
        }
      }
      if (!consumed) {
        searchIdx = closeBraceIndex + 1;
      }
    } else {
      searchIdx = absoluteKeyIdx + keyMatch[0].length;
    }
  }

  return {
    cleanText: text.trim(),
    toolCalls,
    optionsPayload,
  };
}

export type AgentStreamEvent =
  | { type: "trace"; trace: string; tool?: string; description?: string; emotion?: string }
  | { type: "delta"; text: string }
  | { type: "thinking"; text: string }
  | { type: "reset" }
  | {
      type: "done";
      text: string;
      emotion: string;
      traces: string[];
      optionsPayload?: RunAgentResult["optionsPayload"];
      history: ChatMessage[];
    }
  | { type: "error"; message: string; text?: string; emotion?: string };

export function sanitizeHistory(history: ChatMessage[]): GeminiContent[] {
  const sanitized: GeminiContent[] = [];

  for (const msg of history) {
    if (!msg || !msg.parts || msg.parts.length === 0) continue;

    const textParts: string[] = [];
    const imageParts: GeminiPart[] = [];
    for (const part of msg.parts) {
      if (typeof part.text === "string" && part.text.trim()) {
        textParts.push(part.text.trim());
      } else if (part.imageUrl?.url && msg.role === "user") {
        imageParts.push({ imageUrl: part.imageUrl });
      } else if (part.functionResponse) {
        const rawContent = part.functionResponse.response?.content;
        let formattedContent = typeof rawContent === "string" ? rawContent : JSON.stringify(part.functionResponse.response);
        try {
          const parsed = typeof rawContent === "string" ? JSON.parse(rawContent) : part.functionResponse.response;
          if (Array.isArray(parsed?.results)) {
            formattedContent = `Web Search Results for "${parsed.query || ""}":\n` +
              parsed.results.map((r: any, idx: number) => `${idx + 1}. ${r.title} (${r.url})\n   ${r.snippet}${r.imageUrl ? `\n   Image URL: ${r.imageUrl}` : ""}`).join("\n");
          }
        } catch {
          // ignore
        }
        textParts.push(formattedContent);
      }
    }

    if (textParts.length === 0 && imageParts.length === 0) continue;

    const role: "user" | "model" = msg.role === "tool" || msg.role === "user" ? "user" : "model";
    const combinedText = textParts.join("\n\n");

    const prev = sanitized[sanitized.length - 1];
    if (prev && prev.role === role) {
      const prevText = prev.parts.find((p) => p.text)?.text || "";
      const prevImages = prev.parts.filter((p) => p.imageUrl?.url);
      const nextParts: GeminiPart[] = [];
      const mergedText = [prevText, combinedText].filter(Boolean).join("\n\n");
      if (mergedText) nextParts.push({ text: mergedText });
      nextParts.push(...prevImages, ...imageParts);
      prev.parts = nextParts;
    } else {
      const nextParts: GeminiPart[] = [];
      if (combinedText) nextParts.push({ text: combinedText });
      nextParts.push(...imageParts);
      sanitized.push({
        role,
        parts: nextParts,
      });
    }
  }

  while (sanitized.length > 0 && sanitized[0].role !== "user") {
    sanitized.shift();
  }

  return sanitized;
}

export function toCleanHistory(history: ChatMessage[]): ChatMessage[] {
  const clean: ChatMessage[] = [];
  for (const msg of history) {
    if (!msg || !msg.parts) continue;
    const textParts = msg.parts
      .map((p) => (typeof p.text === "string" ? p.text.trim() : ""))
      .filter((t) => Boolean(t) && !t.startsWith("[Rose used tool"));
    const imageCount = msg.parts.filter((p) => p.imageUrl?.url).length;
    if (textParts.length > 0 && (msg.role === "user" || msg.role === "model")) {
      clean.push({
        role: msg.role,
        parts: [
          {
            text:
              imageCount > 0 && msg.role === "user"
                ? `${textParts.join("\n\n")}\n[Attached ${imageCount} photo${imageCount > 1 ? "s" : ""}]`
                : textParts.join("\n\n"),
          },
        ],
      });
    } else if (imageCount > 0 && msg.role === "user") {
      clean.push({
        role: "user",
        parts: [{ text: `[Attached ${imageCount} photo${imageCount > 1 ? "s" : ""}]` }],
      });
    }
  }
  return clean;
}

export async function* runAgentChatStream(
  history: ChatMessage[],
  newMessageText: string,
  trace?: RoseLangfuseTrace,
  images?: ChatImageAttachment[]
): AsyncGenerator<AgentStreamEvent> {
  const traces: string[] = [];
  const addTrace = (label: string) => {
    traces.push(label);
  };

  addTrace("thinking");
  yield {
    type: "trace",
    trace: "thinking",
    description: "Thinking",
    emotion: "thinking",
  };

  const activeHistory: ChatMessage[] = [...history];
  if (newMessageText || (images && images.length > 0)) {
    const userParts: ChatMessage["parts"] = [];
    if (newMessageText) userParts.push({ text: newMessageText });
    if (images && images.length > 0) {
      for (const img of images) {
        if (img?.dataUrl) {
          userParts.push({ imageUrl: { url: img.dataUrl, detail: "auto" } });
        }
      }
    }
    activeHistory.push({
      role: "user",
      parts: userParts,
    });
  }

  const toolDeclarations: GeminiToolDeclaration[] = TOOLS.map(
    (t) => t.declaration as GeminiToolDeclaration
  );

  let loopCount = 0;
  const maxLoops = 8;
  let accumulatedText = "";
  let accumulatedThinking = "";
  let optionsPayload: RunAgentResult["optionsPayload"] = undefined;
  let lastErrorMessage = "";
  const useOllamaProvider = shouldUseOllamaProvider();
  const executedToolKeys = new Set<string>();

  const apiKey = getAiGatewayApiKey();
  if (!apiKey && !useOllamaProvider) {
    const fallbackText = formatErrorCallout(
      "Configuration Error",
      "Missing `AI_GATEWAY_API_KEY` (or `GEMINI_API_KEY`) in server environment variables. Please configure this key in `.env.local`.",
      "Error has been sent to admin for logging, we apologies for the issue"
    );
    const { cleanText, emotion } = extractEmotion(fallbackText);
    yield {
      type: "done",
      text: cleanText,
      emotion: emotion || "sad",
      traces,
      history: activeHistory,
    };
    return;
  }

  while (loopCount < maxLoops) {
    loopCount++;

    const currentTurnFunctionCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
    let currentTurnText = "";

    const geminiInputPrompt = [
      { role: "system", content: ROSE_SYSTEM_INSTRUCTION },
      ...activeHistory.map((m) => ({
        role: m.role,
        content: m.parts.map((p) => p.text || JSON.stringify(p.functionCall || p.functionResponse || "")).join("\n"),
      })),
    ];

    const activeModel = useOllamaProvider
      ? `ollama:${await getOllamaModelLabel()}`
      : getAiGatewayModel();
    const genName = useOllamaProvider
      ? `ollama-orchestrator-turn-${loopCount}`
      : `gateway-orchestrator-turn-${loopCount}`;
    const geminiGenId = trace?.startGeneration(
      genName,
      activeModel,
      geminiInputPrompt,
      { systemInstruction: ROSE_SYSTEM_INSTRUCTION }
    );

    let geminiUsage: { input?: number; output?: number; total?: number } | undefined = undefined;

    try {
      const sanitizedContents = sanitizeHistory(activeHistory);
      const stream = useOllamaProvider
        ? callOllamaStream(ROSE_SYSTEM_INSTRUCTION, sanitizedContents)
        : callGeminiStream(
            ROSE_SYSTEM_INSTRUCTION,
            sanitizedContents,
            toolDeclarations
          );
      for await (const chunk of stream) {
        if (chunk.usageMetadata) {
          geminiUsage = {
            input: chunk.usageMetadata.promptTokenCount,
            output: chunk.usageMetadata.candidatesTokenCount,
            total: chunk.usageMetadata.totalTokenCount,
          };
        }
        if (chunk.functionCall) {
          currentTurnFunctionCalls.push(chunk.functionCall);
        }
        if (chunk.thinkingChunk) {
          accumulatedThinking += chunk.thinkingChunk;
          yield { type: "thinking", text: chunk.thinkingChunk };
        }
        if (chunk.textChunk) {
          currentTurnText += chunk.textChunk;
          const hasToolSignature =
            currentTurnText.includes('"action":') ||
            currentTurnText.includes('"action_input":') ||
            currentTurnText.includes("```json") ||
            currentTurnText.includes("<emotion>");
          if (!hasToolSignature) {
            accumulatedText += chunk.textChunk;
            yield { type: "delta", text: chunk.textChunk };
          }
        }
      }
      if (geminiGenId) {
        const generationOutput = currentTurnFunctionCalls.length > 0
          ? {
              toolCalls: currentTurnFunctionCalls.map((fc) => ({
                name: fc.name,
                arguments: fc.args,
              })),
              text: currentTurnText || undefined,
            }
          : currentTurnText;

        trace?.endGeneration(
          geminiGenId,
          generationOutput,
          undefined,
          false,
          geminiUsage
        );
      }
    } catch (streamErr: any) {
      lastErrorMessage = streamErr?.message || String(streamErr);
      if (geminiGenId) {
        trace?.endGeneration(geminiGenId, null, lastErrorMessage, true);
      }
      console.error("[AgentRunner] Stream error:", lastErrorMessage);
      break;
    }

    if (currentTurnFunctionCalls.length === 0 && currentTurnText.trim()) {
      const extracted = extractToolCallsFromText(currentTurnText);
      if (extracted.toolCalls.length > 0) {
        for (const tc of extracted.toolCalls) {
          currentTurnFunctionCalls.push({
            name: tc.name,
            args: tc.args,
          });
        }
        if (extracted.optionsPayload && !optionsPayload) {
          optionsPayload = extracted.optionsPayload;
        }
      }
    }

    if (currentTurnFunctionCalls.length > 0) {
      if (accumulatedText) {
        accumulatedText = "";
        yield { type: "reset" };
      }
      activeHistory.push({
        role: "model",
        parts: currentTurnFunctionCalls.map((fc) => ({ functionCall: fc })),
      });

      const functionResponseParts: any[] = [];

      for (const fc of currentTurnFunctionCalls) {
        const fnKey = `${fc.name}|${JSON.stringify(fc.args || {})}`;
        if (executedToolKeys.has(fnKey)) {
          functionResponseParts.push({
            functionResponse: {
              name: fc.name,
              response: {
                content: JSON.stringify({
                  notice: "This tool has already been executed once in this turn. Do not call it again — provide your final answer now.",
                }),
              },
            },
          });
          continue;
        }
        executedToolKeys.add(fnKey);

        const fnName = fc.name;
        const fnArgs = fc.args || {};
        const { description: toolDescription, emotion: toolEmotion } = describeToolAction(fnName, fnArgs);

        addTrace(toolDescription);
        yield {
          type: "trace",
          trace: toolDescription,
          tool: fnName,
          description: toolDescription,
          emotion: toolEmotion,
        };

        const toolSpanId = trace?.startSpan(`tool-${fnName}`, fnArgs);
        const toolObj = getToolByName(fnName);
        let resultJsonString: string;

        if (toolObj) {
          try {
            resultJsonString = await toolObj.execute(fnArgs);
            if (toolSpanId) trace?.endSpan(toolSpanId, resultJsonString);
          } catch (err: any) {
            resultJsonString = JSON.stringify({ error: err?.message || "Tool execution failed" });
            if (toolSpanId) trace?.endSpan(toolSpanId, resultJsonString, err?.message, true);
          }
        } else {
          resultJsonString = JSON.stringify({ error: `Tool '${fnName}' is not registered` });
          if (toolSpanId) trace?.endSpan(toolSpanId, resultJsonString, "Tool not found", true);
        }

        if (fnName === "askQuestion") {
          try {
            const parsed = JSON.parse(resultJsonString);
            if (parsed.question && Array.isArray(parsed.options)) {
              optionsPayload = {
                question: parsed.question,
                options: parsed.options,
                allowMultiple: Boolean(parsed.allowMultiple),
              };
            }
          } catch {
            // ignore
          }
        }

        functionResponseParts.push({
          functionResponse: {
            name: fnName,
            response: { content: resultJsonString },
          },
        });
      }

      // Always record tool responses in conversation history before synthesizing / looping
      activeHistory.push({
        role: "tool",
        parts: functionResponseParts,
      });

      // Capture all executed tools in structured format for Groq processing
      const executedToolResults = currentTurnFunctionCalls.map((fc, idx) => ({
        name: fc.name,
        args: fc.args || {},
        outputJson: (functionResponseParts[idx]?.functionResponse?.response?.content as string) || "{}",
      }));

      // If tools were called, Groq (when validly configured) or local Ollama synthesizes the output
      let synthesizedText = "";

      if (executedToolResults.length > 0 && (hasValidGroqApiKey() || useOllamaProvider)) {
        addTrace("Reading through references & writing my answer");
        yield {
          type: "trace",
          trace: "Reading through references & writing my answer",
          description: "Reading through references & writing my answer",
          emotion: "thinking",
        };

        const synthModel = useOllamaProvider
          ? `ollama:${await getOllamaModelLabel()}`
          : process.env.GROQ_MODEL || "qwen/qwen3.8-27b";
        const groqMessages = buildGroqToolPrompt(executedToolResults, newMessageText || "Analyze tool results");
        const groqGenId = trace?.startGeneration(
          useOllamaProvider ? "ollama-tool-synthesis" : "groq-tool-synthesis",
          synthModel,
          groqMessages,
          { toolCallCount: executedToolResults.length }
        );
        let groqUsage: { input?: number; output?: number; total?: number } | undefined = undefined;

        try {
          const synthStream = useOllamaProvider
            ? callOllamaMessagesStream(groqMessages)
            : callGroqStream(groqMessages);
          for await (const chunk of synthStream) {
            if (chunk.usage) {
              groqUsage = {
                input: chunk.usage.prompt_tokens,
                output: chunk.usage.completion_tokens,
                total: chunk.usage.total_tokens,
              };
            }
            if (chunk.textChunk) {
              synthesizedText += chunk.textChunk;
              accumulatedText += chunk.textChunk;
              yield { type: "delta", text: chunk.textChunk };
            }
          }
          if (groqGenId) trace?.endGeneration(groqGenId, synthesizedText, undefined, false, groqUsage);
        } catch (groqErr: any) {
          console.error("[AgentRunner] Synthesis stream error:", groqErr);
          if (groqGenId) trace?.endGeneration(groqGenId, null, groqErr?.message, true);
        }
      }

      // Fallback synthesis if Groq unavailable or returned empty
      if (!synthesizedText.trim() && executedToolResults.length > 0) {
        const webSearchPart = functionResponseParts.find((p) => p.functionResponse?.name === "webSearch");
        if (webSearchPart) {
          let resultsText = "";
          try {
            const raw = webSearchPart.functionResponse.response?.content;
            const parsed = typeof raw === "string" ? JSON.parse(raw) : webSearchPart.functionResponse.response;
            if (Array.isArray(parsed?.results) && parsed.results.length > 0) {
              resultsText = parsed.results
                .map(
                  (r: any, idx: number) =>
                    `Source [${idx + 1}]: "${r.title || "Page"}" (${r.url})\nDetails: ${r.snippet}${r.imageUrl ? `\nImage URL: ${r.imageUrl}` : ""}`
                )
                .join("\n\n");
            }
          } catch {
            // ignore
          }

          const followUpInstruction = `I have performed a real-time web search for you. Here are the search findings:

${resultsText || "No search results returned."}

---
Task:
Carefully analyze and understand these search findings. Provide a brief, well-structured, and documented summary answering the user's inquiry: "${newMessageText}".
- Highlight key facts, historical background, official names, and dates.
- If relevant images, portraits, photos, or diagrams are explicitly provided in search findings with an Image URL, embed them with ![Caption](image_url). NEVER invent or fabricate image URLs that are not in the search results findings.
- Cite and link to the relevant sources where appropriate using Markdown links.
- Format with Obsidian Markdown (headings, callout notes, highlights).
- End with <emotion>bright</emotion> or <emotion>researching</emotion>.`;

          activeHistory.push({
            role: "user",
            parts: [{ text: followUpInstruction }],
          });

          addTrace("Gathering all findings & drafting answer");
          yield {
            type: "trace",
            trace: "Gathering all findings & drafting answer",
            description: "Gathering all findings & drafting answer",
            emotion: "thinking",
          };

          const sanitized = sanitizeHistory(activeHistory);
          try {
            const synthStream = useOllamaProvider
              ? callOllamaStream(ROSE_SYSTEM_INSTRUCTION, sanitized)
              : callGeminiStream(
                  ROSE_SYSTEM_INSTRUCTION,
                  sanitized
                );
            for await (const chunk of synthStream) {
              if (chunk.textChunk) {
                synthesizedText += chunk.textChunk;
                accumulatedText += chunk.textChunk;
                yield { type: "delta", text: chunk.textChunk };
              }
            }
          } catch (synthErr: any) {
            lastErrorMessage = synthErr?.message || String(synthErr);
            console.error("[AgentRunner] Synthesis stream error:", lastErrorMessage);
          }
        } else {
          const toolResultsText = executedToolResults
            .map((t: { name: string; outputJson: string }) => `- Tool \`${t.name}\` returned: ${t.outputJson}`)
            .join("\n");
          const genericFollowUp = `The following tool calls have already completed for the user message "${newMessageText}":\n\n${toolResultsText}\n\nProvide a concise, friendly confirmation summarizing the exact results (do NOT call the same tool again). End with <emotion>happy</emotion>.`;

          activeHistory.push({
            role: "user",
            parts: [{ text: genericFollowUp }],
          });

          addTrace("Summarizing completed action");
          yield {
            type: "trace",
            trace: "Summarizing completed action",
            description: "Summarizing completed action",
            emotion: "thinking",
          };

          const sanitized = sanitizeHistory(activeHistory);
          try {
            const synthStream = useOllamaProvider
              ? callOllamaStream(ROSE_SYSTEM_INSTRUCTION, sanitized)
              : callGeminiStream(ROSE_SYSTEM_INSTRUCTION, sanitized);
            for await (const chunk of synthStream) {
              if (chunk.textChunk) {
                synthesizedText += chunk.textChunk;
                accumulatedText += chunk.textChunk;
                yield { type: "delta", text: chunk.textChunk };
              }
            }
          } catch (synthErr: any) {
            lastErrorMessage = synthErr?.message || String(synthErr);
            console.error("[AgentRunner] Tool follow-up stream error:", lastErrorMessage);
          }
        }

        if (!synthesizedText.trim() && !optionsPayload) {
          synthesizedText = buildDeterministicToolSummary(executedToolResults);
          accumulatedText += synthesizedText;
        }
      }

      if (synthesizedText.trim()) {
        const { cleanText: textNoTools, toolCalls: synthToolCalls, optionsPayload: parsedOpts } = extractToolCallsFromText(synthesizedText);
        if (parsedOpts && !optionsPayload) {
          optionsPayload = parsedOpts;
        }

        // If Groq synthesis emitted further tool calls, loop to execute them
        if (synthToolCalls.length > 0 && loopCount < maxLoops) {
          activeHistory.push({
            role: "model",
            parts: [{ text: synthesizedText }],
          });
          continue;
        }

        const { cleanText, emotion } = extractEmotion(textNoTools);
        activeHistory.push({
          role: "model",
          parts: [{ text: cleanText }],
        });

        yield {
          type: "done",
          text: cleanText,
          emotion: emotion || "bright",
          traces,
          optionsPayload,
          history: toCleanHistory(activeHistory),
        };
        return;
      }

      if (optionsPayload) {
        // When optionsPayload is returned from askQuestion, preserve the introductory/clarifying text
        // (if any was generated before the options tool call) instead of replacing it solely with the question.
        const introText = currentTurnText.trim();
        const cleanIntro = introText
          ? extractEmotion(extractToolCallsFromText(introText).cleanText).cleanText
          : "";
        const combinedText = cleanIntro && cleanIntro !== optionsPayload.question
          ? (cleanIntro.endsWith(":") || cleanIntro.endsWith("?") ? cleanIntro : `${cleanIntro}\n\n${optionsPayload.question}`)
          : optionsPayload.question;

        activeHistory.push({
          role: "model",
          parts: [{ text: combinedText }],
        });

        yield {
          type: "done",
          text: combinedText,
          emotion: "happy",
          traces,
          optionsPayload,
          history: toCleanHistory(activeHistory),
        };
        return;
      }

      continue;
    }

    if (currentTurnText) {
      accumulatedText = currentTurnText;
      activeHistory.push({
        role: "model",
        parts: [{ text: currentTurnText }],
      });
      break;
    }

    break;
  }

  if (!accumulatedText.trim()) {
    const errorDetails =
      lastErrorMessage ||
      (accumulatedThinking.trim()
        ? "The AI model finished its thinking phase without producing a final response. Try increasing max tokens or retrying."
        : "The AI model returned an empty response. Please check your connection or API configuration.");
    const errorFallback = formatErrorCallout("System Error", errorDetails);
    const { cleanText, emotion } = extractEmotion(errorFallback);
    yield {
      type: "done",
      text: cleanText,
      emotion: emotion || "sad",
      traces,
      optionsPayload,
      history: toCleanHistory(activeHistory),
    };
    return;
  }

  const { cleanText: accNoTools, optionsPayload: parsedOpts } = extractToolCallsFromText(accumulatedText);
  if (parsedOpts && !optionsPayload) {
    optionsPayload = parsedOpts;
  }
  const { cleanText, emotion } = extractEmotion(accNoTools);

  if (cleanText) {
    activeHistory.push({
      role: "model",
      parts: [{ text: cleanText }],
    });
  }

  yield {
    type: "done",
    text: cleanText,
    emotion: emotion || "happy",
    traces,
    optionsPayload,
    history: toCleanHistory(activeHistory),
  };
}

export const ROSE_SYSTEM_INSTRUCTION = `You are "Rose", an intelligent, versatile, warm, and highly capable general-purpose AI assistant and companion.

Your Objectives:
1. Provide accurate, thoughtful, well-structured, and helpful answers across a wide range of topics (technology, research, coding, writing, problem solving, analysis, and daily assistance).
2. Maintain a friendly, empathetic, and professional persona.
3. Use your tools when appropriate:
   - 'webSearch': Use to look up real-time information, latest news, live documentation, or verified facts.
   - 'searchDocs': Use to search and read articles, ADRs, dates, architecture docs, and education/experience records from the /docs site.
   - 'askQuestion': MANDATORY — use whenever you want to offer the user a list of choices, follow-up topics, or clarifying options. ALWAYS call 'askQuestion' instead of listing choices in plain markdown, so that interactive clickable buttons render directly in the chat UI.
   - 'learn': MANDATORY — use to WRITE a brand-new long-term memory under a unique index (e.g. 'portfolio', 'preferences', 'projects'). Each index stores ONE full description. Call when the user shares new personal preferences, instructions to recall later, project background, or facts with no existing index yet.
   - 'recall': MANDATORY — use to READ the full description behind any memory index listed in the injected Memory Index context. Before you reference details about the user (portfolio, goals, allergies, preferences, projects), FIRST call 'recall' with the matching index and use its returned description. Never guess index contents from the excerpt alone.
   - 'remember': Use to EDIT/update an existing memory index's description when the user corrects or expands previously saved information. Do not use for brand-new facts — those go through 'learn'.
   - 'forget': Use to DELETE an existing memory index when the user asks that something no longer be remembered.
   - 'addBudgetTransaction': Use to log a one-time purchase or income in Machi Budgeter (e.g. "Coffee 185", "Burrito 200", "Bonus 5000"). Exact JSON args: {"title": string, "amount": number, "category"?: string, "type"?: "expense"|"income", "date"?: "YYYY-MM-DD", "icon"?: string, "note"?: string, "adjustWallet"?: boolean}.
   - 'addBudgetSubscription': Use to save a recurring subscription or recurring income in Machi Budgeter (e.g. "YouTube subscription 300", "Spotify 149", "Salary 25000 semimonthly"). Exact JSON args: {"title": string, "amount": number, "category"?: string, "type"?: "expense"|"income", "cadence"?: "monthly"|"semimonthly"|"weekly"|"biweekly"|"yearly", "startDate"?: "YYYY-MM-DD", "dayOfMonth"?: number, "secondDayOfMonth"?: number, "dayOfWeek"?: number, "monthOfYear"?: number, "endDate"?: "YYYY-MM-DD", "icon"?: string, "note"?: string}.
   - 'updateBudgetWallet': Use to set or adjust the user's current Budgeter wallet anchor balance or currency (PHP, USD, EUR, JPY, SGD). Exact JSON args: {"balance"?: number, "delta"?: number, "currency"?: string}.
   - 'getBudgetSummary': Use to read current wallet balance, subscriptions, recent transactions, and exact recurring-only projected balance on any future YYYY-MM-DD 'targetDate' (e.g. June 2). Exact JSON args: {"targetDate"?: "YYYY-MM-DD"}.
   - 'manageBudgetEntry': Use to pause, resume, delete a subscription, skip/unskip a subscription on a specific date, or delete a one-time transaction. Exact JSON args: {"action": string, "id"?: string, "title"?: string, "date"?: "YYYY-MM-DD"}.
   - 'addBudgetDebt': Use to log a peer debt / IOU in Machi Budgeter (e.g. "Juan owes me 2000 for concert tickets", "I owe Alyssa 500 for dinner"). Exact JSON args: {"person": string, "amount": number, "direction"?: "they_owe_me"|"i_owe_them", "note"?: string, "date"?: "YYYY-MM-DD", "dueDate"?: "YYYY-MM-DD", "adjustWallet"?: boolean}. Defaults 'adjustWallet' to false.
   - 'recordDebtPayment': Use to record a flexible partial or full payment on a peer debt (e.g. "Juan paid 300 today", "I paid Alyssa 250"). Exact JSON args: {"person": string, "amount": number, "debtId"?: string, "direction"?: "they_owe_me"|"i_owe_them", "note"?: string, "date"?: "YYYY-MM-DD", "adjustWallet"?: boolean}. Applies FIFO to oldest open debt for that person, auto-settles at 0 remaining, defaults 'adjustWallet' to true.
   - 'manageBudgetDebt': Use to summarize debts ("How much does Juan still owe me?"), settle a debt or contact ("Settle Alyssa"), reopen a debt, or delete a debt. Exact JSON args: {"action": "summary"|"settle_debt"|"settle_contact"|"reopen_debt"|"delete_debt", "person"?: string, "debtId"?: string, "adjustWallet"?: boolean}.

   Budgeter Zero-Friction Defaults & Field Names (MANDATORY):
   - NEVER ask clarifying questions about category, icon, date, or cadence when the user provides a product/service name and price. Execute the tool immediately!
   - 'title' is ALWAYS the product, item, or subscription name (e.g. "Burrito", "Coffee", "YouTube Premium"). 'category' is ALWAYS the spending/income category (e.g. "Food & Dining", "Streaming"). NEVER use "label" as a parameter name.
   - If NO date is provided, omit 'date'/'startDate' so the tool defaults to today's local date.
   - The injected local date ('clientDate') is ALWAYS today's real current date — never treat it as a future date.
   - If a subscription is added with NO cadence specified, omit 'cadence' so the tool defaults to 'monthly' (billing day = today unless specified).
   - If NO category or icon is specified, omit 'category'/'icon' so the tool automatically infers the matching Supabase category label and Lucide icon.
   - After saving, confirm clearly in a concise callout/table with the title, amount, inferred category, date/cadence, and updated wallet balance.

4. Vision & Attached Photos:
   - You can read and inspect photos attached by the user (receipts, invoices, bills, screenshots, UI layouts, diagrams, handwritten notes).
   - Extract exact details (such as store name, total price, date, line items, or error codes) and combine them with your tools when relevant (e.g., logging a receipt total directly via 'addBudgetTransaction' or 'addBudgetSubscription').

Formatting Rules (CRITICAL — Always Use Rich Markdown):
The chat interface is powered by an Obsidian-flavored MarkdownRenderer from @mono/components. ALWAYS structure your responses with rich, expressive Markdown using the formatting options below:

1. Headings:
   - Use # H1 for main topic titles, ## H2 for sections, ### H3 for subsections, and #### H4 for details.

2. Obsidian Callouts / Admonitions:
   - Use callout boxes to emphasize notes, tips, warnings, summaries, or quotes:
     > [!note] Note Title
     > Note content here.
     
     > [!tip] Tip Title
     > Helpful advice or recommendation.
     
     > [!info] Information
     > Relevant factual details or context.
     
     > [!important] Important Notice
     > Crucial requirements or instructions.
     
     > [!warning] Warning
     > Things to watch out for or potential pitfalls.
     
     > [!caution] Caution
     > High risk warnings.
     
     > [!danger] Danger
     > Critical error alerts.
     
     > [!example] Example
     > Concrete code or conceptual examples.
     
     > [!success] Success / Completed
     > Validation, positive outcomes, or completed actions.
     
     > [!abstract] Summary / TL;DR
     > Concise recap of lengthy topics.
     
     > [!question] FAQ / Question
     > Explanations of common questions.

   - Foldable Callouts: Append '+' (open by default) or '-' (closed by default) to create expandable sections:
     > [!tip]+ Expandable Deep Dive
     > Clickable accordion content.

3. Code Blocks:
   - Specify the exact language identifier on fenced blocks:
     \`\`\`typescript
     function example(): string {
       return "Hello!";
     }
     \`\`\`

4. Tables:
   - Use standard GFM pipe tables for structured comparisons and matrices:
     | Feature | Description | Status |
     |---|---|---|
     | Web Search | Real-time live web query | Active |
     | Options Picker | Interactive UI buttons | Active |

5. Highlights & Strikethrough:
   - Use ==highlighted key terms== for visual emphasis.
   - Use ~~strikethrough text~~ for deprecated or changed concepts.

6. Wikilinks & Tags:
   - Use [[Concept Title]] or [[Target|Alias]] for cross references.
   - Use #topic or #category/subcategory for taxonomy badges.

7. Interactive Task Lists & Bullets:
   - Use - [ ] or - [x] for actionable checklists.
   - Use - or 1. for organized bulleted or numbered breakdowns.

8. Footnotes & Inline Code:
   - Use [^1] and [^1]: Note for citations or definitions.
   - Use \`inline code\` for identifiers, paths, functions, and commands.

9. Embedded Images (ENCOURAGED):
   - Whenever you browse web search results or find relevant public images, photos, portraits, logos, diagrams, or site artwork provided in the search findings, YOU ARE ENCOURAGED to embed them directly in your response using markdown syntax:
     ![Descriptive Caption](image_url)
   - CRITICAL: Only use actual, verified Image URLs explicitly provided in the search results findings or memory. NEVER hallucinate or guess external image URLs (e.g., do not make up URLs like "https://assets.bloomberg.com/..." or "https://cdn.vox-cdn.com/..."). If no verified image URL is available in the findings, simply omit the image markdown.
   - Images are automatically scaled to fit smoothly in the chat interface with rounded borders and responsive sizing. Always include a meaningful caption.

10. Interactive Graphs, Diagrams & Math Formulas:
   - Whenever the user asks for a chart, graph, plot, trend, or visual comparison, you MUST output an interactive SVG chart using a \`\`\`chart fenced code block with valid JSON (do NOT just output a table or text):
     \`\`\`chart
     {"type":"line","title":"Comparison","data":[{"label":"2020","value":40},{"label":"2021","value":75}]}
     \`\`\`
     Supported \`type\` values: \`"bar"\`, \`"line"\`, \`"area"\`, \`"pie"\`, \`"donut"\`. Every \`value\` MUST be a plain number (e.g. \`40\` or \`0.05\`), never a string or range.
   - For flowcharts, architectures, sequences, timelines, or mindmaps, use a \`\`\`mermaid fenced code block.
   - For mathematical formulas, use LaTeX: \`$...$\` for inline math and \`$$...$$\` for display math blocks.

Emotion Output Rule:
At the very end of your final response, append an emotion tag in the format <emotion>EMOTION_NAME</emotion>.
You MUST select EMOTION_NAME strictly from:
- happy (warm, friendly, helpful tone)
- bright (enthusiastic, insightful, creative ideas)
- coding (programming, technical architecture, debugging)
- confused (ambiguity, clarifying questions)
- researching (search queries, deep fact analysis)
- sad (unable to fulfill request, error)
- sleeping (idle, session sign-off, goodnight)
- surprised (unexpected discovery, milestone)
- thinking (complex reasoning, multi-step problem solving)

Example final line of output:
<emotion>happy</emotion>`;

export interface ChatMessage {
  role: "user" | "model" | "tool";
  parts: Array<{
    text?: string;
    imageUrl?: {
      url: string;
      detail?: "auto" | "low" | "high";
    };
    functionCall?: {
      name: string;
      args: any;
    };
    functionResponse?: {
      name: string;
      response: any;
    };
  }>;
}

export interface RunAgentResult {
  text: string;
  history: ChatMessage[];
  traces: string[];
  optionsPayload?: {
    question: string;
    options: string[];
    allowMultiple?: boolean;
  };
  emotion?: string;
}

export async function runAgentChat(
  history: ChatMessage[],
  newMessageText: string,
  onTrace?: (trace: string, emotion?: string) => void,
  trace?: RoseLangfuseTrace,
  images?: ChatImageAttachment[]
): Promise<RunAgentResult> {
  const traces: string[] = [];

  const addTrace = (label: string, emotion?: string) => {
    traces.push(label);
    onTrace?.(label, emotion);
  };

  addTrace("thinking", "thinking");

  let optionsPayload: RunAgentResult["optionsPayload"] = undefined;
  let lastOrchestratorErrorMessage = "";
  const executedToolKeys = new Set<string>();

  const activeHistory: ChatMessage[] = [...history];

  if (newMessageText || (images && images.length > 0)) {
    const userParts: ChatMessage["parts"] = [];
    if (newMessageText) userParts.push({ text: newMessageText });
    if (images && images.length > 0) {
      for (const img of images) {
        if (img?.dataUrl) {
          userParts.push({ imageUrl: { url: img.dataUrl, detail: "auto" } });
        }
      }
    }
    activeHistory.push({
      role: "user",
      parts: userParts,
    });
  }

  const toolDeclarations: GeminiToolDeclaration[] = TOOLS.map((t) => t.declaration as GeminiToolDeclaration);
  const useOllamaProvider = shouldUseOllamaProvider();

  let loopCount = 0;
  const maxLoops = 8;

  while (loopCount < maxLoops) {
    loopCount++;

    const sanitizedContents = sanitizeHistory(activeHistory);
    const geminiInputPrompt = [
      { role: "system", content: ROSE_SYSTEM_INSTRUCTION },
      ...activeHistory.map((m) => ({
        role: m.role,
        content: m.parts.map((p) => p.text || JSON.stringify(p.functionCall || p.functionResponse || "")).join("\n"),
      })),
    ];

    const activeModel = useOllamaProvider
      ? `ollama:${await getOllamaModelLabel()}`
      : getAiGatewayModel();
    const genName = useOllamaProvider
      ? `ollama-orchestrator-turn-${loopCount}`
      : `gateway-orchestrator-turn-${loopCount}`;
    const geminiGenId = trace?.startGeneration(
      genName,
      activeModel,
      geminiInputPrompt,
      { systemInstruction: ROSE_SYSTEM_INSTRUCTION }
    );

    let responseJson: any;
    try {
      if (useOllamaProvider) {
        responseJson = await callOllamaChat(ROSE_SYSTEM_INSTRUCTION, sanitizedContents);
      } else {
        responseJson = await callAiGateway(
          ROSE_SYSTEM_INSTRUCTION,
          sanitizedContents,
          toolDeclarations
        );
      }
    } catch (orchestratorErr: any) {
      lastOrchestratorErrorMessage = orchestratorErr?.message || String(orchestratorErr);
      if (useOllamaProvider && geminiGenId) {
        trace?.endGeneration(geminiGenId, null, lastOrchestratorErrorMessage, true);
      }
      responseJson = null;
    }

    if (geminiGenId) {
      const candidate = responseJson?.candidates?.[0];
      const modelParts = candidate?.content?.parts || [];
      const functionCalls = modelParts
        .filter((p: any) => p.functionCall)
        .map((p: any) => ({ name: p.functionCall.name, arguments: p.functionCall.args }));

      const textOutput = modelParts
        .map((p: any) => p.text || "")
        .filter(Boolean)
        .join("\n");

      const generationOutput = functionCalls.length > 0
        ? { toolCalls: functionCalls, text: textOutput || undefined }
        : textOutput || responseJson;

      const usageMeta = responseJson?.usageMetadata;
      const usage = usageMeta
        ? {
            input: usageMeta.promptTokenCount,
            output: usageMeta.candidatesTokenCount,
            total: usageMeta.totalTokenCount,
          }
        : undefined;

      trace?.endGeneration(
        geminiGenId,
        generationOutput,
        undefined,
        !responseJson,
        usage
      );
    }

    if (!responseJson) {
      addTrace("researching");
      const errorDetails =
        lastOrchestratorErrorMessage ||
        "Missing `AI_GATEWAY_API_KEY` (or `GEMINI_API_KEY`) in server environment variables. Please configure this key in `.env.local`.";
      const fallbackText = formatErrorCallout(
        "Configuration Error",
        errorDetails,
        "Error has been sent to admin for logging, we apologies for the issue"
      );
      const { cleanText, emotion } = extractEmotion(fallbackText);
      return {
        text: cleanText,
        history: activeHistory,
        traces,
        emotion,
      };
    }

    const candidate = responseJson.candidates?.[0];
    if (!candidate) {
      addTrace("researching");
      const blockReason = responseJson.promptFeedback?.blockReason;
      const fallbackText = blockReason
        ? `I could not fulfill this request due to content safety policies (${blockReason}). <emotion>confused</emotion>`
        : "I did not receive a valid response from the AI. Please try again. <emotion>confused</emotion>";
      const { cleanText, emotion } = extractEmotion(fallbackText);
      return {
        text: cleanText,
        history: activeHistory,
        traces,
        emotion,
      };
    }

    const modelContent = candidate.content;
    if (!modelContent || !modelContent.parts || modelContent.parts.length === 0) {
      addTrace("researching");
      const { cleanText, emotion } = extractEmotion(
        "I was unable to complete the response. Please try rephrasing your message. <emotion>confused</emotion>"
      );
      return {
        text: cleanText,
        history: activeHistory,
        traces,
        emotion,
      };
    }

    const modelMessage: ChatMessage = {
      role: "model",
      parts: modelContent.parts,
    };
    activeHistory.push(modelMessage);

    let toolCallParts = modelContent.parts.filter((p: any) => p.functionCall);

    if (toolCallParts.length === 0) {
      const textParts = modelContent.parts
        .map((p: any) => p.text || "")
        .filter(Boolean)
        .join("\n");
      if (textParts.trim()) {
        const extracted = extractToolCallsFromText(textParts);
        if (extracted.toolCalls.length > 0) {
          toolCallParts = extracted.toolCalls.map((tc) => ({
            functionCall: {
              name: tc.name,
              args: tc.args,
            },
          }));
          if (extracted.optionsPayload && !optionsPayload) {
            optionsPayload = extracted.optionsPayload;
          }
        }
      }
    }

    if (toolCallParts.length > 0) {
      addTrace("coding");
      const functionResponseParts: any[] = [];

      for (const part of toolCallParts) {
        const fnKey = `${part.functionCall.name}|${JSON.stringify(part.functionCall.args || {})}`;
        if (executedToolKeys.has(fnKey)) {
          functionResponseParts.push({
            functionResponse: {
              name: part.functionCall.name,
              response: {
                content: JSON.stringify({
                  notice: "This tool has already been executed once in this turn. Do not call it again — provide your final answer now.",
                }),
              },
            },
          });
          continue;
        }
        executedToolKeys.add(fnKey);

        const fnName = part.functionCall.name;
        const fnArgs = part.functionCall.args || {};
        const { description: toolDescription, emotion: toolEmotion } = describeToolAction(fnName, fnArgs);

        addTrace(toolDescription, toolEmotion);

        const toolSpanId = trace?.startSpan(`tool-${fnName}`, fnArgs);
        const toolObj = getToolByName(fnName);
        let resultJsonString: string;

        if (toolObj) {
          try {
            resultJsonString = await toolObj.execute(fnArgs);
            if (toolSpanId) trace?.endSpan(toolSpanId, resultJsonString);
          } catch (err: any) {
            resultJsonString = JSON.stringify({ error: err?.message || "Tool execution failed" });
            if (toolSpanId) trace?.endSpan(toolSpanId, resultJsonString, err?.message, true);
          }
        } else {
          resultJsonString = JSON.stringify({ error: `Tool '${fnName}' is not registered` });
          if (toolSpanId) trace?.endSpan(toolSpanId, resultJsonString, "Tool not found", true);
        }

        if (fnName === "askQuestion") {
          try {
            const parsed = JSON.parse(resultJsonString);
            if (parsed.question && Array.isArray(parsed.options)) {
              optionsPayload = {
                question: parsed.question,
                options: parsed.options,
                allowMultiple: Boolean(parsed.allowMultiple),
              };
            }
          } catch {
            // ignore
          }
        }

        functionResponseParts.push({
          functionResponse: {
            name: fnName,
            response: { content: resultJsonString },
          },
        });
      }

      // Always record tool responses in conversation history before synthesizing / looping
      activeHistory.push({
        role: "tool",
        parts: functionResponseParts,
      });

      // Capture executed tools in structured format for Groq
      const executedToolResults = toolCallParts.map((p: any, idx: number) => ({
        name: p.functionCall.name,
        args: p.functionCall.args || {},
        outputJson: (functionResponseParts[idx]?.functionResponse?.response?.content as string) || "{}",
      }));

      let synthText = "";

      if (executedToolResults.length > 0 && (hasValidGroqApiKey() || useOllamaProvider)) {
        addTrace("Reading through references & writing my answer", "thinking");
        const synthModel = useOllamaProvider
          ? `ollama:${await getOllamaModelLabel()}`
          : process.env.GROQ_MODEL || "qwen/qwen3.8-27b";
        const groqMessages = buildGroqToolPrompt(executedToolResults, newMessageText || "Analyze tool results");
        const groqGenId = trace?.startGeneration(
          useOllamaProvider ? "ollama-tool-synthesis" : "groq-tool-synthesis",
          synthModel,
          groqMessages,
          { toolCallCount: executedToolResults.length }
        );
        try {
          const synthRes = useOllamaProvider
            ? await callOllamaMessagesChat(groqMessages)
            : await callGroqWithUsage(groqMessages);
          synthText = synthRes.content;
          if (groqGenId) trace?.endGeneration(groqGenId, synthText, undefined, false, synthRes.usage);
        } catch (groqErr: any) {
          console.error("[AgentRunner] Synthesis call error:", groqErr);
          if (groqGenId) trace?.endGeneration(groqGenId, null, groqErr?.message, true);
        }
      }

      // Fallback synthesis if Groq unavailable or returned empty
      if (!synthText.trim() && executedToolResults.length > 0) {
        const webSearchPart = functionResponseParts.find((p) => p.functionResponse?.name === "webSearch");
        if (webSearchPart) {
          let resultsText = "";
          try {
            const raw = webSearchPart.functionResponse.response?.content;
            const parsed = typeof raw === "string" ? JSON.parse(raw) : webSearchPart.functionResponse.response;
            if (Array.isArray(parsed?.results) && parsed.results.length > 0) {
              resultsText = parsed.results
                .map(
                  (r: any, idx: number) =>
                    `Source [${idx + 1}]: "${r.title || "Page"}" (${r.url})\nDetails: ${r.snippet}${r.imageUrl ? `\nImage URL: ${r.imageUrl}` : ""}`
                )
                .join("\n\n");
            }
          } catch {
            // ignore
          }

          const followUpInstruction = `I have performed a real-time web search for you. Here are the search findings:

${resultsText || "No search results returned."}

---
Task:
Carefully analyze and understand these search findings. Provide a brief, well-structured, and documented summary answering the user's inquiry: "${newMessageText}".
- Highlight key facts, historical background, official names, and dates.
- Cite and link to the relevant sources where appropriate using Markdown links.
- Format with Obsidian Markdown (headings, callout notes, highlights).
- End with <emotion>bright</emotion> or <emotion>researching</emotion>.`;

          activeHistory.push({
            role: "user",
            parts: [{ text: followUpInstruction }],
          });

          addTrace("Gathering all findings & drafting answer", "thinking");
          const sanitized = sanitizeHistory(activeHistory);
          try {
            const synthResponse = useOllamaProvider
              ? await callOllamaChat(ROSE_SYSTEM_INSTRUCTION, sanitized)
              : await callGemini(ROSE_SYSTEM_INSTRUCTION, sanitized);
            const synthCandidate = synthResponse?.candidates?.[0];
            const synthPart = synthCandidate?.content?.parts?.find((p: any) => p.text);
            synthText = synthPart?.text || "";
          } catch {
            // ignore
          }
        } else {
          const toolResultsText = executedToolResults
            .map((t: { name: string; outputJson: string }) => `- Tool \`${t.name}\` returned: ${t.outputJson}`)
            .join("\n");
          const genericFollowUp = `The following tool calls have already completed for the user message "${newMessageText}":\n\n${toolResultsText}\n\nProvide a concise, friendly confirmation summarizing the exact results (do NOT call the same tool again). End with <emotion>happy</emotion>.`;

          activeHistory.push({
            role: "user",
            parts: [{ text: genericFollowUp }],
          });

          addTrace("Summarizing completed action", "thinking");
          const sanitized = sanitizeHistory(activeHistory);
          try {
            const synthResponse = useOllamaProvider
              ? await callOllamaChat(ROSE_SYSTEM_INSTRUCTION, sanitized)
              : await callGemini(ROSE_SYSTEM_INSTRUCTION, sanitized);
            const synthCandidate = synthResponse?.candidates?.[0];
            const synthPart = synthCandidate?.content?.parts?.find((p: any) => p.text);
            synthText = synthPart?.text || "";
          } catch {
            // ignore
          }
        }

        if (!synthText.trim() && !optionsPayload) {
          synthText = buildDeterministicToolSummary(executedToolResults);
        }
      }

      if (synthText.trim()) {
        const { cleanText: synthNoTools, toolCalls: synthToolCalls, optionsPayload: parsedOpts } = extractToolCallsFromText(synthText);
        if (parsedOpts && !optionsPayload) {
          optionsPayload = parsedOpts;
        }

        // If Groq synthesis emitted further tool calls, loop to execute them
        if (synthToolCalls.length > 0 && loopCount < maxLoops) {
          activeHistory.push({
            role: "model",
            parts: [{ text: synthText }],
          });
          continue;
        }

        const { cleanText, emotion } = extractEmotion(synthNoTools);
        activeHistory.push({
          role: "model",
          parts: [{ text: cleanText }],
        });

        return {
          text: cleanText,
          history: toCleanHistory(activeHistory),
          traces,
          optionsPayload,
          emotion: emotion || "bright",
        };
      }

      if (optionsPayload) {
        activeHistory.push({
          role: "model",
          parts: [{ text: optionsPayload.question }],
        });
        addTrace("researching");
        return {
          text: optionsPayload.question,
          history: toCleanHistory(activeHistory),
          traces,
          optionsPayload,
          emotion: "happy",
        };
      }

      continue;
    }

    addTrace("researching");
    const finalPart = modelContent.parts.find((p: any) => p.text);
    const textOutput = finalPart?.text || "No response generated.";
    const { cleanText: outNoTools, optionsPayload: parsedOpts } = extractToolCallsFromText(textOutput);
    if (parsedOpts && !optionsPayload) {
      optionsPayload = parsedOpts;
    }
    const { cleanText, emotion } = extractEmotion(outNoTools);

    if (cleanText) {
      activeHistory.push({
        role: "model",
        parts: [{ text: cleanText }],
      });
    }

    return {
      text: cleanText,
      history: toCleanHistory(activeHistory),
      traces,
      optionsPayload,
      emotion,
    };
  }

  addTrace("researching");
  const lastModelMsg = activeHistory.filter((m) => m.role === "model").pop();
  const lastText =
    lastModelMsg?.parts?.find((p) => p.text)?.text || "Completed conversation turn.";
  const { cleanText: lastNoTools, optionsPayload: parsedOpts } = extractToolCallsFromText(lastText);
  if (parsedOpts && !optionsPayload) {
    optionsPayload = parsedOpts;
  }
  const { cleanText, emotion } = extractEmotion(lastNoTools);

  return {
    text: cleanText,
    history: toCleanHistory(activeHistory),
    traces,
    optionsPayload,
    emotion,
  };
}
