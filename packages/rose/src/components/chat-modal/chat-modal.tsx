"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import {
  X,
  MessageCircle,
  Send,
  Sparkles,
  Search,
  ListChecks,
  Wrench,
  RotateCcw,
  User as UserIcon,
  Plus,
  MessageSquare,
  Trash2,
  PanelLeft,
  PanelLeftClose,
  Settings,
  Mic,
  MicOff,
  ImagePlus,
} from "lucide-react";
import { useAuth } from "@mono/auth";
import { MarkdownRenderer, Button, Tooltip } from "@mono/components";
import { runAgentChat, formatErrorCallout, type ChatMessage, type RunAgentResult } from "../../agent/agentRunner";
import type { ChatImageAttachment } from "../../agent/gatewayClient";
import { prepareImageAttachment } from "../../utils/image-attachment";
import { ROSE_MAX_IMAGES_PER_MESSAGE, ROSE_PHOTO_USAGE_MULTIPLIER } from "../../utils/usage";
import { ROSE_EMOTIONS, extractEmotion } from "../../agent/roseEmotions";
import { getRoseApiBasePath } from "../../utils/endpoints";
import { getAgentCommandCategories, type CommandCategory } from "../../agent/commandRegistry";
import { RoseSettingsModal } from "./settings-modal";
import { RoseVoiceOverlay } from "./voice-overlay";
import { useVoiceChat } from "../../hooks/useVoiceChat";
import { cleanTextForSpeech } from "../../utils/speechService";
import { UsageBar } from "../usage-bar/usage-bar";
import type { RoseUsage } from "../../types";
import {
  type Conversation,
  type DisplayMessage,
  DEFAULT_WELCOME_TEXT,
  loadConversations,
  saveConversations,
  createNewConversation,
  generateConversationTitle,
  mergeConversations,
  syncConversationsFromServer,
  pushConversationsToServer,
  deleteConversationOnServer,
} from "../../utils/conversations";
import "./chat-modal.css";

export type { Conversation, DisplayMessage };

/* ------------------------------------------------------------------ */
/*  Context & Provider                                                */
/* ------------------------------------------------------------------ */

export interface RoseChatModalContextType {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  streamingPreview: string | null;
  setStreamingPreview: (text: string | null) => void;
}

const RoseChatModalContext = createContext<RoseChatModalContextType>({
  isOpen: false,
  open: () => {},
  close: () => {},
  streamingPreview: null,
  setStreamingPreview: () => {},
});

export function useRoseChatModal() {
  return useContext(RoseChatModalContext);
}

export interface RoseChatModalProviderProps {
  children: ReactNode;
  defaultOpen?: boolean;
}

export function RoseChatModalProvider({
  children,
  defaultOpen = false,
}: RoseChatModalProviderProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [streamingPreview, setStreamingPreview] = useState<string | null>(null);
  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);

  return (
    <RoseChatModalContext.Provider
      value={{ isOpen, open, close, streamingPreview, setStreamingPreview }}
    >
      {children}
    </RoseChatModalContext.Provider>
  );
}

/* ------------------------------------------------------------------ */
/*  Triggers                                                          */
/* ------------------------------------------------------------------ */

export interface RoseChatModalActionButtonProps {
  label?: string;
  icon?: ReactNode;
  className?: string;
  onClick?: () => void;
}

export function RoseChatModalActionButton({
  label = "Chat with Rose",
  icon,
  className = "",
  onClick,
}: RoseChatModalActionButtonProps) {
  const { open } = useRoseChatModal();

  const handleClick = () => {
    onClick?.();
    open();
  };

  return (
    <Button
      variant="primary"
      size="md"
      className={`m-rose-action-btn ${className}`}
      onClick={handleClick}
      icon={icon || <MessageCircle size={18} />}
    >
      {label}
    </Button>
  );
}

export interface RoseChatModalFloatingButtonProps {
  icon?: ReactNode;
  badgeText?: string;
  className?: string;
  ariaLabel?: string;
  onClick?: () => void;
}

function formatStreamingMarquee(raw: string, maxChars = 60): string {
  const plain = raw
    .replace(/\[!([a-zA-Z0-9_-]+)\]/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    .replace(/^[ \t]*>[ \t]?/gm, "")
    .replace(/^[ \t]*[-*+][ \t]+/gm, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!plain) return "";
  return plain.length > maxChars ? plain.slice(-maxChars) : plain;
}

export function RoseChatModalFloatingButton({
  icon,
  badgeText,
  className = "",
  ariaLabel = "Open Rose AI Chat",
  onClick,
}: RoseChatModalFloatingButtonProps) {
  const { open, isOpen, streamingPreview } = useRoseChatModal();

  const handleClick = () => {
    onClick?.();
    open();
  };

  return (
    <button
      type="button"
      className={`m-rose-fab ${className}`}
      onClick={handleClick}
      aria-label={ariaLabel}
    >
      {streamingPreview && !isOpen ? (
        <div
          style={{
            position: "absolute",
            bottom: "calc(100% + 10px)",
            right: 0,
            maxWidth: "280px",
            width: "max-content",
            padding: "8px 14px",
            borderRadius: "16px 16px 4px 16px",
            background: "var(--color-surface, #111116)",
            color: "var(--color-text, #fff)",
            border: "1px solid var(--color-border, #1f1f27)",
            boxShadow: "0 8px 24px rgb(0 0 0 / 45%)",
            fontSize: "0.82rem",
            lineHeight: 1.35,
            textAlign: "left",
            pointerEvents: "none",
            whiteSpace: "nowrap",
            overflow: "hidden",
          }}
        >
          {formatStreamingMarquee(streamingPreview)}
        </div>
      ) : null}
      <div className="m-rose-fab-icon" style={{ width: "100%", height: "100%", overflow: "hidden", borderRadius: "50%" }}>
        {icon || (
          <img
            src="/rose/happy.webp"
            alt="Rose"
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
            loading="lazy"
            decoding="async"
          />
        )}
      </div>
      {badgeText ? <span className="m-rose-fab-badge">{badgeText}</span> : null}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/*  Rose Chat View with Side Panel                                    */
/* ------------------------------------------------------------------ */

export interface RoseChatProps {
  variant?: "default" | "floating";
  apiBasePath?: string;
  title?: string;
  subtitle?: string;
  placeholder?: string;
  showUsage?: boolean;
  showHeader?: boolean;
  initialMessage?: string;
  defaultSidebarOpen?: boolean;
  className?: string;
  originApp?: string;
  onTurnComplete?: (result: { text: string; traces: string[]; emotion: string }) => void;
  onClose?: () => void;
}

export function RoseChat({
  variant = "default",
  apiBasePath = getRoseApiBasePath(),
  title = "Rose AI",
  subtitle = "General-purpose AI Companion",
  placeholder = "Message Rose… (type / for commands)",
  showUsage = true,
  showHeader = true,
  initialMessage = DEFAULT_WELCOME_TEXT,
  defaultSidebarOpen = false,
  className = "",
  originApp,
  onTurnComplete,
  onClose,
}: RoseChatProps) {
  const { user, session } = useAuth();
  const { setStreamingPreview } = useRoseChatModal();
  const userId = user?.id || "guest";

  const [conversationState, setConversationState] = useState<{
    conversations: Conversation[];
    activeId: string;
  }>(() => loadConversations(userId, initialMessage));

  const { conversations, activeId } = conversationState;
  const activeConv =
    conversations.find((c) => c.id === activeId) || conversations[0] || createNewConversation(initialMessage);

  const [messages, setMessages] = useState<DisplayMessage[]>(activeConv.messages);
  const [history, setHistory] = useState<ChatMessage[]>(activeConv.history);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [currentEmotion, setCurrentEmotion] = useState(activeConv.lastEmotion || "happy");
  const [traces, setTraces] = useState<string[]>([]);
  const [currentUsage, setCurrentUsage] = useState<RoseUsage | undefined>(undefined);
  const [showSlashMenu, setShowSlashMenu] = useState(false);
  const [showSidebar, setShowSidebar] = useState(defaultSidebarOpen);
  const sidebarRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isLoading) {
      setStreamingPreview(null);
      return;
    }
    const lastMsg = messages[messages.length - 1];
    if (lastMsg?.role === "model" && lastMsg.text?.trim()) {
      setStreamingPreview(lastMsg.text.trim());
    } else {
      setStreamingPreview("Thinking…");
    }
  }, [isLoading, messages, setStreamingPreview]);

  useEffect(() => {
    if (!showSidebar) return;
    const handleOutsideClick = (event: MouseEvent | TouchEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (sidebarRef.current?.contains(target)) return;
      if (target.closest(".m-rose-sidebar-toggle")) return;
      setShowSidebar(false);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
    };
  }, [showSidebar]);
  const [showSettings, setShowSettings] = useState(false);
  const [activeSlashIndex, setActiveSlashIndex] = useState(0);
  const [pendingImages, setPendingImages] = useState<ChatImageAttachment[]>([]);
  const [imageError, setImageError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const refreshUsageRef = useRef<((newUsage?: RoseUsage) => void) | null>(null);
  const handleSendMessageRef = useRef<(text: string) => Promise<void> | void>(() => {});

  // Setup Voice Mode
  const {
    isVoiceMode,
    isListening,
    isSpeaking,
    transcript,
    micStream,
    autoSpeak,
    toggleVoiceMode,
    toggleAutoSpeak,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  } = useVoiceChat({
    onFinalSpoken: (spokenText) => {
      if (spokenText && spokenText.trim()) {
        handleSendMessageRef.current(spokenText.trim());
      }
    },
  });

  const commandCategories = getAgentCommandCategories();
  const allCommands = commandCategories.flatMap((c: any) =>
    c.items.map((it: any) => ({ ...it, categoryName: c.label, cmd: c.command }))
  );

  const filteredCommands = input.startsWith("/")
    ? allCommands.filter(
        (c: any) =>
          c.cmd.toLowerCase().includes(input.toLowerCase().slice(1)) ||
          c.title.toLowerCase().includes(input.toLowerCase().slice(1))
      )
    : [];

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView?.({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, traces, scrollToBottom]);

  // Cross-device Redis sync on mount or user change
  useEffect(() => {
    const isTestEnv =
      typeof process !== "undefined" &&
      (process.env?.NODE_ENV === "test" || Boolean(process.env?.VITEST));
    if (isTestEnv) return;

    let cancelled = false;
    const localLoaded = loadConversations(userId, initialMessage);
    setConversationState(localLoaded);
    const localActive =
      localLoaded.conversations.find((c) => c.id === localLoaded.activeId) ||
      localLoaded.conversations[0];
    if (localActive) {
      setMessages(localActive.messages);
      setHistory(localActive.history);
      setCurrentEmotion(localActive.lastEmotion || "happy");
    }

    void syncConversationsFromServer(apiBasePath, userId, session?.access_token).then(
      (remoteConvs) => {
        if (cancelled || !remoteConvs || remoteConvs.length === 0) return;
        setConversationState((prev) => {
          const merged = mergeConversations(prev.conversations, remoteConvs);
          const nextActiveId = merged.some((c) => c.id === prev.activeId)
            ? prev.activeId
            : merged[0].id;
          saveConversations(userId, merged, nextActiveId);
          const nextActive = merged.find((c) => c.id === nextActiveId) || merged[0];
          if (nextActive) {
            setMessages(nextActive.messages);
            setHistory(nextActive.history);
            setCurrentEmotion(nextActive.lastEmotion || "happy");
          }
          return { conversations: merged, activeId: nextActiveId };
        });
      }
    );

    return () => {
      cancelled = true;
    };
  }, [apiBasePath, initialMessage, session?.access_token, userId]);

  // Helper to persist conversation updates
  const updateActiveConversation = useCallback(
    (updater: (prev: Conversation) => Conversation) => {
      setConversationState((prev) => {
        const nextConvs = prev.conversations.map((c) =>
          c.id === prev.activeId ? updater(c) : c
        );
        saveConversations(userId, nextConvs, prev.activeId);
        return { ...prev, conversations: nextConvs };
      });
    },
    [userId]
  );

  const handleSelectConversation = (id: string) => {
    if (id === activeId) return;
    const target = conversations.find((c) => c.id === id);
    if (!target) return;

    setConversationState((prev) => {
      saveConversations(userId, prev.conversations, id);
      return { ...prev, activeId: id };
    });

    setMessages(target.messages);
    setHistory(target.history);
    setCurrentEmotion(target.lastEmotion || "happy");
    setTraces([]);
  };

  const handleNewConversation = () => {
    const newConv = createNewConversation(initialMessage);
    setConversationState((prev) => {
      const nextConvs = [newConv, ...prev.conversations];
      saveConversations(userId, nextConvs, newConv.id);
      void pushConversationsToServer(apiBasePath, nextConvs, session?.access_token, userId);
      return { conversations: nextConvs, activeId: newConv.id };
    });

    setMessages(newConv.messages);
    setHistory(newConv.history);
    setCurrentEmotion("happy");
    setTraces([]);
  };

  const handleDeleteConversation = (id: string, e: ReactMouseEvent) => {
    e.stopPropagation();
    void deleteConversationOnServer(apiBasePath, id, session?.access_token, userId);
    setConversationState((prev) => {
      const filtered = prev.conversations.filter((c) => c.id !== id);
      const nextConvs = filtered.length > 0 ? filtered : [createNewConversation(initialMessage)];
      const nextActiveId =
        prev.activeId === id ? nextConvs[0].id : prev.activeId;

      saveConversations(userId, nextConvs, nextActiveId);

      if (prev.activeId === id) {
        const nextActive = nextConvs[0];
        setMessages(nextActive.messages);
        setHistory(nextActive.history);
        setCurrentEmotion(nextActive.lastEmotion || "happy");
        setTraces([]);
      }

      return { conversations: nextConvs, activeId: nextActiveId };
    });
  };

  const handleClearCurrentConversation = () => {
    const freshConv = createNewConversation(initialMessage);
    setMessages(freshConv.messages);
    setHistory([]);
    setCurrentEmotion("happy");
    setTraces([]);

    updateActiveConversation((prev) => ({
      ...prev,
      messages: freshConv.messages,
      history: [],
      lastEmotion: "happy",
      updatedAt: new Date().toISOString(),
    }));
  };

  const attachFiles = useCallback(async (files: FileList | File[]) => {
    const incoming = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (incoming.length === 0) {
      setImageError("Only image files (PNG, JPEG, WebP, GIF) can be attached.");
      return;
    }
    setImageError(null);
    const remainingSlots = ROSE_MAX_IMAGES_PER_MESSAGE - pendingImages.length;
    if (remainingSlots <= 0) {
      setImageError(`You can attach up to ${ROSE_MAX_IMAGES_PER_MESSAGE} photos per message.`);
      return;
    }
    const slice = incoming.slice(0, remainingSlots);
    const prepared: ChatImageAttachment[] = [];
    for (const file of slice) {
      try {
        prepared.push(await prepareImageAttachment(file));
      } catch (err) {
        setImageError(err instanceof Error ? err.message : "Could not attach photo.");
      }
    }
    if (prepared.length > 0) {
      setPendingImages((prev) => [...prev, ...prepared].slice(0, ROSE_MAX_IMAGES_PER_MESSAGE));
    }
  }, [pendingImages.length]);

  const handleSendMessage = async (
    textToSend: string,
    explicitImages?: ChatImageAttachment[],
    baseMessagesOverride?: DisplayMessage[]
  ) => {
    const text = textToSend.trim();
    const imagesToSend = explicitImages ?? pendingImages;
    if ((!text && imagesToSend.length === 0) || isLoading) return;

    setInput("");
    if (!explicitImages) {
      setPendingImages([]);
    }
    setImageError(null);
    setShowSlashMenu(false);
    setIsLoading(true);
    setTraces(["thinking"]);
    setCurrentEmotion("thinking");

    const userMsgId = `user-${Date.now()}`;
    const modelMsgId = `model-${Date.now()}`;
    const baseMessages = baseMessagesOverride ?? messages;

    const newMessages: DisplayMessage[] = [
      ...baseMessages,
      {
        id: userMsgId,
        role: "user",
        text: text || `[Attached ${imagesToSend.length} photo${imagesToSend.length > 1 ? "s" : ""}]`,
        ...(imagesToSend.length > 0
          ? { images: imagesToSend.map((img) => ({ dataUrl: img.dataUrl, name: img.name })) }
          : {}),
      },
      {
        id: modelMsgId,
        role: "model",
        text: "",
        emotion: "thinking",
        traces: ["thinking"],
      },
    ];

    setMessages(newMessages);

    // Auto-title active conversation on first user prompt if still default
    const titleSeed = text || (imagesToSend[0]?.name ? `Photo: ${imagesToSend[0].name}` : "Photo Analysis");
    updateActiveConversation((conv) => {
      const isFirstPrompt = conv.title === "New Conversation";
      return {
        ...conv,
        title: isFirstPrompt ? generateConversationTitle(titleSeed) : conv.title,
        messages: newMessages,
        updatedAt: new Date().toISOString(),
      };
    });

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      };
      if (session?.access_token) {
        headers["Authorization"] = `Bearer ${session.access_token}`;
      }
      if (user?.id) {
        headers["x-user-id"] = user.id;
      }

      const now = new Date();
      const clientDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

      const res = await fetch(`${apiBasePath}/chat`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          message: text,
          ...(imagesToSend.length > 0 ? { images: imagesToSend } : {}),
          history,
          stream: true,
          ...(originApp ? { originApp } : {}),
          clientDate,
          conversationId: activeConv.id,
          title:
            activeConv.title === "New Conversation"
              ? generateConversationTitle(titleSeed)
              : activeConv.title,
        }),
      });      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        const isQuota = res.status === 429 || errData?.error?.code === "usage_limit_exceeded";
        const actualErrorMsg =
          errData?.error?.message ||
          errData?.text ||
          errData?.message ||
          `HTTP Error ${res.status}: ${res.statusText || "Request failed"}`;

        const errText = isQuota
          ? `> [!warning] Daily Usage Limit Reached\n> You have reached your message quota for today. Your daily limit will reset at midnight (12:00 AM). <emotion>sleeping</emotion>`
          : formatErrorCallout("System Error", actualErrorMsg);

        const { cleanText, emotion } = extractEmotion(errText);
        const variant: "warning" | "error" = isQuota ? "warning" : "error";
        setCurrentEmotion(emotion || (isQuota ? "sleeping" : "sad"));
        setMessages((prev) => {
          const updated: DisplayMessage[] = prev.map((msg) =>
            msg.id === modelMsgId
              ? { ...msg, text: cleanText, emotion: emotion || (isQuota ? "sleeping" : "sad"), variant }
              : msg
          );
          updateActiveConversation((c) => ({
            ...c,
            messages: updated,
            lastEmotion: emotion || (isQuota ? "sleeping" : "sad"),
            updatedAt: new Date().toISOString(),
          }));
          return updated;
        });
        return;
      }

      const isStream =
        res.headers.get("content-type")?.includes("text/event-stream") &&
        res.body;

      if (isStream && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let accumulatedStreamText = "";
        const accumulatedTraces: string[] = ["thinking"];
        let streamFinished = false;
        let streamFlushTimer: ReturnType<typeof setTimeout> | null = null;
        const flushStreamText = () => {
          streamFlushTimer = null;
          const sanitized = sanitizeStreamingMarkdown(accumulatedStreamText);
          setStreamingPreview(sanitized || "Thinking…");
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === modelMsgId ? { ...msg, text: sanitized } : msg
            )
          );
        };
        const scheduleStreamFlush = () => {
          if (streamFlushTimer) return;
          streamFlushTimer = setTimeout(flushStreamText, 80);
        };
        const cancelStreamFlush = () => {
          if (streamFlushTimer) {
            clearTimeout(streamFlushTimer);
            streamFlushTimer = null;
          }
        };

        const processSseLine = (rawLine: string) => {
          const trimmed = rawLine.trim();
          if (!trimmed.startsWith("data:")) return;
          const dataStr = trimmed.replace(/^data:\s*/, "");
          if (!dataStr) return;

          try {
            const event = JSON.parse(dataStr);

            if (event.type === "trace" && event.trace) {
              if (!accumulatedTraces.includes(event.trace)) {
                accumulatedTraces.push(event.trace);
                setTraces([...accumulatedTraces]);
              }
              const newEmotion =
                event.emotion ||
                (event.trace.toLowerCase().includes("search") ? "researching" : "thinking");
              setCurrentEmotion(newEmotion);
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === modelMsgId
                    ? {
                        ...msg,
                        emotion: newEmotion,
                        traces: [...accumulatedTraces],
                      }
                    : msg
                )
              );
            } else if (event.type === "thinking" && typeof event.text === "string") {
              const thinkingChunk = event.text;
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === modelMsgId
                    ? {
                        ...msg,
                        thinkingText: `${(msg as { thinkingText?: string }).thinkingText || ""}${thinkingChunk}`,
                      }
                    : msg
                )
              );
            } else if (event.type === "reset") {
              cancelStreamFlush();
              accumulatedStreamText = "";
              setStreamingPreview("Thinking…");
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === modelMsgId ? { ...msg, text: "" } : msg
                )
              );
            } else if (event.type === "delta" && typeof event.text === "string") {
              accumulatedStreamText += event.text;
              scheduleStreamFlush();
            } else if (event.type === "done") {
              streamFinished = true;
              cancelStreamFlush();
              const nextHistory = event.history || [];
              setHistory(nextHistory);
              const finalEmotion = event.emotion || "happy";
              setCurrentEmotion(finalEmotion);

              const finalMsgText = event.text || accumulatedStreamText;
              const isWarn = finalMsgText.includes("[!warning]");
              const isErr = finalMsgText.includes("[!danger]") || finalMsgText.includes("[!error]");
              const variant: "normal" | "warning" | "error" = isWarn
                ? "warning"
                : isErr
                ? "error"
                : "normal";

              setMessages((prev) => {
                const updated = prev.map((msg) =>
                  msg.id === modelMsgId
                    ? {
                        ...msg,
                        text: finalMsgText,
                        emotion: finalEmotion,
                        traces: event.traces || accumulatedTraces,
                        optionsPayload: event.optionsPayload,
                        variant,
                      }
                    : msg
                );

                updateActiveConversation((c) => ({
                  ...c,
                  messages: updated,
                  history: nextHistory,
                  lastEmotion: finalEmotion,
                  updatedAt: new Date().toISOString(),
                }));

                return updated;
              });

              if (isVoiceMode && autoSpeak) {
                const toSpeak = cleanTextForSpeech(finalMsgText);
                if (toSpeak) speak(toSpeak);
              }

              if (event.usage) {
                setCurrentUsage(event.usage);
                refreshUsageRef.current?.(event.usage);
              } else {
                refreshUsageRef.current?.();
              }

              onTurnComplete?.({
                text: finalMsgText,
                traces: event.traces || accumulatedTraces,
                emotion: finalEmotion,
              });
            } else if (event.type === "error") {
              streamFinished = true;
              cancelStreamFlush();
              const errorMsg = event.message || event.text || "An unexpected error occurred.";
              const { cleanText, emotion } = extractEmotion(
                event.text || formatErrorCallout("System Error", errorMsg)
              );
              setCurrentEmotion(emotion || "sad");
              setMessages((prev) => {
                const updated: DisplayMessage[] = prev.map((msg) =>
                  msg.id === modelMsgId
                    ? { ...msg, text: cleanText, emotion: emotion || "sad", variant: "error" as const }
                    : msg
                );
                updateActiveConversation((c) => ({
                  ...c,
                  messages: updated,
                  lastEmotion: emotion || "sad",
                  updatedAt: new Date().toISOString(),
                }));
                return updated;
              });
              if (isVoiceMode && autoSpeak) {
                speak(cleanText);
              }
            }
          } catch {
            // ignore malformed SSE line
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            processSseLine(line);
          }
        }

        if (buffer.trim()) {
          for (const tailLine of buffer.split("\n\n")) {
            processSseLine(tailLine);
          }
          buffer = "";
        }

        if (!streamFinished) {
          cancelStreamFlush();
          if (accumulatedStreamText.trim()) {
            const { cleanText, emotion } = extractEmotion(
              sanitizeStreamingMarkdown(accumulatedStreamText)
            );
            const finalEmotion = emotion || "happy";
            setCurrentEmotion(finalEmotion);
            setMessages((prev) => {
              const updated = prev.map((msg) =>
                msg.id === modelMsgId
                  ? { ...msg, text: cleanText, emotion: finalEmotion, traces: [...accumulatedTraces] }
                  : msg
              );
              updateActiveConversation((c) => ({
                ...c,
                messages: updated,
                lastEmotion: finalEmotion,
                updatedAt: new Date().toISOString(),
              }));
              return updated;
            });
            onTurnComplete?.({
              text: cleanText,
              traces: accumulatedTraces,
              emotion: finalEmotion,
            });
          } else {
            const interrupted = formatErrorCallout(
              "Response Interrupted",
              "Rose's response stream ended unexpectedly before replying. Please check that the API server is running and try again."
            );
            const { cleanText, emotion } = extractEmotion(interrupted);
            setCurrentEmotion(emotion || "sad");
            setMessages((prev) => {
              const updated: DisplayMessage[] = prev.map((msg) =>
                msg.id === modelMsgId
                  ? { ...msg, text: cleanText, emotion: emotion || "sad", variant: "error" as const }
                  : msg
              );
              updateActiveConversation((c) => ({
                ...c,
                messages: updated,
                lastEmotion: emotion || "sad",
                updatedAt: new Date().toISOString(),
              }));
              return updated;
            });
          }
        }
      } else {
        const result: RunAgentResult = await res.json();
        const nextHistory = result.history || [];
        setHistory(nextHistory);
        const finalEmotion = result.emotion || "happy";
        setCurrentEmotion(finalEmotion);

        const isWarn = result.text.includes("[!warning]");
        const isErr = result.text.includes("[!danger]") || result.text.includes("[!error]");
        const variant: "normal" | "warning" | "error" = isWarn
          ? "warning"
          : isErr
          ? "error"
          : "normal";

        setMessages((prev) => {
          const updated = prev.map((msg) =>
            msg.id === modelMsgId
              ? {
                  ...msg,
                  text: result.text,
                  emotion: finalEmotion,
                  traces: result.traces,
                  optionsPayload: result.optionsPayload,
                  variant,
                }
              : msg
          );

          updateActiveConversation((c) => ({
            ...c,
            messages: updated,
            history: nextHistory,
            lastEmotion: finalEmotion,
            updatedAt: new Date().toISOString(),
          }));

          return updated;
        });

        if (isVoiceMode && autoSpeak) {
          const toSpeak = cleanTextForSpeech(result.text);
          if (toSpeak) speak(toSpeak);
        }

        if ((result as any).usage) {
          setCurrentUsage((result as any).usage);
          refreshUsageRef.current?.((result as any).usage);
        } else {
          refreshUsageRef.current?.();
        }

        onTurnComplete?.({
          text: result.text,
          traces: result.traces || [],
          emotion: finalEmotion,
        });
      }
    } catch (fetchErr: any) {
      const isTestRuntime =
        typeof process !== "undefined" &&
        (process.env?.NODE_ENV === "test" || Boolean(process.env?.VITEST));

      if (!isTestRuntime) {
        const errorMsg =
          fetchErr?.message || String(fetchErr) || "Could not reach the Rose AI API server.";
        const fallbackText = formatErrorCallout(
          "Connection Error",
          errorMsg,
          "Please verify that the API service is running and reachable, then try again."
        );
        const { cleanText, emotion } = extractEmotion(fallbackText);
        setCurrentEmotion(emotion || "sad");
        setMessages((prev) => {
          const updated: DisplayMessage[] = prev.map((msg) =>
            msg.id === modelMsgId
              ? { ...msg, text: cleanText, emotion: emotion || "sad", variant: "error" as const }
              : msg
          );
          updateActiveConversation((c) => ({
            ...c,
            messages: updated,
            lastEmotion: emotion || "sad",
            updatedAt: new Date().toISOString(),
          }));
          return updated;
        });
        if (isVoiceMode && autoSpeak) {
          speak(cleanText);
        }
        return;
      }

      // Fallback for mock/test environments only
      try {
        const result = await runAgentChat(history, text, (trace: any, emotion: any) => {
          setTraces((prev) => [...prev, trace]);
          if (emotion) {
            setCurrentEmotion(emotion);
          }
        });
        const nextHistory = result.history;
        setHistory(nextHistory);
        const finalEmotion = result.emotion || "happy";
        setCurrentEmotion(finalEmotion);
        const isWarn = result.text.includes("[!warning]");
        const isErr = result.text.includes("[!danger]") || result.text.includes("[!error]");
        const variant: "normal" | "warning" | "error" = isWarn
          ? "warning"
          : isErr
          ? "error"
          : "normal";

        setMessages((prev) => {
          const updated = prev.map((msg) =>
            msg.id === modelMsgId
              ? {
                  ...msg,
                  text: result.text,
                  emotion: finalEmotion,
                  traces: result.traces,
                  optionsPayload: result.optionsPayload,
                  variant,
                }
              : msg
          );
          updateActiveConversation((c) => ({
            ...c,
            messages: updated,
            history: nextHistory,
            lastEmotion: finalEmotion,
            updatedAt: new Date().toISOString(),
          }));
          return updated;
        });

        if (isVoiceMode && autoSpeak) {
          const toSpeak = cleanTextForSpeech(result.text);
          if (toSpeak) speak(toSpeak);
        }
      } catch (err: any) {
        const errorMsg =
          err?.message || String(err) || "An unexpected error occurred while communicating with the assistant.";
        const fallbackText = formatErrorCallout("System Error", errorMsg, "Please verify your configuration or check server logs.");
        const { cleanText, emotion } = extractEmotion(fallbackText);
        setCurrentEmotion(emotion || "sad");
        setMessages((prev) => {
          const updated: DisplayMessage[] = prev.map((msg) =>
            msg.id === modelMsgId
              ? { ...msg, text: cleanText, emotion: emotion || "sad", variant: "error" as const }
              : msg
          );
          updateActiveConversation((c) => ({
            ...c,
            messages: updated,
            lastEmotion: emotion || "sad",
            updatedAt: new Date().toISOString(),
          }));
          return updated;
        });
        if (isVoiceMode && autoSpeak) {
          speak(cleanText);
        }
      }
    } finally {
      setIsLoading(false);
      setTraces([]);
    }
  };

  const handleRetryMessage = (failedMsgIdx: number) => {
    if (isLoading) return;
    let userIdx = -1;
    for (let i = failedMsgIdx - 1; i >= 0; i--) {
      if (messages[i]?.role === "user") {
        userIdx = i;
        break;
      }
    }
    if (userIdx === -1) return;

    const prevUserMsg = messages[userIdx];
    const trimmedMessages = messages.slice(0, userIdx);

    let retryImages: ChatImageAttachment[] | undefined;
    if (prevUserMsg.images && prevUserMsg.images.length > 0) {
      retryImages = prevUserMsg.images.map((img) => {
        const match = /^data:(image\/[^;]+);base64,/i.exec(img.dataUrl);
        return {
          dataUrl: img.dataUrl,
          mimeType: match ? match[1] : "image/png",
          ...(img.name ? { name: img.name } : {}),
        };
      });
    }

    const isPhotoPlaceholder =
      Boolean(retryImages && retryImages.length > 0) &&
      /^\[Attached \d+ photos?\]$/.test(prevUserMsg.text.trim());
    const retryText = isPhotoPlaceholder ? "" : prevUserMsg.text;

    void handleSendMessage(retryText, retryImages, trimmedMessages);
  };

  useEffect(() => {
    handleSendMessageRef.current = handleSendMessage;
  });

  // Support external navbar controls via window events
  useEffect(() => {
    const onToggleSidebar = () => setShowSidebar((prev) => !prev);
    const onNewChat = () => handleNewConversation();
    const onClearChat = () => handleClearCurrentConversation();

    window.addEventListener("rose:toggle-sidebar", onToggleSidebar);
    window.addEventListener("rose:new-conversation", onNewChat);
    window.addEventListener("rose:clear-conversation", onClearChat);

    return () => {
      window.removeEventListener("rose:toggle-sidebar", onToggleSidebar);
      window.removeEventListener("rose:new-conversation", onNewChat);
      window.removeEventListener("rose:clear-conversation", onClearChat);
    };
  }, []);

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (showSlashMenu && filteredCommands.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveSlashIndex((prev) => (prev + 1) % filteredCommands.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveSlashIndex((prev) => (prev - 1 + filteredCommands.length) % filteredCommands.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        const cmd = filteredCommands[activeSlashIndex];
        setInput(cmd.promptText);
        setShowSlashMenu(false);
        textareaRef.current?.focus();
        return;
      }
      if (e.key === "Escape") {
        setShowSlashMenu(false);
        return;
      }
    }

    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage(input);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    handleSendMessage(input);
  };

  const currentAvatar = ROSE_EMOTIONS[currentEmotion] || "/rose/happy.webp";

  return (
    <div className={`m-rose-chat-container ${variant === "floating" ? "m-rose-chat-container--floating" : ""} ${className}`.trim()} data-mono="rose-chat">
      {/* Top Header */}
      {showHeader && (
      <header className="m-rose-chat-header">
        <div className="m-rose-chat-header-left">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={`m-rose-header-icon-btn m-rose-sidebar-toggle ${showSidebar ? "active" : ""}`}
            onClick={() => setShowSidebar((prev) => !prev)}
            title={showSidebar ? "Hide conversations panel" : "Show conversations panel"}
            aria-label={showSidebar ? "Hide conversations panel" : "Show conversations panel"}
            aria-expanded={showSidebar}
            icon={showSidebar ? <PanelLeftClose size={18} /> : <PanelLeft size={18} />}
          />

          <div className="m-rose-avatar-wrap">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={currentAvatar}
              alt="Rose"
              className="m-rose-avatar-img"
              onError={(e) => {
                (e.target as HTMLElement).style.display = "none";
              }}
              loading="lazy"
              decoding="async"
            />
            <div className="m-rose-status-dot" />
          </div>

          <div className="m-rose-header-meta">
            <h2 className="m-rose-header-title">{title}</h2>
            <p className="m-rose-header-subtitle">
              {isLoading ? "Rose is thinking…" : subtitle}
            </p>
          </div>
        </div>

        <div className="m-rose-header-actions">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="m-rose-header-icon-btn"
            onClick={handleNewConversation}
            title="Start new conversation"
            aria-label="Start new conversation"
            icon={<Plus size={16} />}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="m-rose-header-icon-btn"
            onClick={handleClearCurrentConversation}
            title="Reset active conversation"
            aria-label="Reset active conversation"
            icon={<RotateCcw size={16} />}
          />
          {onClose && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="m-rose-header-icon-btn"
              onClick={onClose}
              title="Close chat"
              aria-label="Close chat"
              icon={<X size={18} />}
            />
          )}
        </div>
      </header>
      )}

      {/* Main Body with Side Panel */}
      <div className="m-rose-chat-body">
        {/* Conversations Side Panel */}
        {showSidebar && (
          <aside ref={sidebarRef} className="m-rose-sidebar" aria-label="Conversation history">
            <div className="m-rose-sidebar-header">
              <div className="m-rose-sidebar-title-wrap">
                <MessageSquare size={14} className="m-rose-sidebar-icon" />
                <span className="m-rose-sidebar-title">Chats</span>
                <span className="m-rose-sidebar-count">{conversations.length}</span>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="m-rose-sidebar-new-btn"
                onClick={handleNewConversation}
                title="New Chat"
                aria-label="New Chat"
                icon={<Plus size={14} />}
              >
                New
              </Button>
            </div>

            <div className="m-rose-sidebar-list" role="list">
              {conversations.map((c) => {
                const isActive = c.id === activeId;
                const userMsgCount = c.messages.filter((m) => m.role === "user").length;
                return (
                  <div
                    key={c.id}
                    role="listitem"
                    className={`m-rose-sidebar-item ${isActive ? "active" : ""}`}
                    onClick={() => handleSelectConversation(c.id)}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleSelectConversation(c.id);
                      }
                    }}
                  >
                    <div className="m-rose-sidebar-item-content">
                      <span className="m-rose-sidebar-item-title">{c.title}</span>
                      <span className="m-rose-sidebar-item-meta">
                        {userMsgCount} {userMsgCount === 1 ? "message" : "messages"}
                      </span>
                    </div>

                    {conversations.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="m-rose-sidebar-delete-btn"
                        onClick={(e) => handleDeleteConversation(c.id, e)}
                        title="Delete chat"
                        aria-label={`Delete conversation ${c.title}`}
                        icon={<Trash2 size={13} />}
                      />
                    )}
                  </div>
                );
              })}
            </div>

            {/* Sidebar Footer with Settings Button */}
            <div className="m-rose-sidebar-footer">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="m-rose-sidebar-settings-btn"
                onClick={() => setShowSettings(true)}
                title="Open Settings"
                aria-label="Open Settings"
                icon={<Settings size={15} />}
              >
                Settings
              </Button>
            </div>
          </aside>
        )}

        {/* Rose Settings Modal */}
        <RoseSettingsModal
          isOpen={showSettings}
          onClose={() => setShowSettings(false)}
          apiBasePath={apiBasePath}
        />

        {/* Chat Main Area */}
        <div className="m-rose-chat-main">
          {/* Usage Bar */}
          {showUsage && (
            <div className="m-rose-chat-usage-strip">
              <UsageBar
                usage={currentUsage}
                apiBasePath={apiBasePath}
                onRefreshRef={refreshUsageRef}
                size="sm"
              />
            </div>
          )}

          {/* Message Feed */}
          <div className="m-rose-messages-feed" role="log" aria-live="polite">
            {messages.map((msg, idx) => {
              const isUser = msg.role === "user";
              const avatarSrc = isUser ? null : ROSE_EMOTIONS[msg.emotion || "happy"] || currentAvatar;
              const isError = msg.variant === "error" || msg.text?.includes("[!danger]") || msg.text?.includes("[!error]");
              const isWarning = msg.variant === "warning" || msg.text?.includes("[!warning]");
              const hasVisibleText = Boolean(
                msg.text && msg.text.trim() && msg.text.trim() !== "''" && msg.text.trim() !== '""'
              );
              const canRetry =
                !isUser &&
                !isLoading &&
                (isError || isWarning || !hasVisibleText) &&
                messages.slice(0, idx).some((m) => m.role === "user");
              const bubbleVariantClass = isError
                ? "m-rose-msg-bubble--error"
                : isWarning
                ? "m-rose-msg-bubble--warning"
                : "";

              return (
                <div
                  key={msg.id}
                  className={`m-rose-msg-row ${isUser ? "m-rose-msg-row--user" : "m-rose-msg-row--model"}`}
                >
                  {!isUser && (
                    <div className="m-rose-msg-avatar">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={avatarSrc!}
                        alt="Rose"
                        className="m-rose-msg-avatar-img"
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = "none";
                        }}
                        loading="lazy"
                        decoding="async"
                      />
                    </div>
                  )}

                  <div className={`m-rose-msg-bubble ${bubbleVariantClass}`.trim()}>
                    {isUser ? (
                      <>
                        {msg.images && msg.images.length > 0 ? (
                          <div className="m-rose-msg-images">
                            {msg.images.map((img, i) => (
                              <img
                                key={i}
                                src={img.dataUrl}
                                alt={img.name || `Attached photo ${i + 1}`}
                                className="m-rose-msg-img"
                              />
                            ))}
                          </div>
                        ) : null}
                        {msg.text ? <p className="m-rose-msg-user-text">{msg.text}</p> : null}
                      </>
                    ) : (
                      <>
                        {/* Traces / Thought indicators */}
                        {((msg.traces && msg.traces.length > 0) || (isLoading && idx === messages.length - 1 && traces.length > 0)) && (
                          <div className="m-rose-thinking-traces">
                            {(msg as { thinkingText?: string }).thinkingText && (
                              <details className="m-rose-thinking-stream" open>
                                <summary>Thinking</summary>
                                <pre className="m-rose-thinking-stream-body">
                                  {(msg as { thinkingText?: string }).thinkingText}
                                </pre>
                              </details>
                            )}
                            {Array.from(new Set([...(msg.traces || []), ...(idx === messages.length - 1 ? traces : [])]))
                              .filter((t) => t && t !== "thinking")
                              .map((t, tIdx) => (
                                <span
                                  key={tIdx}
                                  className={`m-rose-thinking-pill ${
                                    isLoading && idx === messages.length - 1 && t === (traces[traces.length - 1] || msg.traces?.[msg.traces.length - 1])
                                      ? "m-rose-thinking-pill--active"
                                      : ""
                                  }`.trim()}
                                >
                                  <Wrench size={10} />
                                  <span>{t}</span>
                                </span>
                              ))}
                          </div>
                        )}

                        {hasVisibleText ? (
                          <MarkdownRenderer content={msg.text} />
                        ) : isLoading && idx === messages.length - 1 ? (
                          <div className="m-rose-action-indicator">
                            <Sparkles size={14} className="m-rose-action-sparkle" />
                            <span className="m-rose-action-text">
                              {msg.traces && msg.traces.length > 0
                                ? msg.traces[msg.traces.length - 1]
                                : traces.length > 0
                                ? traces[traces.length - 1]
                                : "Thinking"}
                            </span>
                            <span className="m-rose-wave-dots" aria-hidden="true">
                              <span className="m-rose-wave-dot" style={{ animationDelay: "0s" }}>.</span>
                              <span className="m-rose-wave-dot" style={{ animationDelay: "0.2s" }}>.</span>
                              <span className="m-rose-wave-dot" style={{ animationDelay: "0.4s" }}>.</span>
                            </span>
                          </div>
                        ) : (
                          <MarkdownRenderer content={"> [!warning] No Response Received\n> The assistant turn finished without returning text. Please try again."} />
                        )}

                        {/* Option Picker interactive buttons */}
                        {msg.optionsPayload && (
                          <div className="m-rose-options-picker">
                            <div className="m-rose-options-picker-label">
                              <ListChecks size={14} />
                              <span>Select an option:</span>
                            </div>
                            <div className="m-rose-options-buttons">
                              {msg.optionsPayload.options.map((option: any, idx: number) => {
                                const label =
                                  typeof option === "string"
                                    ? option
                                    : option?.title ?? option?.label ?? option?.text ?? option?.name ?? option?.value ?? JSON.stringify(option);
                                const sendVal =
                                  typeof option === "string"
                                    ? option
                                    : option?.value ?? option?.title ?? option?.label ?? label;
                                return (
                                  <Button
                                    key={idx}
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    className="m-rose-option-btn"
                                    onClick={() => handleSendMessage(String(sendVal))}
                                  >
                                    {String(label)}
                                  </Button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {canRetry && (
                          <div className="m-rose-retry-row">
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              className="m-rose-retry-btn"
                              icon={<RotateCcw size={13} />}
                              onClick={() => handleRetryMessage(idx)}
                            >
                              Try again
                            </Button>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {isUser && (
                    <div className="m-rose-user-avatar" style={{ overflow: "hidden" }}>
                      {user?.user_metadata?.avatar_url ||
                      user?.user_metadata?.picture ||
                      user?.user_metadata?.avatar ||
                      user?.user_metadata?.photo_url ? (
                        <img
                          src={
                            user.user_metadata.avatar_url ||
                            user.user_metadata.picture ||
                            user.user_metadata.avatar ||
                            user.user_metadata.photo_url
                          }
                          alt={user?.user_metadata?.name || user?.email || "User"}
                          className="m-rose-msg-avatar-img"
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <UserIcon size={22} />
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            <div ref={messagesEndRef} />
          </div>

          {/* Input Area */}
          <div
            className={`m-rose-input-container ${isDragOver ? "m-rose-input-container--drag" : ""}`.trim()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              if (e.dataTransfer?.files?.length) {
                void attachFiles(e.dataTransfer.files);
              }
            }}
          >
            {/* Slash Menu */}
            {showSlashMenu && filteredCommands.length > 0 && (
              <div className="m-rose-slash-menu">
                <div className="m-rose-slash-header">Available Commands</div>
                <div className="m-rose-slash-list">
                  {filteredCommands.map((cmd: any, idx: number) => (
                    <button
                      key={cmd.id}
                      type="button"
                      className={`m-rose-slash-item ${idx === activeSlashIndex ? "active" : ""}`}
                      onClick={() => {
                        setInput(cmd.promptText);
                        setShowSlashMenu(false);
                        textareaRef.current?.focus();
                      }}
                    >
                      <div className="m-rose-slash-icon">
                        {cmd.cmd === "web" ? (
                          <Search size={14} />
                        ) : cmd.cmd === "picker" ? (
                          <ListChecks size={14} />
                        ) : (
                          <Wrench size={14} />
                        )}
                      </div>
                      <div className="m-rose-slash-meta">
                        <span className="m-rose-slash-title">{cmd.title}</span>
                        <span className="m-rose-slash-desc">{cmd.subtitle}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {pendingImages.length > 0 ? (
              <div className="m-rose-attachments" aria-label="Attached photos">
                <div className="m-rose-attach-thumbs">
                  {pendingImages.map((img, idx) => (
                    <div key={`${img.name}-${idx}`} className="m-rose-attach-thumb">
                      <img src={img.dataUrl} alt={img.name || `Photo ${idx + 1}`} />
                      <button
                        type="button"
                        className="m-rose-attach-remove"
                        aria-label={`Remove photo ${img.name || idx + 1}`}
                        onClick={() =>
                          setPendingImages((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <X size={11} />
                      </button>
                    </div>
                  ))}
                </div>
                <span className="m-rose-attach-cost">
                  {pendingImages.length} photo{pendingImages.length > 1 ? "s" : ""} •{" "}
                  {pendingImages.length * ROSE_PHOTO_USAGE_MULTIPLIER}x usage (
                  {pendingImages.length * ROSE_PHOTO_USAGE_MULTIPLIER} turns)
                  <Tooltip
                    variant="help"
                    content={`Each photo attached to Rose consumes ${ROSE_PHOTO_USAGE_MULTIPLIER}x usage (${ROSE_PHOTO_USAGE_MULTIPLIER} turns per photo).`}
                  />
                </span>
              </div>
            ) : null}

            {imageError ? (
              <div className="m-rose-attach-error" role="alert">
                {imageError}
              </div>
            ) : null}

            <form onSubmit={handleFormSubmit} className="m-rose-input-bar">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                aria-label="Upload photos"
                style={{ display: "none" }}
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void attachFiles(e.target.files);
                  }
                  e.target.value = "";
                }}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="m-rose-attach-btn"
                onClick={() => fileInputRef.current?.click()}
                disabled={isLoading || pendingImages.length >= ROSE_MAX_IMAGES_PER_MESSAGE}
                title={`Attach photo (${ROSE_PHOTO_USAGE_MULTIPLIER}x usage per photo)`}
                aria-label="Attach photo"
                icon={<ImagePlus size={16} />}
              />
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => {
                  const val = e.target.value;
                  setInput(val);
                  if (val.startsWith("/")) {
                    setShowSlashMenu(true);
                    setActiveSlashIndex(0);
                  } else {
                    setShowSlashMenu(false);
                  }
                }}
                onPaste={(e) => {
                  const items = Array.from(e.clipboardData?.items ?? []);
                  const imageFiles = items
                    .filter((item) => item.type.startsWith("image/"))
                    .map((item) => item.getAsFile())
                    .filter((f): f is File => Boolean(f));
                  if (imageFiles.length > 0) {
                    e.preventDefault();
                    void attachFiles(imageFiles);
                  }
                }}
                onKeyDown={handleKeyDown}
                placeholder={placeholder}
                className="m-rose-input-textarea"
                disabled={isLoading}
              />
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={(!input.trim() && pendingImages.length === 0) || isLoading}
                className="m-rose-send-btn"
                aria-label="Send message"
                icon={<Send size={16} />}
              />
              <Button
                type="button"
                variant={isVoiceMode ? "primary" : "secondary"}
                size="sm"
                className={`m-rose-voice-btn ${isVoiceMode ? "active" : ""}`}
                onClick={() => toggleVoiceMode()}
                title={isVoiceMode ? "Voice Mode active — tap to close" : "Start Voice Mode (Talk & Listen)"}
                aria-label={isVoiceMode ? "Exit Voice Mode" : "Start Voice Mode"}
                icon={isVoiceMode ? <MicOff size={16} /> : <Mic size={16} />}
              >
                <span className="m-rose-voice-btn-label">Voice</span>
              </Button>
            </form>
          </div>
        </div>
      </div>

      {/* Voice Mode Full-Screen Dimmed Overlay */}
      <RoseVoiceOverlay
        isOpen={isVoiceMode}
        onClose={() => {
          stopSpeaking();
          stopListening();
          toggleVoiceMode();
        }}
        isListening={isListening}
        isSpeaking={isSpeaking}
        transcript={transcript}
        currentEmotion={currentEmotion}
        autoSpeak={autoSpeak}
        micStream={micStream}
        onToggleAutoSpeak={toggleAutoSpeak}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Rose Chat Modal                                                   */
/* ------------------------------------------------------------------ */

export interface RoseChatModalProps extends Omit<RoseChatProps, "onClose"> {
  className?: string;
}


function sanitizeStreamingMarkdown(rawText: string): string {
  if (!rawText) return "";
  let text = rawText;

  // 1. Strip emotion tags (both complete and incomplete)
  text = text.replace(/<emotion>[\s\S]*?<\/emotion>/gi, "");
  text = text.replace(/<emotion[\s\S]*?$/gi, "");

  // 2. Hide tool action JSON blocks (both markdown fenced and raw)
  text = text.replace(/```(?:json)?[\s\S]*?(?:```|$)/gi, (block) => {
    if (block.includes('"action":') || block.includes('"action_input":')) {
      return "";
    }
    return block;
  });

  // 3. Prevent the whole response from being wrapped in a markdown code fence (```markdown ... or ```text ...)
  // Strip leading code fence so headers, callouts, and tables render immediately in real time
  text = text.replace(/^```(?:markdown|md|text)?\s*\n?/i, "");
  // Strip matching trailing closing fence if present
  text = text.replace(/\n?```\s*$/i, "");

  // 4. Strip unfinished inline markers at the very end of streaming text:
  // e.g. unfinished **bold, *italic, ==highlight, `inline code, ![alt, [!NOTE
  text = text.replace(/(?:\*\*|\*|==|`|~~|!\[[^\]]*|>\s*\[!\w*)$/, "");

  return text;
}

export function RoseChatModal({ className = "", ...chatProps }: RoseChatModalProps) {
  const { isOpen, close } = useRoseChatModal();

  useEffect(() => {
    if (!isOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };

    document.addEventListener("keydown", onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, close]);

  return (
    <div
      className={`m-rose-modal-backdrop ${className}`}
      role="dialog"
      aria-modal="true"
      aria-label="Rose AI Chat Modal"
      style={isOpen ? undefined : { display: "none" }}
      aria-hidden={!isOpen}
    >
      <div className="m-rose-modal-card">
        <RoseChat variant="floating" {...chatProps} onClose={close} />
      </div>
    </div>
  );
}

export default RoseChatModal;
