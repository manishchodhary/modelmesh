import type { ChatMessage, ModelName } from "@shared/types/gateway";

export interface TokenBudgetState {
  budget: number;
  usedTotal: number;
  lastInput: number;
  lastOutput: number;
  lastModel: ModelName | null;
}

const TOKEN_STORAGE_KEY = "modelmesh-token-budget";
export const DEFAULT_TOKEN_BUDGET = 50000;

export const DEFAULT_TOKEN_STATE: TokenBudgetState = {
  budget: DEFAULT_TOKEN_BUDGET,
  usedTotal: 0,
  lastInput: 0,
  lastOutput: 0,
  lastModel: null,
};

export function estimateTokens(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  const wordCount = clean.split(/\s+/).length;
  const charEstimate = Math.ceil(clean.length / 4);
  return Math.max(1, Math.round((charEstimate + wordCount * 1.25) / 2));
}

export function estimateMessagesTokens(messages: ChatMessage[]): number {
  if (messages.length === 0) return 0;

  return messages.reduce(
    (sum, msg) => sum + 4 + estimateTokens(msg.content),
    0,
  );
}

export function loadTokenBudgetState(): TokenBudgetState {
  if (typeof window === "undefined") return DEFAULT_TOKEN_STATE;
  try {
    const raw = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return DEFAULT_TOKEN_STATE;
    const parsed = JSON.parse(raw) as Partial<TokenBudgetState>;
    const budget =
      typeof parsed.budget === "number" &&
      Number.isFinite(parsed.budget) &&
      parsed.budget >= 500
        ? Math.round(parsed.budget)
        : DEFAULT_TOKEN_BUDGET;
    return {
      budget,
      usedTotal:
        typeof parsed.usedTotal === "number" && parsed.usedTotal >= 0
          ? Math.round(parsed.usedTotal)
          : 0,
      lastInput:
        typeof parsed.lastInput === "number" && parsed.lastInput >= 0
          ? Math.round(parsed.lastInput)
          : 0,
      lastOutput:
        typeof parsed.lastOutput === "number" && parsed.lastOutput >= 0
          ? Math.round(parsed.lastOutput)
          : 0,
      lastModel:
        typeof parsed.lastModel === "string" && parsed.lastModel.trim()
          ? parsed.lastModel.trim()
          : null,
    };
  } catch {
    return DEFAULT_TOKEN_STATE;
  }
}

export function saveTokenBudgetState(state: TokenBudgetState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(state));
  } catch {

  }
}

export function formatTokenCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${(n / 1000).toFixed(1)}k`;
  return n.toLocaleString();
}

export function getAlternateModel(
  current: ModelName,
  availableModels: ModelName[] = ["gemini-3.5-flash-lite"],
): ModelName | null {
  const unique = Array.from(new Set(availableModels.filter(Boolean)));
  return unique.find((m) => m !== current) ?? null;
}

function truncateLine(text: string, maxLen: number): string {
  const singleLine = text.replace(/\s+/g, " ").trim();
  if (singleLine.length <= maxLen) return singleLine;
  return `${singleLine.slice(0, maxLen - 1).trimEnd()}…`;
}

export interface CompactHandoffResult {
  brief: string;
  originalTokens: number;
  briefTokens: number;
  savedTokens: number;
  messageCount: number;
}

export function buildCompactHandoffBrief(
  messages: ChatMessage[],
  targetModelLabel: string,
  reason: "failover" | "budget" | "manual" = "manual",
): CompactHandoffResult {
  const originalTokens = estimateMessagesTokens(messages);

  if (messages.length === 0) {
    const emptyBrief =
      "No conversation history yet. Start chatting and a compact handoff summary will build here automatically.";
    return {
      brief: emptyBrief,
      originalTokens: 0,
      briefTokens: 0,
      savedTokens: 0,
      messageCount: 0,
    };
  }

  const userTurns = messages.filter((m) => m.role === "user");
  const assistantTurns = messages.filter((m) => m.role === "assistant");
  const firstUser = userTurns[0];
  const recentUsers = userTurns.slice(-3);
  const lastAssistant = assistantTurns[assistantTurns.length - 1];

  const reasonLine =
    reason === "failover"
      ? "Reason: Previous provider failed; continue seamlessly without repeating answered basics."
      : reason === "budget"
        ? "Reason: Token budget running low; keep answers concise and build on this summary."
        : "Reason: Manual handoff to continue this chat on a new model.";

  const lines: string[] = [
    `[CONTEXT HANDOFF → ${targetModelLabel}]`,
    reasonLine,
    `Turns preserved: ${messages.length} total (${userTurns.length} user, ${assistantTurns.length} assistant)`,
  ];

  if (firstUser) {
    lines.push(`Main goal: ${truncateLine(firstUser.content, 220)}`);
  }

  if (recentUsers.length > 0) {
    lines.push("Recent user points:");
    recentUsers.forEach((turn, idx) => {
      lines.push(`- ${idx + 1}. ${truncateLine(turn.content, 180)}`);
    });
  }

  if (lastAssistant) {
    lines.push(
      `Latest reply summary: ${truncateLine(lastAssistant.content, 260)}`,
    );
  }

  lines.push("Instruction: Continue directly from the latest user point above.");

  const brief = lines.join("\n");
  const briefTokens = estimateTokens(brief);

  return {
    brief,
    originalTokens,
    briefTokens,
    savedTokens: Math.max(0, originalTokens - briefTokens),
    messageCount: messages.length,
  };
}
