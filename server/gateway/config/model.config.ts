export const MODEL_CONFIG = {
  "gemini-3.5-flash-lite": {
    provider: "gemini",
  },
} as const;

export type ModelName = keyof typeof MODEL_CONFIG;

export const RESILIENCE_CONFIG = {
  timeoutMs: 10_000,
  maxAttempts: 3,
  retryDelayMs: 1_000,
  failureThreshold: 3,
  cooldownMs: 30_000,
} as const;
