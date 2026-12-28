import { GatewayError } from "../errors/gateway.error.ts";
import type { CircuitBreakerSnapshot, CircuitState, ProviderName } from "../../../shared/types/gateway.ts";
import { RESILIENCE_CONFIG } from "../config/model.config.ts";

export interface CircuitBreakerOptions {
  failureThreshold?: number;
  cooldownMs?: number;
}

export class CircuitBreaker {
  private state: CircuitState = "CLOSED";
  private failureCount = 0;
  private openedAt: number | null = null;
  private lastError: string | null = null;
  private lastSuccessAt: number | null = null;
  private lastTransitionAt = Date.now();
  private totalCalls = 0;
  private totalFailures = 0;
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;

  constructor(
    private readonly name: ProviderName,
    options: CircuitBreakerOptions = {},
  ) {
    this.failureThreshold = options.failureThreshold ?? RESILIENCE_CONFIG.failureThreshold;
    this.cooldownMs = options.cooldownMs ?? RESILIENCE_CONFIG.cooldownMs;
  }

  getState(): CircuitState {
    if (
      this.state === "OPEN" &&
      this.openedAt !== null &&
      Date.now() - this.openedAt >= this.cooldownMs
    ) {
      return "HALF_OPEN";
    }
    return this.state;
  }

  getSnapshot(configured: boolean): CircuitBreakerSnapshot {
    const effectiveState = this.getState();
    const remainingCooldownMs =
      effectiveState === "OPEN" && this.openedAt !== null
        ? Math.max(0, this.cooldownMs - (Date.now() - this.openedAt))
        : 0;

    return {
      provider: this.name,
      state: effectiveState,
      failureCount: this.failureCount,
      failureThreshold: this.failureThreshold,
      cooldownMs: this.cooldownMs,
      openedAt: this.openedAt,
      remainingCooldownMs,
      lastError: this.lastError,
      lastSuccessAt: this.lastSuccessAt,
      lastTransitionAt: this.lastTransitionAt,
      totalCalls: this.totalCalls,
      totalFailures: this.totalFailures,
      configured,
    };
  }

  reset(): void {
    this.state = "CLOSED";
    this.failureCount = 0;
    this.openedAt = null;
    this.lastError = null;
    this.lastTransitionAt = Date.now();
  }

  trip(reason = "Manually tripped from ModelMesh console"): void {
    this.failureCount = this.failureThreshold;
    this.state = "OPEN";
    this.openedAt = Date.now();
    this.lastError = reason;
    this.lastTransitionAt = Date.now();
    this.totalFailures += 1;
  }

  async execute<T>(operation: () => Promise<T>): Promise<T> {
    if (this.state === "OPEN") {
      if (this.openedAt !== null && Date.now() - this.openedAt >= this.cooldownMs) {
        this.state = "HALF_OPEN";
        this.lastTransitionAt = Date.now();
      } else {
        throw new GatewayError(
          503,
          "CIRCUIT_OPEN",
          `Circuit breaker is OPEN for provider: ${this.name}`,
        );
      }
    }

    this.totalCalls += 1;

    try {
      const result = await operation();
      this.onSuccess();
      return result;
    } catch (error) {
      if (error instanceof GatewayError && error.statusCode < 500) {
        throw error;
      }
      const message = error instanceof Error ? error.message : "Provider request failed";
      this.onFailure(message);
      throw error;
    }
  }

  private onSuccess(): void {
    if (this.state !== "CLOSED") {
      this.lastTransitionAt = Date.now();
    }
    this.failureCount = 0;
    this.openedAt = null;
    this.state = "CLOSED";
    this.lastSuccessAt = Date.now();
  }

  private onFailure(message: string): void {
    this.failureCount += 1;
    this.totalFailures += 1;
    this.lastError = message;

    if (
      this.state === "HALF_OPEN" ||
      this.failureCount >= this.failureThreshold
    ) {
      this.state = "OPEN";
      this.openedAt = Date.now();
      this.lastTransitionAt = Date.now();
    }
  }
}

const breakers = new Map<string, CircuitBreaker>();

export function getCircuitBreaker(
  provider: ProviderName,
  userId = "global",
  options?: CircuitBreakerOptions,
): CircuitBreaker {
  const key = `${userId}:${provider}`;
  let breaker = breakers.get(key);
  if (!breaker) {
    breaker = new CircuitBreaker(provider, options);
    breakers.set(key, breaker);
  }
  return breaker;
}

export function listCircuitBreakers(userId = "global"): CircuitBreaker[] {
  getCircuitBreaker("gemini", userId);
  const prefix = `${userId}:`;
  const result: CircuitBreaker[] = [];
  for (const [key, breaker] of breakers.entries()) {
    if (key.startsWith(prefix)) {
      result.push(breaker);
    }
  }
  return result;
}
