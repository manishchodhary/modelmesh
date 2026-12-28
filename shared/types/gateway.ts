export type BuiltInModelName = "gemini-3.5-flash-lite";
export type ModelName = string;
export type BuiltInProviderName = "openai" | "gemini";
export type ProviderName = BuiltInProviderName;
export type SupportedProviderId =
  | "openai"
  | "gemini"
  | "anthropic"
  | "groq"
  | "mistral"
  | "deepseek"
  | "ollama";

export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";
export type FaultSimulationMode = "none" | "PROVIDER_ERROR" | "GATEWAY_TIMEOUT";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatResponse {
  provider: string;
  content: string;
  threadId?: string;
}

export interface TraceAttempt {
  provider: string;
  model: string;
  attempt: number;
  durationMs: number;
  status: "ok" | "error";
  errorCode?: string;
  errorMessage?: string;
}

export interface TraceStep {
  id: string;
  stage:
    | "validation"
    | "circuit_check"
    | "attempt"
    | "retry_wait"
    | "fallback"
    | "response"
    | "error";
  label: string;
  detail: string;
  status: "ok" | "warn" | "error" | "info";
  timestampMs: number;
  durationMs?: number;
}

export interface RequestLogEntry {
  id: string;
  userId?: string;
  timestamp: string;
  requestedModel: string;
  finalModel?: string;
  finalProvider?: string;
  usedFallback: boolean;
  attempts: number;
  durationMs: number;
  httpStatus: number;
  outcome: "success" | "fallback" | "error";
  errorCode?: string;
  errorMessage?: string;
  simulatedFault?: FaultSimulationMode;
  requestBody: {
    model: string;
    messages: ChatMessage[];
  };
  responseBody:
    | ChatResponse
    | {
        error: {
          code: string;
          message: string;
          provider?: string;
          details?: unknown;
        };
      };
  attemptDetails: TraceAttempt[];
  steps: TraceStep[];
}

export interface CircuitBreakerSnapshot {
  provider: ProviderName;
  state: CircuitState;
  failureCount: number;
  failureThreshold: number;
  cooldownMs: number;
  openedAt: number | null;
  remainingCooldownMs: number;
  lastError: string | null;
  lastSuccessAt: number | null;
  lastTransitionAt: number;
  totalCalls: number;
  totalFailures: number;
  configured: boolean;
}

export interface ModelConfigEntry {
  model: BuiltInModelName;
  provider: ProviderName;
  fallbackModel?: BuiltInModelName;
  fallbackProvider?: ProviderName;
}

export interface ResilienceConfig {
  timeoutMs: number;
  maxAttempts: number;
  retryDelayMs: number;
  failureThreshold: number;
  cooldownMs: number;
}

export interface GatewayStatusResponse {
  status: "ok";
  service: "ai-gateway";
  uptimeMs: number;
  resilience: ResilienceConfig;
  models: ModelConfigEntry[];
  breakers: CircuitBreakerSnapshot[];
  summary: {
    totalRequests: number;
    successCount: number;
    fallbackCount: number;
    errorCount: number;
    avgLatencyMs: number;
    openBreakers: number;
  };
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface AuthSessionResponse {
  accessToken: string;
  expiresInSec: number;
  user: AuthUser;
}

export interface SavedApiKeyInfo {
  provider: SupportedProviderId;
  maskedPreview: string;
  label: string;
  updatedAt: string;
  needsReentry?: boolean;
}

export interface SavedUserModel {
  id: string;
  provider: SupportedProviderId;
  modelName: string;
  fallbackModel: string;
  bestFor: string;
  speedCostNote: string;
  endpointNote: string;
  createdAt: string;
}

export interface ThreadMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  provider?: string;
  usedFallback?: boolean;
  durationMs?: number;
  errorCode?: string;
  inputTokens?: number;
  outputTokens?: number;
  isHandoff?: boolean;
  traceId?: string;
  createdAt: string;
}

export interface ChatThreadSummary {
  id: string;
  title: string;
  model: string;
  messageCount: number;
  updatedAt: string;
  createdAt: string;
}

export interface ChatThreadDetail extends ChatThreadSummary {
  messages: ThreadMessageItem[];
}
