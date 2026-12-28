import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import gsap from "gsap";
import {
  ArrowRightLeft,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Loader2,
  Plus,
  Sparkles,
} from "lucide-react";
import type {
  ChatMessage,
  CircuitBreakerSnapshot,
  FaultSimulationMode,
  ModelName,
  RequestLogEntry,
  SavedApiKeyInfo,
  SavedUserModel,
  SupportedProviderId,
  ThreadMessageItem,
} from "@shared/types/gateway";
import { formatDuration, sendChatRequest } from "../lib/api";
import { sanitizeClientError } from "../lib/auth";
import type { WorkCategory } from "../lib/models";
import {
  buildCompactHandoffBrief,
  estimateMessagesTokens,
  estimateTokens,
  formatTokenCount,
  getAlternateModel,
  type TokenBudgetState,
} from "../lib/tokens";
import { AmbientWaveCanvas } from "./AmbientWaveCanvas";
import { AdvisorColumn, type AdvisorTab } from "./AdvisorColumn";
import { DarkMarkdown } from "./DarkMarkdown";
import { TraceWaterfall } from "./TraceWaterfall";

interface ChatHomeProps {
  resetSignal: number;
  selectedModelOverride?: { model: string; provider: SupportedProviderId; nonce: number } | null;
  loadedThread?: { id: string; model: string; messages: ThreadMessageItem[]; nonce: number } | null;
  customModels: SavedUserModel[];
  savedKeys: SavedApiKeyInfo[];
  breakers: CircuitBreakerSnapshot[];
  checkedIds: string[];
  tokenState: TokenBudgetState;
  onRecordTokenUsage: (
    inputTokens: number,
    outputTokens: number,
    model: ModelName,
  ) => void;
  onUpdateBudget: (budget: number) => void;
  onResetTokenUsage: () => void;
  onToggleCheck: (id: string) => void;
  onOpenModels: () => void;
  onOpenKeyModal: (
    provider: SupportedProviderId,
    modelName?: string,
    afterSave?: () => void,
  ) => void;
  onThreadSaved: (threadId: string) => void;
  onRequestCompleted: (trace?: RequestLogEntry) => void;
  onOpenLog: (logId: string) => void;
}

interface ThreadItem extends ChatMessage {
  id: string;
  provider?: string;
  usedFallback?: boolean;
  durationMs?: number;
  errorCode?: string;
  missingProvider?: SupportedProviderId;
  inputTokens?: number;
  outputTokens?: number;
  isHandoff?: boolean;
  trace?: RequestLogEntry;
}

interface SelectableModel {
  modelName: string;
  provider: SupportedProviderId;
  label: string;
  isCustom: boolean;
}

const BUILT_IN_OPTIONS: SelectableModel[] = [
  {
    modelName: "gemini-3.5-flash-lite",
    provider: "gemini",
    label: "gemini-3.5-flash-lite (free starter)",
    isCustom: false,
  },
];

export function ChatHome({
  resetSignal,
  selectedModelOverride,
  loadedThread,
  customModels,
  savedKeys,
  breakers,
  checkedIds,
  tokenState,
  onRecordTokenUsage,
  onUpdateBudget,
  onResetTokenUsage,
  onToggleCheck,
  onOpenModels,
  onOpenKeyModal,
  onThreadSaved,
  onRequestCompleted,
  onOpenLog,
}: ChatHomeProps) {
  const headlineRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const [model, setModel] = useState<string>("gemini-3.5-flash-lite");
  const [activeProvider, setActiveProvider] =
    useState<SupportedProviderId>("gemini");
  const [activeThreadId, setActiveThreadId] = useState<string | undefined>(
    undefined,
  );
  const [faultMode, setFaultMode] = useState<FaultSimulationMode>("none");
  const [showOptions, setShowOptions] = useState(false);

  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<ThreadItem[]>([]);
  const [sending, setSending] = useState(false);
  const [energyPulse, setEnergyPulse] = useState(0);
  const [expandedTraceId, setExpandedTraceId] = useState<string | null>(null);

  const [advisorCategory, setAdvisorCategory] = useState<WorkCategory>("auto");
  const [advisorTab, setAdvisorTab] = useState<AdvisorTab>("match");
  const [advisorOpen, setAdvisorOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1280 : false,
  );

  const allChatModels = useMemo<SelectableModel[]>(() => {
    const merged: SelectableModel[] = [...BUILT_IN_OPTIONS];
    for (const m of customModels) {
      if (m.provider === "ollama") continue;
      if (
        !merged.some(
          (item) =>
            item.modelName.toLowerCase() === m.modelName.toLowerCase() &&
            item.provider === m.provider,
        )
      ) {
        merged.push({
          modelName: m.modelName,
          provider: m.provider,
          label: `${m.modelName} (${m.provider})`,
          isCustom: true,
        });
      }
    }
    return merged;
  }, [customModels]);

  const hasKeyForProvider = (provider: SupportedProviderId): boolean => {
    const userKey = savedKeys.find((k) => k.provider === provider);
    if (userKey && !userKey.needsReentry) return true;
    const breaker = breakers.find((b) => b.provider === provider);
    if (breaker) return Boolean(breaker.configured);

    return provider === "gemini" && breakers.length === 0;
  };

  useEffect(() => {
    setMessages([]);
    setActiveThreadId(undefined);
    setPrompt("");
    setExpandedTraceId(null);
    setShowOptions(false);
    setEnergyPulse((p) => p + 1);
  }, [resetSignal]);

  useEffect(() => {
    if (!selectedModelOverride) return;
    setModel(selectedModelOverride.model);
    setActiveProvider(selectedModelOverride.provider);
    if (!hasKeyForProvider(selectedModelOverride.provider)) {
      onOpenKeyModal(selectedModelOverride.provider, selectedModelOverride.model);
    }

  }, [selectedModelOverride?.nonce]);

  useEffect(() => {
    if (!loadedThread) return;
    setActiveThreadId(loadedThread.id);
    const match = allChatModels.find((m) => m.modelName === loadedThread.model);
    if (match) {
      setModel(match.modelName);
      setActiveProvider(match.provider);
    } else {

      setModel("gemini-3.5-flash-lite");
      setActiveProvider("gemini");
    }
    setMessages(
      loadedThread.messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        provider: m.provider,
        usedFallback: m.usedFallback,
        durationMs: m.durationMs,
        errorCode: m.errorCode,
        inputTokens: m.inputTokens,
        outputTokens: m.outputTokens,
        isHandoff: m.isHandoff,
      })),
    );
    setPrompt("");
    setExpandedTraceId(null);
    setEnergyPulse((p) => p + 1);

  }, [loadedThread?.nonce]);

  useEffect(() => {
    if (messages.length > 0) return;
    const el = headlineRef.current;
    if (!el) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        el.querySelectorAll("[data-home-enter]"),
        { y: 20, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.72,
          stagger: 0.08,
          ease: "expo.out",
          clearProps: "transform",
        },
      );
    }, el);
    return () => ctx.revert();
  }, [messages.length, resetSignal]);

  useEffect(() => {
    if (messages.length > 0) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, sending]);

  const handlePickModel = (option: SelectableModel) => {
    setModel(option.modelName);
    setActiveProvider(option.provider);
    setShowOptions(false);

    if (!hasKeyForProvider(option.provider)) {
      onOpenKeyModal(option.provider, option.modelName);
    }
  };

  const dispatchMessage = async (
    text: string,
    targetModel: string,
    targetProvider: SupportedProviderId,
    options?: {
      useHandoffOnly?: boolean;
      disableFault?: boolean;
      isHandoff?: boolean;
      skipUserBubble?: boolean;
    },
  ) => {
    if (!text.trim() || sending) return;

    const cleanHistory: ChatMessage[] = messages
      .filter((m) => !m.errorCode)
      .map(({ role, content }) => ({ role, content }));

    const requestMessages: ChatMessage[] = options?.useHandoffOnly
      ? [{ role: "user", content: text }]
      : [...cleanHistory, { role: "user", content: text }];

    const inputEst = estimateMessagesTokens(requestMessages);

    if (!options?.skipUserBubble) {
      setMessages((prev) => [
        ...prev,
        {
          id: `u-${Date.now()}`,
          role: "user",
          content: text,
          isHandoff: options?.isHandoff,
        },
      ]);
    }
    setPrompt("");
    if (inputRef.current) {
      inputRef.current.style.height = "auto";
    }
    setShowOptions(false);
    setSending(true);
    setEnergyPulse((p) => p + 1);

    try {
      const result = await sendChatRequest({
        model: targetModel,
        provider: targetProvider,
        threadId: activeThreadId,
        messages: requestMessages,
        consoleOptions: {
          simulatePrimaryFailure: options?.disableFault ? "none" : faultMode,
        },
      });

      const trace = result.data._trace;
      setEnergyPulse((p) => p + 1);

      if (result.ok && "content" in result.data) {
        const content = result.data.content;
        const provider = result.data.provider;
        const nextThreadId = result.data.threadId;
        const outputEst = estimateTokens(content);
        onRecordTokenUsage(inputEst, outputEst, targetModel);

        if (nextThreadId) {
          setActiveThreadId(nextThreadId);
          onThreadSaved(nextThreadId);
        }

        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            content,
            provider,
            usedFallback: trace?.usedFallback,
            durationMs: trace?.durationMs,
            inputTokens: inputEst,
            outputTokens: outputEst,
            trace,
          },
        ]);
      } else if ("error" in result.data) {
        const errorCode = result.data.error.code;
        const errorMessage = result.data.error.message;
        const missingProvider = result.data.error.provider ?? targetProvider;
        onRecordTokenUsage(inputEst, 0, targetModel);

        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: "assistant",
            content: errorMessage,
            errorCode,
            missingProvider:
              errorCode === "MISSING_PROVIDER_KEY" ||
              errorCode === "INVALID_PROVIDER_KEY"
                ? missingProvider
                : undefined,
            durationMs: trace?.durationMs,
            inputTokens: inputEst,
            outputTokens: 0,
            trace,
          },
        ]);

        if (
          errorCode === "MISSING_PROVIDER_KEY" ||
          errorCode === "INVALID_PROVIDER_KEY"
        ) {
          onOpenKeyModal(missingProvider, targetModel, () => {
            void dispatchMessage(text, targetModel, targetProvider, {
              ...options,
              skipUserBubble: true,
            });
          });
        }
      }

      onRequestCompleted(trace);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          content: sanitizeClientError(
            err,
            "Unable to reach the service right now. Please try again.",
          ),
          errorCode: "NETWORK_ERROR",
        },
      ]);
      onRequestCompleted(undefined);
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = async (e?: FormEvent) => {
    e?.preventDefault();
    const text = prompt.trim();
    if (!text) return;

    if (!hasKeyForProvider(activeProvider)) {
      onOpenKeyModal(activeProvider, model, () => {
        void dispatchMessage(text, model, activeProvider);
      });
      return;
    }

    await dispatchMessage(text, model, activeProvider);
  };

  const handleFailoverWithContext = (targetModel: ModelName, brief: string) => {
    const matched = allChatModels.find((m) => m.modelName === targetModel);
    const nextProvider: SupportedProviderId =
      matched?.provider ?? "gemini";
    setModel(targetModel);
    setActiveProvider(nextProvider);
    setFaultMode("none");
    void dispatchMessage(brief, targetModel, nextProvider, {
      useHandoffOnly: true,
      disableFault: true,
      isHandoff: true,
    });
  };

  const validConversation: ChatMessage[] = messages
    .filter((m) => !m.errorCode)
    .map(({ role, content }) => ({ role, content }));

  const isEmpty = messages.length === 0;
  const recentUserContext = validConversation
    .filter((m) => m.role === "user")
    .slice(-3)
    .map((m) => m.content)
    .join(" ");
  const advisorPrompt = `${prompt.trim()} ${recentUserContext}`.trim();

  const remaining = Math.max(0, tokenState.budget - tokenState.usedTotal);
  const lastTotal = tokenState.lastInput + tokenState.lastOutput;
  const usedPct = Math.min(
    100,
    tokenState.budget > 0
      ? Math.round((tokenState.usedTotal / tokenState.budget) * 100)
      : 0,
  );
  const lowBudget = remaining / Math.max(1, tokenState.budget) < 0.2;
  const draftTokens = prompt.trim() ? estimateTokens(prompt) : 0;
  const activeHasKey = hasKeyForProvider(activeProvider);

  const composer = (
    <div className="relative w-full max-w-[720px] mx-auto space-y-2.5">
      {showOptions && (
        <div className="absolute left-0 bottom-full mb-2.5 w-full max-w-sm bg-[#0D0D0D]/95 backdrop-blur-xl border border-[var(--line-strong)] rounded-2xl p-4 space-y-4 shadow-2xl z-20 max-h-[60vh] overflow-y-auto">
          <div>
            <div className="flex items-center justify-between text-[11px] font-mono text-[var(--fg-muted)] mb-2">
              <span>Available models ({allChatModels.length})</span>
              <button
                type="button"
                onClick={() => {
                  setShowOptions(false);
                  onOpenModels();
                }}
                className="text-[#F5F2EB] hover:opacity-80 underline underline-offset-4"
              >
                Add more
              </button>
            </div>
            <div className="grid grid-cols-1 gap-1">
              {allChatModels.map((opt) => {
                const ready = hasKeyForProvider(opt.provider);
                const selected =
                  model === opt.modelName && activeProvider === opt.provider;
                return (
                  <button
                    key={`${opt.provider}:${opt.modelName}`}
                    type="button"
                    onClick={() => handlePickModel(opt)}
                    className={`w-full text-left px-3 py-2 rounded-lg text-xs font-mono transition-colors flex items-center justify-between gap-2 ${
                      selected
                        ? "bg-white/10 text-[#F5F2EB]"
                        : "text-[var(--fg-muted)] hover:bg-white/5 hover:text-[#F5F2EB]"
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                    <span
                      className={`text-[10px] shrink-0 ${
                        ready ? "text-[#8FD694]" : "text-[var(--fg-muted)]"
                      }`}
                    >
                      {ready ? "Ready" : "Add key"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--line)]">
            <div className="text-[11px] font-mono text-[var(--fg-muted)] mb-2">
              Fault simulation (primary)
            </div>
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: "none", label: "None" },
                  { id: "PROVIDER_ERROR", label: "502 Err" },
                  { id: "GATEWAY_TIMEOUT", label: "Timeout" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFaultMode(opt.id)}
                  className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-mono transition-colors whitespace-nowrap ${
                    faultMode === opt.id
                      ? "bg-[#F5F2EB] text-[#050505] font-semibold"
                      : "bg-white/5 text-[var(--fg-muted)] hover:text-[#F5F2EB]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex items-end gap-2 bg-[#121212]/80 backdrop-blur-xl border border-white/15 focus-within:border-white/30 rounded-[28px] px-3 py-2.5 shadow-[0_18px_60px_rgba(0,0,0,0.65)] transition-colors"
      >
        <button
          type="button"
          onClick={() => setShowOptions((v) => !v)}
          aria-label="Choose model and fault simulation"
          title="Choose model"
          className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors shrink-0 ${
            showOptions || faultMode !== "none"
              ? "bg-white/15 text-[#F5F2EB]"
              : "text-[var(--fg-secondary)] hover:bg-white/10 hover:text-[#F5F2EB]"
          }`}
        >
          <Plus
            className={`w-4 h-4 transition-transform duration-200 ${
              showOptions ? "rotate-45" : ""
            }`}
          />
        </button>

        <textarea
          ref={inputRef}
          rows={1}
          value={prompt}
          onChange={(e) => {
            setPrompt(e.target.value);
            e.target.style.height = "auto";
            e.target.style.height = `${Math.min(180, e.target.scrollHeight)}px`;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void handleSubmit();
            }
          }}
          placeholder={
            activeHasKey
              ? `Ask ${model}`
              : `Ask ${model} (will prompt for your ${activeProvider} key)`
          }
          className="flex-1 bg-transparent text-sm sm:text-[15px] text-[#F5F2EB] placeholder:text-[var(--fg-muted)] resize-none py-1.5 px-1.5 focus:outline-none max-h-[180px] leading-relaxed"
        />

        <div className="flex items-center gap-2 shrink-0 pr-0.5">
          {!activeHasKey && (
            <button
              type="button"
              onClick={() => onOpenKeyModal(activeProvider, model)}
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-mono text-[#E53935] hover:bg-white/8 transition-colors whitespace-nowrap"
            >
              <KeyRound className="w-3 h-3" />
              <span>Add key</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowOptions((v) => !v)}
            className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-mono text-[var(--fg-muted)] hover:text-[#F5F2EB] hover:bg-white/8 transition-colors whitespace-nowrap max-w-[160px]"
          >
            <span className="truncate">{model}</span>
            {faultMode !== "none" && (
              <span className="text-[#E53935]">
                · {faultMode === "PROVIDER_ERROR" ? "502" : "timeout"}
              </span>
            )}
          </button>

          <button
            type="submit"
            disabled={sending || !prompt.trim()}
            aria-label="Send message"
            className="w-9 h-9 rounded-full bg-[#F5F2EB] text-[#050505] hover:bg-white disabled:opacity-30 flex items-center justify-center transition-all shrink-0"
          >
            {sending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ArrowUp className="w-4 h-4" />
            )}
          </button>
        </div>
      </form>

      <button
        type="button"
        onClick={() => {
          setAdvisorTab("handoff");
          setAdvisorOpen(true);
        }}
        className="w-full px-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] font-mono text-[var(--fg-muted)] hover:text-[#F5F2EB] transition-colors"
      >
        <span className="tabular-nums">
          Last query:{" "}
          <span className="text-[var(--fg-secondary)]">
            ~{formatTokenCount(lastTotal)} tok
          </span>
          {draftTokens > 0 && (
            <span className="text-[var(--fg-muted)]">
              {" "}
              · Draft ~{formatTokenCount(draftTokens)}
            </span>
          )}
        </span>

        <span className="flex items-center gap-2.5 tabular-nums">
          <span
            className={
              lowBudget ? "text-[#E53935]" : "text-[var(--fg-secondary)]"
            }
          >
            ~{formatTokenCount(remaining)} / {formatTokenCount(tokenState.budget)}{" "}
            left
          </span>
          <span className="w-16 h-[2px] bg-white/10 overflow-hidden inline-block align-middle">
            <span
              className={`block h-full transition-all duration-300 ${
                lowBudget ? "bg-[#E53935]" : "bg-[#F5F2EB]"
              }`}
              style={{ width: `${usedPct}%` }}
            />
          </span>
        </span>
      </button>
    </div>
  );

  return (
    <div className="flex-1 flex min-h-screen w-full overflow-hidden bg-[#050505] relative">
      <div className="relative flex-1 min-w-0 flex flex-col min-h-screen overflow-hidden bg-[#050505]">
        <AmbientWaveCanvas energyPulse={energyPulse} isActive={sending} />

        {!advisorOpen && (
          <button
            type="button"
            onClick={() => setAdvisorOpen(true)}
            className="fixed top-3.5 right-5 z-30 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0D0D0D]/80 backdrop-blur-md border border-[var(--line)] text-xs font-mono text-[var(--fg-secondary)] hover:text-[#F5F2EB] hover:border-[var(--line-strong)] transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Suggestions</span>
          </button>
        )}

        {isEmpty ? (
          <div
            ref={headlineRef}
            className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 sm:px-8 pb-16"
          >
            <h1
              data-home-enter
              className="text-2xl sm:text-4xl font-semibold tracking-[-0.03em] text-[#F5F2EB] text-center mb-8"
            >
              What&apos;s on the agenda today?
            </h1>
            <div data-home-enter className="w-full">
              {composer}
            </div>
          </div>
        ) : (
          <>
            <div className="relative z-10 flex-1 overflow-y-auto px-5 sm:px-8 pt-10 pb-8">
              <div className="max-w-[740px] mx-auto space-y-8">
                {messages.map((msg) => {
                  const alternateModel = getAlternateModel(
                    model,
                    allChatModels.map((m) => m.modelName),
                  );
                  return (
                    <div
                      key={msg.id}
                      className={
                        msg.role === "user"
                          ? "flex justify-end"
                          : "flex flex-col items-start"
                      }
                    >
                      {msg.role === "user" ? (
                        <div className="max-w-[82%] bg-white/10 backdrop-blur-sm text-[#F5F2EB] rounded-2xl px-4 py-2.5 text-sm leading-relaxed">
                          {msg.isHandoff && (
                            <div className="text-[10px] font-mono text-[#8FD694] mb-1">
                              Compact context handoff
                            </div>
                          )}
                          <p className="whitespace-pre-wrap">{msg.content}</p>
                        </div>
                      ) : (
                        <div className="w-full space-y-3">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono">
                            <span
                              className={
                                msg.errorCode
                                  ? "text-[#E53935]"
                                  : msg.usedFallback
                                    ? "text-[#F5F2EB]"
                                    : "text-[#8FD694]"
                              }
                            >
                              {msg.errorCode
                                ? msg.errorCode
                                : (msg.provider ?? "assistant").toUpperCase()}
                            </span>
                            {msg.usedFallback && (
                              <span className="text-[var(--fg-muted)]">
                                · fallback
                              </span>
                            )}
                            {msg.durationMs !== undefined && (
                              <span className="text-[var(--fg-muted)] tabular-nums">
                                · {formatDuration(msg.durationMs)}
                              </span>
                            )}
                            {msg.inputTokens !== undefined && (
                              <span className="text-[var(--fg-muted)] tabular-nums">
                                · ~
                                {formatTokenCount(
                                  msg.inputTokens + (msg.outputTokens ?? 0),
                                )}{" "}
                                tok
                              </span>
                            )}
                            {msg.trace && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedTraceId((curr) =>
                                    curr === msg.id ? null : msg.id,
                                  )
                                }
                                className="inline-flex items-center gap-1 text-[var(--fg-muted)] hover:text-[#F5F2EB] transition-colors ml-1"
                              >
                                <span>Trace</span>
                                {expandedTraceId === msg.id ? (
                                  <ChevronUp className="w-3 h-3" />
                                ) : (
                                  <ChevronDown className="w-3 h-3" />
                                )}
                              </button>
                            )}
                            {msg.trace && (
                              <button
                                type="button"
                                onClick={() => onOpenLog(msg.trace!.id)}
                                className="text-[var(--fg-muted)] hover:text-[#F5F2EB] underline underline-offset-4"
                              >
                                Log
                              </button>
                            )}
                            {msg.missingProvider && (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenKeyModal(msg.missingProvider!, model)
                                }
                                className="inline-flex items-center gap-1 text-[#F5F2EB] underline underline-offset-4 hover:opacity-80 ml-1"
                              >
                                <KeyRound className="w-3 h-3" />
                                <span>Add {msg.missingProvider} key</span>
                              </button>
                            )}
                            {msg.errorCode && !msg.missingProvider && alternateModel && (
                              <button
                                type="button"
                                disabled={sending}
                                onClick={() => {
                                  const handoff = buildCompactHandoffBrief(
                                    validConversation,
                                    alternateModel,
                                    "failover",
                                  );
                                  handleFailoverWithContext(
                                    alternateModel,
                                    handoff.brief,
                                  );
                                }}
                                className="inline-flex items-center gap-1 text-[#F5F2EB] underline underline-offset-4 hover:opacity-80 disabled:opacity-40 ml-1"
                              >
                                <ArrowRightLeft className="w-3 h-3" />
                                <span>
                                  Retry on {alternateModel} with context
                                </span>
                              </button>
                            )}
                            {msg.errorCode && !msg.missingProvider && !alternateModel && (
                              <button
                                type="button"
                                onClick={onOpenModels}
                                className="inline-flex items-center gap-1 text-[#F5F2EB] underline underline-offset-4 hover:opacity-80 ml-1"
                              >
                                <span>Add backup model</span>
                              </button>
                            )}
                          </div>

                          {msg.errorCode ? (
                            <p className="text-sm font-mono text-[#E53935]">
                              {msg.content}
                            </p>
                          ) : (
                            <DarkMarkdown content={msg.content} />
                          )}

                          {expandedTraceId === msg.id && msg.trace && (
                            <div className="pt-3 mt-2 bg-[#090909]/85 backdrop-blur-md p-4 border border-[var(--line)]">
                              <TraceWaterfall
                                steps={msg.trace.steps}
                                attemptDetails={msg.trace.attemptDetails}
                                totalDurationMs={msg.trace.durationMs}
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {sending && (
                  <div className="flex items-center gap-2 text-xs font-mono text-[var(--fg-muted)]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F5F2EB]" />
                    <span>
                      Routing through {model}
                      {faultMode !== "none" ? ` · ${faultMode}` : ""}...
                    </span>
                  </div>
                )}

                <div ref={bottomRef} />
              </div>
            </div>

            <div className="relative z-10 px-5 sm:px-8 pb-5 pt-2">
              {composer}
            </div>
          </>
        )}
      </div>

      {advisorOpen && (
        <div className="hidden xl:block h-screen sticky top-0 z-20 shrink-0">
          <AdvisorColumn
            prompt={advisorPrompt}
            conversation={validConversation}
            activeModel={model}
            onSelectModel={(m) => {
              const found = allChatModels.find((item) => item.modelName === m);
              if (found) handlePickModel(found);
              else setModel(m);
            }}
            onFailoverWithContext={handleFailoverWithContext}
            category={advisorCategory}
            onChangeCategory={setAdvisorCategory}
            activeTab={advisorTab}
            onChangeTab={setAdvisorTab}
            tokenState={tokenState}
            onUpdateBudget={onUpdateBudget}
            onResetTokenUsage={onResetTokenUsage}
            customModels={customModels}
            checkedIds={checkedIds}
            onToggleCheck={onToggleCheck}
            onClose={() => setAdvisorOpen(false)}
            onOpenModels={onOpenModels}
            sending={sending}
          />
        </div>
      )}

      {advisorOpen && (
        <div
          className="fixed inset-0 z-40 flex justify-end xl:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Suggestions drawer"
        >
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
            onClick={() => setAdvisorOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full w-full max-w-[340px]">
            <AdvisorColumn
              prompt={advisorPrompt}
              conversation={validConversation}
              activeModel={model}
              onSelectModel={(m) => {
                const found = allChatModels.find(
                  (item) => item.modelName === m,
                );
                if (found) handlePickModel(found);
                else setModel(m);
              }}
              onFailoverWithContext={handleFailoverWithContext}
              category={advisorCategory}
              onChangeCategory={setAdvisorCategory}
              activeTab={advisorTab}
              onChangeTab={setAdvisorTab}
              tokenState={tokenState}
              onUpdateBudget={onUpdateBudget}
              onResetTokenUsage={onResetTokenUsage}
              customModels={customModels}
              checkedIds={checkedIds}
              onToggleCheck={onToggleCheck}
              onClose={() => setAdvisorOpen(false)}
              onOpenModels={onOpenModels}
              sending={sending}
            />
          </div>
        </div>
      )}
    </div>
  );
}
