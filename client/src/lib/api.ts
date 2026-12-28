import type {
  ChatMessage,
  ChatResponse,
  ChatThreadDetail,
  ChatThreadSummary,
  FaultSimulationMode,
  GatewayStatusResponse,
  ModelName,
  ProviderName,
  RequestLogEntry,
  SavedApiKeyInfo,
  SavedUserModel,
  SupportedProviderId,
} from "@shared/types/gateway";
import {
  authFetch,
  getFriendlyErrorMessage,
  safeParseJson,
} from "./auth";

async function parseOrThrow<T>(res: Response, fallback: string): Promise<T> {
  const data = await safeParseJson<T>(res);
  if (!res.ok || data === null) {
    throw new Error(getFriendlyErrorMessage(res, data, fallback));
  }
  return data;
}

export async function fetchGatewayStatus(): Promise<GatewayStatusResponse> {
  const res = await authFetch("/api/gateway/status");
  return parseOrThrow<GatewayStatusResponse>(
    res,
    "Unable to load gateway status right now.",
  );
}

export async function fetchRequestLogs(): Promise<RequestLogEntry[]> {
  const res = await authFetch("/api/gateway/logs");
  const data = await parseOrThrow<{ logs: RequestLogEntry[] }>(
    res,
    "Unable to load request logs right now.",
  );
  return data.logs ?? [];
}

export async function clearAllRequestLogs(): Promise<void> {
  const res = await authFetch("/api/gateway/logs", { method: "DELETE" });
  if (!res.ok) {
    const body = await safeParseJson(res);
    throw new Error(
      getFriendlyErrorMessage(res, body, "Unable to clear logs right now."),
    );
  }
}

export async function resetCircuitBreaker(
  provider: ProviderName,
): Promise<GatewayStatusResponse> {
  const res = await authFetch(`/api/gateway/breakers/${provider}/reset`, {
    method: "POST",
  });
  return parseOrThrow<GatewayStatusResponse>(
    res,
    `Unable to reset ${provider} breaker right now.`,
  );
}

export async function tripCircuitBreaker(
  provider: ProviderName,
): Promise<GatewayStatusResponse> {
  const res = await authFetch(`/api/gateway/breakers/${provider}/trip`, {
    method: "POST",
  });
  return parseOrThrow<GatewayStatusResponse>(
    res,
    `Unable to pause ${provider} breaker right now.`,
  );
}

export interface SendChatPayload {
  model: ModelName;
  provider?: SupportedProviderId;
  threadId?: string;
  messages: ChatMessage[];
  consoleOptions?: {
    simulatePrimaryFailure?: FaultSimulationMode;
    timeoutMs?: number;
    maxAttempts?: number;
    retryDelayMs?: number;
  };
}

export type SendChatResult = {
  httpStatus: number;
  ok: boolean;
  data: (
    | ChatResponse
    | {
        error: {
          code: string;
          message: string;
          provider?: SupportedProviderId;
          details?: unknown;
        };
      }
  ) & { _trace?: RequestLogEntry };
};

export async function sendChatRequest(
  payload: SendChatPayload,
): Promise<SendChatResult> {
  const res = await authFetch("/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-modelmesh-trace": "true",
    },
    body: JSON.stringify(payload),
  });
  const parsed = await safeParseJson<SendChatResult["data"]>(res);
  if (!parsed) {
    return {
      httpStatus: res.status,
      ok: false,
      data: {
        error: {
          code:
            res.status === 429
              ? "RATE_LIMITED"
              : res.status >= 500
                ? "INTERNAL_SERVER_ERROR"
                : "REQUEST_FAILED",
          message: getFriendlyErrorMessage(
            res,
            null,
            "Unable to send message right now. Please try again.",
          ),
        },
      },
    };
  }
  if (!res.ok && "error" in parsed && parsed.error) {
    parsed.error.message = getFriendlyErrorMessage(
      res,
      parsed,
      "Unable to send message right now. Please try again.",
    );
  }
  return {
    httpStatus: res.status,
    ok: res.ok,
    data: parsed,
  };
}

export async function fetchSavedApiKeys(): Promise<SavedApiKeyInfo[]> {
  const res = await authFetch("/api/keys");
  const data = await parseOrThrow<{ keys: SavedApiKeyInfo[] }>(
    res,
    "Unable to load saved keys right now.",
  );
  return data.keys ?? [];
}

export async function saveProviderApiKey(
  provider: SupportedProviderId,
  apiKey: string,
  label?: string,
): Promise<SavedApiKeyInfo> {
  const res = await authFetch(`/api/keys/${provider}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ apiKey, label }),
  });
  const data = await safeParseJson<{
    key?: SavedApiKeyInfo;
    error?: { message?: string };
  }>(res);
  if (!res.ok || !data?.key) {
    throw new Error(
      getFriendlyErrorMessage(res, data, "Could not save API key."),
    );
  }
  return data.key;
}

export async function deleteProviderApiKey(
  provider: SupportedProviderId,
): Promise<void> {
  const res = await authFetch(`/api/keys/${provider}`, { method: "DELETE" });
  if (!res.ok) {
    const body = await safeParseJson(res);
    throw new Error(
      getFriendlyErrorMessage(res, body, "Could not delete API key."),
    );
  }
}

export async function fetchUserModels(): Promise<SavedUserModel[]> {
  const res = await authFetch("/api/models");
  const data = await parseOrThrow<{ models: SavedUserModel[] }>(
    res,
    "Unable to load saved models right now.",
  );
  return data.models ?? [];
}

export async function createUserModel(
  entry: Omit<SavedUserModel, "id" | "createdAt">,
): Promise<SavedUserModel> {
  const res = await authFetch("/api/models", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(entry),
  });
  const data = await safeParseJson<{
    model?: SavedUserModel;
    error?: { message?: string };
  }>(res);
  if (!res.ok || !data?.model) {
    throw new Error(
      getFriendlyErrorMessage(res, data, "Could not save model."),
    );
  }
  return data.model;
}

export async function removeUserModel(id: string): Promise<void> {
  const res = await authFetch(`/api/models/${id}`, { method: "DELETE" });
  if (!res.ok) {
    const body = await safeParseJson(res);
    throw new Error(
      getFriendlyErrorMessage(res, body, "Could not remove model."),
    );
  }
}

export async function fetchChatThreads(): Promise<ChatThreadSummary[]> {
  const res = await authFetch("/api/chats");
  const data = await parseOrThrow<{ threads: ChatThreadSummary[] }>(
    res,
    "Unable to load chat history right now.",
  );
  return data.threads ?? [];
}

export async function fetchChatThread(id: string): Promise<ChatThreadDetail> {
  const res = await authFetch(`/api/chats/${id}`);
  const data = await parseOrThrow<{ thread: ChatThreadDetail }>(
    res,
    "Unable to open chat thread right now.",
  );
  return data.thread;
}

export async function deleteChatThread(id: string): Promise<void> {
  const res = await authFetch(`/api/chats/${id}`, { method: "DELETE" });
  if (!res.ok) {
    const body = await safeParseJson(res);
    throw new Error(
      getFriendlyErrorMessage(res, body, "Could not delete chat thread."),
    );
  }
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function formatUptime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export function formatRelativeTime(epochMs: number | null): string {
  if (!epochMs) return "Never";
  const diffSec = Math.max(0, Math.floor((Date.now() - epochMs) / 1000));
  if (diffSec < 5) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr}h ago`;
}

export function buildCurlSnippet(payload: Record<string, unknown>): string {
  const origin =
    typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
  const body = JSON.stringify(payload, null, 2);
  return `curl -X POST ${origin}/api/chat \\\n  -H "Content-Type: application/json" \\\n  -H "Authorization: Bearer <YOUR_JWT>" \\\n  -d '${body}'`;
}
