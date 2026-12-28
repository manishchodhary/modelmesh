import { useState, type FormEvent } from "react";
import { Loader2, Send, SlidersHorizontal, Trash2 } from "lucide-react";
import type {
  ChatMessage,
  FaultSimulationMode,
  ModelName,
  RequestLogEntry,
  ResilienceConfig,
} from "@shared/types/gateway";
import { buildCurlSnippet, formatDuration, sendChatRequest } from "../lib/api";
import { sanitizeClientError } from "../lib/auth";
import {
  estimateMessagesTokens,
  estimateTokens,
  formatTokenCount,
} from "../lib/tokens";
import { DarkMarkdown } from "./DarkMarkdown";
import { TraceWaterfall } from "./TraceWaterfall";
import { DarkCode } from "./DarkCode";

interface PlaygroundViewProps {
  resilience: ResilienceConfig | null;
  customModels?: Array<{ id: string; modelName: string; provider: string }>;
  onRecordTokenUsage?: (
    inputTokens: number,
    outputTokens: number,
    model: ModelName,
  ) => void;
  onRequestCompleted: (trace?: RequestLogEntry) => void;
  onOpenLog: (logId: string) => void;
}

type InspectorTab = "trace" | "response" | "request" | "curl";

interface ThreadItem extends ChatMessage {
  id: string;
  provider?: string;
  usedFallback?: boolean;
  durationMs?: number;
  errorCode?: string;
}

const SAMPLE_PROMPTS = [
  "Explain exponential backoff with jitter in two concise sentences.",
  "Compare a circuit breaker with a retry loop in three bullets.",
  "Output a minimal JSON error schema with code and message.",
];

export function PlaygroundView({
  resilience,
  customModels = [],
  onRecordTokenUsage,
  onRequestCompleted,
  onOpenLog,
}: PlaygroundViewProps) {
  const [model, setModel] = useState<ModelName>("gemini-3.5-flash-lite");
  const [faultMode, setFaultMode] = useState<FaultSimulationMode>("none");
  const [showOverrides, setShowOverrides] = useState(false);
  const [timeoutMs, setTimeoutMs] = useState("");
  const [maxAttempts, setMaxAttempts] = useState("");
  const [retryDelayMs, setRetryDelayMs] = useState("");

  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<ThreadItem[]>([]);
  const [sending, setSending] = useState(false);
  const [latestTrace, setLatestTrace] = useState<RequestLogEntry | null>(null);
  const [latestResponse, setLatestResponse] = useState<unknown>(null);
  const [latestStatus, setLatestStatus] = useState<number | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [lastQueryTokens, setLastQueryTokens] = useState<number | null>(null);
  const [tab, setTab] = useState<InspectorTab>("trace");

  const parsedTimeout = timeoutMs.trim() ? Number(timeoutMs) : undefined;
  const parsedAttempts = maxAttempts.trim() ? Number(maxAttempts) : undefined;
  const parsedDelay = retryDelayMs.trim() ? Number(retryDelayMs) : undefined;

  const consoleOptions = {
    simulatePrimaryFailure: faultMode,
    ...(parsedTimeout !== undefined && Number.isFinite(parsedTimeout)
      ? { timeoutMs: Math.min(30000, Math.max(200, Math.round(parsedTimeout))) }
      : {}),
    ...(parsedAttempts !== undefined && Number.isFinite(parsedAttempts)
      ? { maxAttempts: Math.min(5, Math.max(1, Math.round(parsedAttempts))) }
      : {}),
    ...(parsedDelay !== undefined && Number.isFinite(parsedDelay)
      ? { retryDelayMs: Math.min(5000, Math.max(0, Math.round(parsedDelay))) }
      : {}),
  };

  const previewMessages: ChatMessage[] = [
    ...messages
      .filter((m) => !m.errorCode)
      .map(({ role, content }) => ({ role, content })),
    {
      role: "user",
      content: prompt.trim() || "Describe how a circuit breaker fails fast.",
    },
  ];

  const previewPayload = {
    model,
    messages: previewMessages,
    ...(faultMode !== "none" ||
    parsedTimeout !== undefined ||
    parsedAttempts !== undefined ||
    parsedDelay !== undefined
      ? { consoleOptions }
      : {}),
  };

  const handleSubmit = async (e?: FormEvent, overrideText?: string) => {
    e?.preventDefault();
    const text = (overrideText ?? prompt).trim();
    if (!text || sending) return;

    const history: ChatMessage[] = messages
      .filter((m) => !m.errorCode)
      .map(({ role, content }) => ({ role, content }));

    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: "user", content: text },
    ]);
    if (!overrideText) setPrompt("");
    setSending(true);
    setErrorBanner(null);

    const requestMessages: ChatMessage[] = [
      ...history,
      { role: "user", content: text },
    ];
    const inputEst = estimateMessagesTokens(requestMessages);

    try {
      const result = await sendChatRequest({
        model,
        messages: requestMessages,
        consoleOptions,
      });

      setLatestStatus(result.httpStatus);
      const trace = result.data._trace;
      if (trace) setLatestTrace(trace);

      const cleanBody = { ...result.data };
      delete cleanBody._trace;
      setLatestResponse(cleanBody);

      if (result.ok && "content" in result.data) {
        const assistantContent = result.data.content;
        const assistantProvider = result.data.provider;
        const outputEst = estimateTokens(assistantContent);
        setLastQueryTokens(inputEst + outputEst);
        onRecordTokenUsage?.(inputEst, outputEst, model);
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            content: assistantContent,
            provider: assistantProvider,
            usedFallback: trace?.usedFallback,
            durationMs: trace?.durationMs,
          },
        ]);
      } else if ("error" in result.data) {
        const errorCode = result.data.error.code;
        const errorMessage = result.data.error.message;
        setLastQueryTokens(inputEst);
        onRecordTokenUsage?.(inputEst, 0, model);
        setErrorBanner(`${errorCode}: ${errorMessage}`);
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: "assistant",
            content: errorMessage,
            errorCode,
            durationMs: trace?.durationMs,
          },
        ]);
      }

      setTab("trace");
      onRequestCompleted(trace);
    } catch (err) {
      setErrorBanner(
        sanitizeClientError(
          err,
          "Unable to reach the service right now. Please try again.",
        ),
      );
      onRequestCompleted(undefined);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="ys-fade-in pt-8 pb-16 space-y-8">
      <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-[var(--line)] pb-6">
        <div>
          <div className="text-xs font-mono text-[var(--fg-muted)] mb-2">
            Playground
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#F5F2EB]">
            Dispatch &amp; Inspect
          </h1>
        </div>
        <span className="text-xs font-mono text-[var(--fg-muted)]">
          POST /api/chat
        </span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-10 items-start">

        <section className="xl:col-span-7 flex flex-col space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pb-6 border-b border-[var(--line)]">
            <div>
              <label
                htmlFor="ys-model"
                className="block text-xs font-mono text-[var(--fg-muted)] mb-2"
              >
                Model
              </label>
              <select
                id="ys-model"
                value={model}
                onChange={(e) => setModel(e.target.value as ModelName)}
                className="w-full px-3 py-2.5 text-xs font-mono bg-[#0B0B0B] border border-[var(--line-strong)] text-[#F5F2EB] focus:outline-none focus:border-[#F5F2EB]"
              >
                <option value="gemini-3.5-flash-lite">
                  gemini-3.5-flash-lite (free starter)
                </option>
                {customModels
                  .filter(
                    (m) =>
                      m.provider !== "ollama" &&
                      m.modelName.toLowerCase() !== "gemini-3.5-flash-lite",
                  )
                  .map((m) => (
                    <option key={m.id} value={m.modelName}>
                      {m.modelName} ({m.provider})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-mono text-[var(--fg-muted)] mb-2">
                Fault Simulation
              </span>
              <div className="flex items-center gap-5 pt-2.5 text-xs font-mono">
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
                    data-active={faultMode === opt.id}
                    onClick={() => setFaultMode(opt.id)}
                    className={`ys-link ${
                      faultMode === opt.id
                        ? "text-[#F5F2EB]"
                        : "text-[var(--fg-muted)] hover:text-[#F5F2EB]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setShowOverrides((v) => !v)}
              className="inline-flex items-center gap-2 text-xs font-mono text-[var(--fg-muted)] hover:text-[#F5F2EB] transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                {showOverrides ? "Hide overrides" : "Resilience overrides"}
              </span>
            </button>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setLatestTrace(null);
                  setLatestResponse(null);
                  setLatestStatus(null);
                  setErrorBanner(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--fg-muted)] hover:text-[#E53935] transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>

          {showOverrides && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-6 border-b border-[var(--line)]">
              <div>
                <label
                  htmlFor="ys-timeout"
                  className="block text-xs font-mono text-[var(--fg-muted)] mb-1.5"
                >
                  timeoutMs
                </label>
                <input
                  id="ys-timeout"
                  type="number"
                  min={200}
                  max={30000}
                  placeholder={String(resilience?.timeoutMs ?? 15000)}
                  value={timeoutMs}
                  onChange={(e) => setTimeoutMs(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#0B0B0B] border border-[var(--line-strong)] text-[#F5F2EB]"
                />
              </div>
              <div>
                <label
                  htmlFor="ys-attempts"
                  className="block text-xs font-mono text-[var(--fg-muted)] mb-1.5"
                >
                  maxAttempts
                </label>
                <input
                  id="ys-attempts"
                  type="number"
                  min={1}
                  max={5}
                  placeholder={String(resilience?.maxAttempts ?? 3)}
                  value={maxAttempts}
                  onChange={(e) => setMaxAttempts(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#0B0B0B] border border-[var(--line-strong)] text-[#F5F2EB]"
                />
              </div>
              <div>
                <label
                  htmlFor="ys-delay"
                  className="block text-xs font-mono text-[var(--fg-muted)] mb-1.5"
                >
                  retryDelayMs
                </label>
                <input
                  id="ys-delay"
                  type="number"
                  min={0}
                  max={5000}
                  placeholder={String(resilience?.retryDelayMs ?? 1000)}
                  value={retryDelayMs}
                  onChange={(e) => setRetryDelayMs(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-[#0B0B0B] border border-[var(--line-strong)] text-[#F5F2EB]"
                />
              </div>
            </div>
          )}

          <div className="min-h-[300px] max-h-[480px] overflow-y-auto space-y-6 border-y border-[var(--line)] py-6">
            {messages.length === 0 ? (
              <div className="space-y-6">
                <p className="text-sm text-[var(--fg-muted)]">
                  Send a prompt below or trigger one of these baseline checks:
                </p>
                <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
                  {SAMPLE_PROMPTS.map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      disabled={sending}
                      onClick={() => void handleSubmit(undefined, sample)}
                      className="w-full py-3.5 text-left text-sm text-[var(--fg-secondary)] hover:text-[#F5F2EB] transition-colors flex items-center justify-between gap-4 group"
                    >
                      <span className="truncate transition-transform duration-200 group-hover:translate-x-1">
                        {sample}
                      </span>
                      <Send className="w-3.5 h-3.5 text-[var(--fg-muted)] group-hover:text-[#F5F2EB] shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={
                    msg.role === "user"
                      ? "pl-8 sm:pl-16 text-right"
                      : "pr-4 border-b border-[var(--line)] pb-6 last:border-b-0"
                  }
                >
                  {msg.role === "user" ? (
                    <div className="inline-block text-left bg-[#F5F2EB] text-[#050505] px-4 py-2.5 text-sm leading-relaxed">
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    </div>
                  ) : (
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs font-mono mb-2.5">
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
                      </div>
                      {msg.errorCode ? (
                        <p className="text-sm font-mono text-[#E53935]">
                          {msg.content}
                        </p>
                      ) : (
                        <DarkMarkdown content={msg.content} />
                      )}
                    </div>
                  )}
                </div>
              ))
            )}

            {sending && (
              <div className="flex items-center gap-2 text-xs font-mono text-[var(--fg-muted)]">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F5F2EB]" />
                <span>
                  Routing {model}
                  {faultMode !== "none" ? ` · ${faultMode}` : ""}...
                </span>
              </div>
            )}
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            {errorBanner && (
              <div className="text-xs font-mono text-[#E53935]">
                {errorBanner}
              </div>
            )}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
              <textarea
                rows={2}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void handleSubmit();
                  }
                }}
                placeholder="Write a prompt and press Enter..."
                className="flex-1 resize-none px-4 py-3 text-sm bg-[#0B0B0B] border border-[var(--line-strong)] text-[#F5F2EB] placeholder:text-[var(--fg-muted)] focus:outline-none focus:border-[#F5F2EB]"
              />
              <button
                type="submit"
                disabled={sending || !prompt.trim()}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold bg-[#F5F2EB] text-[#050505] hover:bg-white transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {sending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>Send</span>
              </button>
            </div>
          </form>
        </section>

        <section className="xl:col-span-5 space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#F5F2EB]">
                Execution Trace
              </h2>
              <p className="text-xs font-mono text-[var(--fg-muted)] mt-0.5 tabular-nums">
                {latestTrace
                  ? `HTTP ${latestStatus ?? latestTrace.httpStatus} · ${formatDuration(latestTrace.durationMs)} · ${latestTrace.attempts} attempts${
                      lastQueryTokens !== null
                        ? ` · ~${formatTokenCount(lastQueryTokens)} tok`
                        : ""
                    }`
                  : "Awaiting request"}
              </p>
            </div>
            {latestTrace && (
              <button
                type="button"
                onClick={() => onOpenLog(latestTrace.id)}
                className="text-xs font-mono text-[var(--fg-secondary)] hover:text-[#F5F2EB] underline underline-offset-4 whitespace-nowrap"
              >
                Open log
              </button>
            )}
          </div>

          <div className="flex items-center gap-6 border-b border-[var(--line)] pb-3 text-xs font-mono overflow-x-auto">
            {(
              [
                { id: "trace", label: "Waterfall" },
                { id: "response", label: "Response" },
                { id: "request", label: "Request" },
                { id: "curl", label: "cURL" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                data-active={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`ys-link ${
                  tab === item.id
                    ? "text-[#F5F2EB]"
                    : "text-[var(--fg-muted)] hover:text-[#F5F2EB]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div>
            {tab === "trace" &&
              (latestTrace ? (
                <TraceWaterfall
                  steps={latestTrace.steps}
                  attemptDetails={latestTrace.attemptDetails}
                  totalDurationMs={latestTrace.durationMs}
                />
              ) : (
                <div className="py-12 border-b border-[var(--line)] text-sm text-[var(--fg-muted)]">
                  Execute a request to inspect validation, circuit checks, retry backoff, and fallback timing.
                </div>
              ))}

            {tab === "response" &&
              (latestResponse !== null ? (
                <DarkCode
                  value={latestResponse}
                  label={`RESPONSE · HTTP ${latestStatus ?? "—"}`}
                />
              ) : (
                <div className="py-12 border-b border-[var(--line)] text-sm text-[var(--fg-muted)]">
                  Response JSON will appear after execution.
                </div>
              ))}

            {tab === "request" && (
              <DarkCode value={previewPayload} label="POST /api/chat" />
            )}

            {tab === "curl" && (
              <DarkCode
                value={buildCurlSnippet(previewPayload)}
                language="bash"
                label="cURL"
              />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
