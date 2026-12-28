import type { ModelName, RequestLogEntry } from "@shared/types/gateway";

export interface CustomModelEntry {
  id: string;
  provider: string;
  modelName: string;
  fallbackModel: string;
  bestFor: string;
  speedCostNote: string;
  endpointNote: string;
  createdAt: string;
}

export type WorkCategory =
  | "auto"
  | "coding"
  | "chat"
  | "data"
  | "reasoning"
  | "security";

export interface RankedModelOption {
  model: ModelName;
  provider: string;
  fitScore: number;
  badge: "Best match" | "Backup";
  speedLabel: string;
  contextLabel: string;
  reason: string;
}

export interface RecommendationResult {
  detectedCategory: Exclude<WorkCategory, "auto">;
  categoryLabel: string;
  recommendedModel: ModelName;
  recommendedProvider: string;
  fallbackSuggestion: ModelName;
  why: string;
  rankedModels: RankedModelOption[];
  matchingCustom: CustomModelEntry[];
  securityItems: Array<{ id: string; title: string; detail: string }>;
  nextFunctions: Array<{ id: string; title: string; detail: string }>;
}

const CUSTOM_MODELS_KEY = "modelmesh-custom-models";
const CHECKLIST_KEY = "modelmesh-advisor-checked";

export function loadCustomModels(): CustomModelEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_MODELS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CustomModelEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomModels(models: CustomModelEntry[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CUSTOM_MODELS_KEY, JSON.stringify(models));
  } catch {

  }
}

export function loadCheckedItems(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CHECKLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
}

export function saveCheckedItems(ids: string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CHECKLIST_KEY, JSON.stringify(ids));
  } catch {

  }
}

export const WORK_CATEGORIES: Array<{ id: WorkCategory; label: string }> = [
  { id: "auto", label: "Auto detect" },
  { id: "coding", label: "Code & API" },
  { id: "security", label: "Security" },
  { id: "data", label: "JSON & Data" },
  { id: "reasoning", label: "Architecture" },
  { id: "chat", label: "Fast Chat" },
];

export function detectCategory(
  prompt: string,
  override: WorkCategory,
): Exclude<WorkCategory, "auto"> {
  if (override !== "auto") return override;
  const q = prompt.toLowerCase();
  if (
    /auth|jwt|oauth|xss|csrf|sql|inject|rate.?limit|encrypt|secret|token|security|vuln|permission|rbac|sanitiz|cors|firewall/.test(
      q,
    )
  ) {
    return "security";
  }
  if (
    /json|schema|csv|extract|parse|table|summary|classify|label|sql|database|query/.test(
      q,
    )
  ) {
    return "data";
  }
  if (
    /code|bug|error|debug|typescript|react|node|express|api|function|refactor|regex|test|endpoint|deploy|docker/.test(
      q,
    )
  ) {
    return "coding";
  }
  if (
    /design|architect|compare|tradeoff|plan|system|scale|circuit|backoff|retry|strategy|roadmap/.test(
      q,
    )
  ) {
    return "reasoning";
  }
  return "chat";
}

const CATEGORY_MAP: Record<
  Exclude<WorkCategory, "auto">,
  Omit<
    RecommendationResult,
    "detectedCategory" | "matchingCustom" | "rankedModels"
  >
> = {
  coding: {
    categoryLabel: "Code & API",
    recommendedModel: "gemini-3.5-flash-lite",
    recommendedProvider: "gemini",
    fallbackSuggestion: "",
    why: "Fast free starter model for coding and API help. Add OpenAI, Claude, or Groq in Models for extra backup routes.",
    securityItems: [
      {
        id: "sec-code-1",
        title: "Validate every request body",
        detail: "Keep strict Zod bounds on message length, array size, and allowed roles before hitting providers.",
      },
      {
        id: "sec-code-2",
        title: "Sanitize rendered code & links",
        detail: "Avoid raw HTML injection when displaying model output containing Markdown or URLs.",
      },
      {
        id: "sec-code-3",
        title: "Protect admin breaker endpoints",
        detail: "Require auth on POST /api/gateway/breakers/* so strangers cannot trip OpenAI offline.",
      },
    ],
    nextFunctions: [
      {
        id: "next-code-1",
        title: "Streaming SSE responses",
        detail: "Stream tokens live instead of waiting for full completions to feel instant.",
      },
      {
        id: "next-code-2",
        title: "Token & cost tracking per call",
        detail: "Record prompt/completion tokens so teams see spend per provider and model.",
      },
      {
        id: "next-code-3",
        title: "Automated regression evals",
        detail: "Save golden test prompts and re-run them when swapping models.",
      },
    ],
  },
  security: {
    categoryLabel: "Security & Guardrails",
    recommendedModel: "gemini-3.5-flash-lite",
    recommendedProvider: "gemini",
    fallbackSuggestion: "",
    why: "Runs security checklists on the free Gemini starter model. Add a second provider in Models for redundant defense checks.",
    securityItems: [
      {
        id: "sec-sec-1",
        title: "Redact secrets & PII in logs",
        detail: "Scrub API keys, emails, and bearer tokens before saving request payloads in memory or DB.",
      },
      {
        id: "sec-sec-2",
        title: "Per-IP & API-key rate limiting",
        detail: "Add sliding-window throttling on /chat to stop runaway cost spikes and abuse.",
      },
      {
        id: "sec-sec-3",
        title: "Prompt-injection boundary",
        detail: "Separate system instructions from untrusted user text and cap max input characters.",
      },
    ],
    nextFunctions: [
      {
        id: "next-sec-1",
        title: "Request audit trail exports",
        detail: "Export timestamped JSON/CSV logs with correlation IDs for incident review.",
      },
      {
        id: "next-sec-2",
        title: "Breaker-open webhook alerts",
        detail: "Notify Slack, Discord, or PagerDuty whenever a provider breaker flips OPEN.",
      },
      {
        id: "next-sec-3",
        title: "Role-based API keys",
        detail: "Issue scoped keys with allowed model lists and daily spend budgets.",
      },
    ],
  },
  data: {
    categoryLabel: "JSON & Extraction",
    recommendedModel: "gemini-3.5-flash-lite",
    recommendedProvider: "gemini",
    fallbackSuggestion: "",
    why: "Ultra-fast and free for classification, formatting, summaries, and repetitive structured JSON output.",
    securityItems: [
      {
        id: "sec-data-1",
        title: "Verify JSON output with schema",
        detail: "Parse and validate model output before writing to databases or triggering downstream jobs.",
      },
      {
        id: "sec-data-2",
        title: "Limit payload size",
        detail: "Enforce strict request body limits to avoid oversized prompts or slow memory pressure.",
      },
      {
        id: "sec-data-3",
        title: "Strip sensitive columns",
        detail: "Never send raw passwords, SSNs, or payment card fields into third-party AI APIs.",
      },
    ],
    nextFunctions: [
      {
        id: "next-data-1",
        title: "Semantic response caching",
        detail: "Serve repeated extraction prompts instantly from cache to cut latency and cost.",
      },
      {
        id: "next-data-2",
        title: "Batch processing queue",
        detail: "Run hundreds of rows concurrently with automatic retry backoff and progress tracking.",
      },
      {
        id: "next-data-3",
        title: "Structured schema mode",
        detail: "Pass strict JSON Schema definitions per route so responses stay type-safe.",
      },
    ],
  },
  reasoning: {
    categoryLabel: "Architecture & Planning",
    recommendedModel: "gemini-3.5-flash-lite",
    recommendedProvider: "gemini",
    fallbackSuggestion: "",
    why: "Covers initial planning and architecture on the free Gemini starter model. Add your own heavy-duty model when needed.",
    securityItems: [
      {
        id: "sec-arch-1",
        title: "Keep API keys server-side only",
        detail: "Never expose OpenAI or Gemini keys in browser bundles; always proxy through Express.",
      },
      {
        id: "sec-arch-2",
        title: "Add health & readiness probes",
        detail: "Expose separate liveness and upstream-readiness checks for container orchestration.",
      },
      {
        id: "sec-arch-3",
        title: "Encrypt persisted log storage",
        detail: "When moving off in-memory logs, enable encryption at rest and short retention windows.",
      },
    ],
    nextFunctions: [
      {
        id: "next-arch-1",
        title: "Dynamic custom provider registry",
        detail: "Load Anthropic, Groq, or self-hosted Ollama adapters cleanly from config/database.",
      },
      {
        id: "next-arch-2",
        title: "Latency-based smart routing",
        detail: "Automatically favor whichever provider has the lowest p95 response time.",
      },
      {
        id: "next-arch-3",
        title: "Shadow traffic testing",
        detail: "Mirror live prompts to a candidate model to compare quality before switching.",
      },
    ],
  },
  chat: {
    categoryLabel: "General Chat & Fast Reply",
    recommendedModel: "gemini-3.5-flash-lite",
    recommendedProvider: "gemini",
    fallbackSuggestion: "",
    why: "Snappy, free starter responses for everyday Q&A, drafting, and conversational assistants.",
    securityItems: [
      {
        id: "sec-chat-1",
        title: "Limit conversation history",
        detail: "Trim old turns so attackers cannot bloat context windows and exhaust API credits.",
      },
      {
        id: "sec-chat-2",
        title: "Restrict CORS origins",
        detail: "Allow only your real frontend domain to send requests to /api/chat in production.",
      },
      {
        id: "sec-chat-3",
        title: "Add clear error fallbacks",
        detail: "Return friendly human errors instead of leaking stack traces or internal key names.",
      },
    ],
    nextFunctions: [
      {
        id: "next-chat-1",
        title: "Persistent chat threads",
        detail: "Save conversations in a database so users can resume threads across devices.",
      },
      {
        id: "next-chat-2",
        title: "Custom system prompts",
        detail: "Let users define reusable personas or rules per workspace or model route.",
      },
      {
        id: "next-chat-3",
        title: "User feedback thumbs up/down",
        detail: "Collect quality ratings tied to each trace ID to tune fallback ordering.",
      },
    ],
  },
};

export function getAdvisorRecommendation(
  prompt: string,
  categoryOverride: WorkCategory,
  customModels: CustomModelEntry[],
  options?: { lowBudget?: boolean; turnCount?: number },
): RecommendationResult {
  const detected = detectCategory(prompt, categoryOverride);
  const base = CATEGORY_MAP[detected];
  const lowBudget = Boolean(options?.lowBudget);
  const turnCount = options?.turnCount ?? 0;

  const keywords = [
    detected,
    ...base.categoryLabel.toLowerCase().split(/\s+|&/),
  ].filter((k) => k.length > 2);

  const matchingCustom = customModels.filter((m) => {
    const hay = `${m.provider} ${m.modelName} ${m.bestFor}`.toLowerCase();
    return keywords.some((kw) => hay.includes(kw));
  });

  const longThreadNote =
    turnCount >= 6
      ? " Long thread detected — consider compact handoff soon."
      : "";

  const geminiEntry: RankedModelOption = {
    model: "gemini-3.5-flash-lite",
    provider: "gemini",
    fitScore: lowBudget
      ? 95
      : detected === "data" || detected === "chat"
        ? 96
        : 92,
    badge: "Best match",
    speedLabel: "Fastest",
    contextLabel: "Free starter",
    reason: lowBudget
      ? "Token budget is low — free lean starter option to stretch remaining tokens."
      : `Built-in free starter model for ${base.categoryLabel.toLowerCase()} and crisp replies.${longThreadNote}`,
  };

  const userEntries: RankedModelOption[] = customModels
    .filter(
      (m) =>
        m.provider !== "ollama" &&
        m.modelName.toLowerCase() !== "gemini-3.5-flash-lite",
    )
    .slice(0, 3)
    .map((m) => {
      const hay = `${m.provider} ${m.modelName} ${m.bestFor}`.toLowerCase();
      const matchesTopic = keywords.some((kw) => hay.includes(kw));
      return {
        model: m.modelName,
        provider: m.provider,
        fitScore: matchesTopic ? 90 : 82,
        badge: "Backup" as const,
        speedLabel: m.speedCostNote || "Added",
        contextLabel: m.provider,
        reason: matchesTopic
          ? `Matches ${base.categoryLabel.toLowerCase()} from your added models.`
          : m.bestFor || `Your added ${m.provider} backup model.`,
      };
    });

  const rankedModels: RankedModelOption[] = [geminiEntry, ...userEntries];
  const backupModel: ModelName = userEntries[0]?.model ?? "";

  const effectiveWhy = lowBudget
    ? "Your remaining token budget is running low, so the free Gemini starter model is recommended to stretch your session."
    : base.why;

  return {
    detectedCategory: detected,
    ...base,
    recommendedModel: "gemini-3.5-flash-lite",
    recommendedProvider: "gemini",
    fallbackSuggestion: backupModel,
    why: effectiveWhy,
    rankedModels,
    matchingCustom,
  };
}

export function describeLogPlain(log: RequestLogEntry): {
  statusLabel: string;
  headline: string;
  stepsSummary: string[];
} {
  const timeText =
    log.durationMs < 1000
      ? `${Math.round(log.durationMs)} ms`
      : `${(log.durationMs / 1000).toFixed(2)} seconds`;

  const providerCap = (name?: string) => {
    if (!name) return "a provider";
    if (name === "openai") return "OpenAI";
    if (name === "gemini") return "Gemini";
    return name;
  };

  let statusLabel = "Delivered";
  let headline = `${providerCap(log.finalProvider)} answered normally in ${timeText}.`;

  if (log.outcome === "fallback") {
    statusLabel = "Recovered via backup";
    headline = `The first model had trouble, so ${providerCap(log.finalProvider)} stepped in and answered in ${timeText}.`;
  } else if (log.outcome === "error") {
    statusLabel = "Failed";
    if (log.errorCode === "CIRCUIT_OPEN") {
      headline = `Blocked quickly to avoid waiting — the provider is temporarily paused after repeated errors.`;
    } else if (log.errorCode === "GATEWAY_TIMEOUT") {
      headline = `Took too long to respond and was safely stopped after ${timeText}.`;
    } else if (log.errorCode === "INVALID_REQUEST") {
      headline = `The message format was invalid, so it was stopped before calling any AI model.`;
    } else {
      headline = `Could not get an answer from the provider (${log.errorMessage ?? log.errorCode ?? "unknown error"}).`;
    }
  }

  const stepsSummary = log.steps.map((step) => {
    if (step.stage === "validation") {
      return step.status === "error"
        ? "Checked your message format and found an error, so nothing was sent."
        : "Checked your message format — everything looked good.";
    }
    if (step.stage === "circuit_check") {
      return step.status === "error"
        ? "Safety switch was OPEN, so the gateway skipped this provider right away."
        : "Safety switch was healthy (CLOSED), so the call was allowed through.";
    }
    if (step.stage === "retry_wait") {
      return "Paused briefly before trying again to give the provider a moment to recover.";
    }
    if (step.stage === "fallback") {
      return "Switched automatically to the backup AI model so the user still gets an answer.";
    }
    if (step.stage === "attempt") {
      return step.status === "ok"
        ? `${step.label} succeeded.`
        : `${step.label} did not go through (${step.detail}).`;
    }
    if (step.stage === "response") {
      return `Sent the finished answer back to the user in ${timeText}.`;
    }
    return `Stopped because of a problem: ${step.detail}`;
  });

  return { statusLabel, headline, stepsSummary };
}
