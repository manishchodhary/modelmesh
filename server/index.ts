import "dotenv/config";
import express, { type Request, type Response } from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { z } from "zod";
import { createServer as createViteServer } from "vite";
import {
  MODEL_CONFIG,
  RESILIENCE_CONFIG,
  type ModelName as BuiltInModelKey,
} from "./gateway/config/model.config.ts";
import { isProviderConfigured } from "./gateway/registry/provider.registry.ts";
import { generateWithUserKey } from "./gateway/providers/multi-provider.ts";
import { GatewayError } from "./gateway/errors/gateway.error.ts";
import { withRetry } from "./gateway/utils/retry.ts";
import { withTimeout } from "./gateway/utils/timeout.ts";
import {
  getCircuitBreaker,
  listCircuitBreakers,
} from "./gateway/utils/circuit-breaker.ts";
import {
  addRequestLog,
  clearRequestLogs,
  getLogSummary,
  getRequestLogs,
} from "./gateway/store/request-log.ts";
import {
  appendToUserThread,
  findUserModelByName,
  getDecryptedUserApiKey,
  listUserApiKeys,
} from "./store/app-store.ts";
import { requireAuth } from "./middleware/auth.ts";
import {
  AppError,
  apiHandler,
  apiNotFoundHandler,
  errorMiddleware,
  sanitizeUserMessage,
  validateRequest,
} from "./middleware/api-handler.ts";
import { ensureDatabaseSchema } from "./db/prisma.ts";
import { createRateLimiter } from "./middleware/rate-limit.ts";
import { authRouter } from "./routes/auth.routes.ts";
import { userDataRouter } from "./routes/user-data.routes.ts";
import type {
  FaultSimulationMode,
  GatewayStatusResponse,
  ModelConfigEntry,
  ProviderName,
  RequestLogEntry,
  SupportedProviderId,
  ThreadMessageItem,
  TraceAttempt,
  TraceStep,
} from "../shared/types/gateway.ts";

const startedAt = Date.now();
const builtInModelKeys = Object.keys(MODEL_CONFIG) as BuiltInModelKey[];

const chatLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 60,
  keyPrefix: "chat",
});

const chatRequestSchema = z.object({
  model: z.string().trim().min(1).max(120),
  threadId: z.string().uuid().optional(),
  provider: z
    .enum([
      "openai",
      "gemini",
      "anthropic",
      "groq",
      "mistral",
      "deepseek",
      "ollama",
    ])
    .optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(32_000),
      }),
    )
    .min(1)
    .max(100),
  consoleOptions: z
    .object({
      simulatePrimaryFailure: z
        .enum(["none", "PROVIDER_ERROR", "GATEWAY_TIMEOUT"])
        .optional(),
      timeoutMs: z.number().int().min(200).max(30_000).optional(),
      maxAttempts: z.number().int().min(1).max(5).optional(),
      retryDelayMs: z.number().int().min(0).max(5_000).optional(),
    })
    .optional(),
});

function buildModelsList(): ModelConfigEntry[] {
  return builtInModelKeys.map((model) => {
    const config = MODEL_CONFIG[model] as {
      provider: ProviderName;
      fallbackModel?: BuiltInModelKey;
    };
    const fallbackModel = config.fallbackModel;
    return {
      model,
      provider: config.provider,
      fallbackModel,
      fallbackProvider: fallbackModel
        ? MODEL_CONFIG[fallbackModel].provider
        : undefined,
    };
  });
}

async function buildStatusPayload(userId?: string): Promise<GatewayStatusResponse> {
  const userKeys = userId ? await listUserApiKeys(userId) : [];
  const breakers = listCircuitBreakers(userId)
    .map((breaker) => {
      const providerName = breaker.getSnapshot(false).provider;
      const userHasKey = userKeys.some(
        (k) => k.provider === providerName && !k.needsReentry,
      );
      const configured =
        providerName === "gemini"
          ? userHasKey || isProviderConfigured("gemini")
          : userHasKey;
      return breaker.getSnapshot(configured);
    })
    .filter(
      (b) =>
        b.provider === "gemini" ||
        b.configured ||
        b.totalCalls > 0 ||
        b.state !== "CLOSED",
    );
  const logSummary = getLogSummary(userId);
  return {
    status: "ok",
    service: "ai-gateway",
    uptimeMs: Date.now() - startedAt,
    resilience: { ...RESILIENCE_CONFIG },
    models: buildModelsList(),
    breakers,
    summary: {
      ...logSummary,
      openBreakers: breakers.filter((b) => b.state === "OPEN").length,
    },
  };
}

function extractErrorInfo(error: unknown): {
  code: string;
  message: string;
  statusCode: number;
  provider?: string;
} {
  if (error instanceof GatewayError || error instanceof AppError) {
    return {
      code: error.code,
      message: sanitizeUserMessage(error.message),
      statusCode: error.statusCode,
    };
  }
  console.error("Gateway issue:", error instanceof Error ? error.name : "unknown");
  return {
    code: "INTERNAL_SERVER_ERROR",
    message: "Internal server error",
    statusCode: 500,
  };
}

function isBuiltInModel(model: string): model is BuiltInModelKey {
  return builtInModelKeys.includes(model as BuiltInModelKey);
}

async function resolveModelTarget(
  userId: string,
  modelName: string,
  providerHint?: SupportedProviderId,
): Promise<{
  provider: SupportedProviderId;
  fallbackModel?: string;
}> {
  if (isBuiltInModel(modelName)) {
    const cfg = MODEL_CONFIG[modelName] as {
      provider: SupportedProviderId;
      fallbackModel?: string;
    };
    return {
      provider: cfg.provider,
      fallbackModel: cfg.fallbackModel,
    };
  }

  const saved = await findUserModelByName(userId, modelName);
  if (saved) {
    return {
      provider: saved.provider,
      fallbackModel: saved.fallbackModel || undefined,
    };
  }

  if (providerHint) {
    return { provider: providerHint };
  }

  const lower = modelName.toLowerCase();
  if (lower.startsWith("gpt-") || lower.startsWith("o1") || lower.startsWith("o3") || lower.startsWith("o4")) {
    return { provider: "openai" };
  }
  if (lower.startsWith("gemini-")) {
    return { provider: "gemini" };
  }
  if (lower.startsWith("claude-")) {
    return { provider: "anthropic" };
  }
  if (lower.startsWith("llama") || lower.startsWith("mixtral")) {
    return { provider: "groq" };
  }
  if (lower.startsWith("mistral") || lower.startsWith("codestral")) {
    return { provider: "mistral" };
  }
  if (lower.startsWith("deepseek")) {
    return { provider: "deepseek" };
  }
  throw new GatewayError(
    400,
    "UNKNOWN_MODEL",
    `Model "${modelName}" is not configured yet. Add it from the Models page first.`,
  );
}

const FREE_TIER_WINDOW_MS = 60_000;
const FREE_TIER_MAX_PER_MIN = 15;
const freeTierUsage = new Map<string, number[]>();

function enforceFreeTierQuota(userId: string): void {
  const now = Date.now();
  const cutoff = now - FREE_TIER_WINDOW_MS;
  const recent = (freeTierUsage.get(userId) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= FREE_TIER_MAX_PER_MIN) {
    throw new GatewayError(
      429,
      "FREE_TIER_RATE_LIMITED",
      "Free starter Gemini limit reached (15 requests/min). Wait a moment or add your own Gemini API key.",
    );
  }
  recent.push(now);
  freeTierUsage.set(userId, recent);
  if (freeTierUsage.size > 500) {
    for (const [k, v] of freeTierUsage.entries()) {
      if (v.length === 0 || v[v.length - 1] <= cutoff) {
        freeTierUsage.delete(k);
      }
    }
  }
}

async function resolveApiKeyForProvider(
  userId: string,
  provider: SupportedProviderId,
  consumeQuota = true,
): Promise<{ apiKey: string; source: "user" | "env" }> {
  const userKey = await getDecryptedUserApiKey(userId, provider);
  if (userKey.key) {
    return { apiKey: userKey.key, source: "user" };
  }
  if (userKey.needsReentry) {
    throw new GatewayError(
      401,
      "MISSING_PROVIDER_KEY",
      `Please re-enter your ${provider} API key to continue after the server restart.`,
    );
  }

  if (provider === "gemini" && process.env.GEMINI_API_KEY?.trim()) {
    if (consumeQuota) {
      enforceFreeTierQuota(userId);
    }
    return { apiKey: process.env.GEMINI_API_KEY.trim(), source: "env" };
  }

  throw new GatewayError(
    401,
    "MISSING_PROVIDER_KEY",
    `Add your own ${provider} API key to chat with this model.`,
  );
}

async function handleChatRequest(
  req: Request,
  res: Response,
  includeTraceHeader: boolean,
) {
  const userId = req.user!.id;
  const reqStarted = Date.now();
  const requestId = crypto.randomUUID();
  const steps: TraceStep[] = [];
  const attemptDetails: TraceAttempt[] = [];
  const pushStep = (
    stage: TraceStep["stage"],
    label: string,
    detail: string,
    status: TraceStep["status"],
    durationMs?: number,
  ) => {
    steps.push({
      id: `${stage}-${steps.length + 1}`,
      stage,
      label,
      detail,
      status,
      timestampMs: Date.now() - reqStarted,
      durationMs,
    });
  };

  const parsed = chatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    const errorBody = {
      error: {
        code: "INVALID_REQUEST",
        message: "The request contains invalid data",
        details: parsed.error.flatten(),
      },
    };
    pushStep(
      "validation",
      "Schema validation failed",
      "Zod rejected request payload",
      "error",
    );
    const logEntry: RequestLogEntry = {
      id: requestId,
      userId,
      timestamp: new Date().toISOString(),
      requestedModel:
        typeof req.body?.model === "string" ? req.body.model : "unknown",
      usedFallback: false,
      attempts: 0,
      durationMs: Date.now() - reqStarted,
      httpStatus: 400,
      outcome: "error",
      errorCode: "INVALID_REQUEST",
      errorMessage: errorBody.error.message,
      requestBody: {
        model: typeof req.body?.model === "string" ? req.body.model : "unknown",
        messages: Array.isArray(req.body?.messages) ? req.body.messages : [],
      },
      responseBody: errorBody,
      attemptDetails,
      steps,
    };
    addRequestLog(logEntry);
    return res
      .status(400)
      .json(includeTraceHeader ? { ...errorBody, _trace: logEntry } : errorBody);
  }

  const { model, messages, consoleOptions, threadId, provider: providerHint } =
    parsed.data;
  const simulateFault: FaultSimulationMode =
    consoleOptions?.simulatePrimaryFailure ?? "none";
  const effectiveTimeoutMs =
    consoleOptions?.timeoutMs ??
    (simulateFault === "GATEWAY_TIMEOUT" ? 900 : RESILIENCE_CONFIG.timeoutMs);
  const effectiveMaxAttempts =
    consoleOptions?.maxAttempts ?? RESILIENCE_CONFIG.maxAttempts;
  const effectiveRetryDelayMs =
    consoleOptions?.retryDelayMs ??
    (simulateFault !== "none" ? 300 : RESILIENCE_CONFIG.retryDelayMs);

  pushStep(
    "validation",
    "Request validated",
    `Model ${model} with ${messages.length} message${messages.length === 1 ? "" : "s"}`,
    "ok",
  );

  let usedFallback = false;
  let finalModel = model;
  let primaryProvider: SupportedProviderId | undefined;

  const runTargetModel = async (
    targetModel: string,
    targetProvider: SupportedProviderId,
    isPrimary: boolean,
  ) => {
    const keyInfo = await resolveApiKeyForProvider(userId, targetProvider);
    const hasBreaker =
      targetProvider === "openai" || targetProvider === "gemini";

    const executeAttemptLoop = () =>
      withRetry(
        async (attempt) => {
          const attemptStart = Date.now();
          try {
            const callPromise =
              isPrimary && simulateFault === "PROVIDER_ERROR"
                ? Promise.reject(
                    new GatewayError(
                      502,
                      "PROVIDER_ERROR",
                      `Simulated ${targetProvider} upstream 502 error`,
                    ),
                  )
                : isPrimary && simulateFault === "GATEWAY_TIMEOUT"
                  ? new Promise<never>(() => {

                    })
                  : generateWithUserKey({
                      provider: targetProvider,
                      model: targetModel,
                      messages,
                      apiKey: keyInfo.apiKey,
                    });

            const result = await withTimeout(callPromise, effectiveTimeoutMs);
            const attemptMs = Date.now() - attemptStart;
            attemptDetails.push({
              provider: targetProvider,
              model: targetModel,
              attempt,
              durationMs: attemptMs,
              status: "ok",
            });
            pushStep(
              "attempt",
              `${targetProvider} attempt ${attempt}/${effectiveMaxAttempts}`,
              `${targetModel} responded in ${attemptMs} ms (${keyInfo.source === "user" ? "your key" : "server key"})`,
              "ok",
              attemptMs,
            );
            return result;
          } catch (error) {
            const attemptMs = Date.now() - attemptStart;
            const info = extractErrorInfo(error);
            attemptDetails.push({
              provider: targetProvider,
              model: targetModel,
              attempt,
              durationMs: attemptMs,
              status: "error",
              errorCode: info.code,
              errorMessage: info.message,
            });
            pushStep(
              "attempt",
              `${targetProvider} attempt ${attempt}/${effectiveMaxAttempts} failed`,
              `${info.code}: ${info.message}`,
              "error",
              attemptMs,
            );
            throw error;
          }
        },
        effectiveMaxAttempts,
        effectiveRetryDelayMs,
        (attempt, _error, nextDelayMs) => {
          if (nextDelayMs !== null) {
            pushStep(
              "retry_wait",
              `Retry backoff after attempt ${attempt}`,
              `Waiting ${nextDelayMs} ms before next attempt`,
              "warn",
              nextDelayMs,
            );
          }
        },
        (error) =>
          !(error instanceof GatewayError) || error.statusCode >= 500,
      );

    if (hasBreaker) {
      const breaker = getCircuitBreaker(targetProvider as ProviderName, userId);
      const preState = breaker.getState();
      pushStep(
        "circuit_check",
        `Circuit breaker (${targetProvider})`,
        preState === "OPEN"
          ? `State OPEN — failing fast with 503 CIRCUIT_OPEN`
          : `State ${preState} — permitting execution`,
        preState === "OPEN"
          ? "error"
          : preState === "HALF_OPEN"
            ? "warn"
            : "ok",
      );
      return breaker.execute(executeAttemptLoop);
    }

    pushStep(
      "circuit_check",
      `Direct route (${targetProvider})`,
      `Using your encrypted ${targetProvider} key`,
      "ok",
    );
    return executeAttemptLoop();
  };

  try {
    const resolved = await resolveModelTarget(userId, model, providerHint);
    primaryProvider = resolved.provider;

    let response;
    try {
      response = await runTargetModel(model, resolved.provider, true);
    } catch (error) {
      const fallbackModel = resolved.fallbackModel;
      if (!fallbackModel) {
        throw error;
      }

      if (
        !(error instanceof GatewayError) ||
        ![
          "PROVIDER_ERROR",
          "GATEWAY_TIMEOUT",
          "CIRCUIT_OPEN",
          "MISSING_PROVIDER_KEY",
        ].includes(error.code)
      ) {
        throw error;
      }

      const fallbackResolved = await resolveModelTarget(userId, fallbackModel);

      try {
        await resolveApiKeyForProvider(
          userId,
          fallbackResolved.provider,
          false,
        );
      } catch {

        throw error;
      }

      usedFallback = true;
      finalModel = fallbackModel;
      pushStep(
        "fallback",
        "Fallback route triggered",
        `Primary ${model} failed (${error.code}); switching to ${fallbackModel}`,
        "warn",
      );
      response = await runTargetModel(
        fallbackModel,
        fallbackResolved.provider,
        false,
      );
    }

    const totalMs = Date.now() - reqStarted;
    pushStep(
      "response",
      "Normalized response returned",
      `Provider ${response.provider} completed in ${totalMs} ms`,
      "ok",
      totalMs,
    );

    const lastUserMessage = [...messages]
      .reverse()
      .find((m) => m.role === "user");
    const nowIso = new Date().toISOString();
    const toAppend: ThreadMessageItem[] = [];
    if (lastUserMessage) {
      toAppend.push({
        id: `u-${crypto.randomUUID()}`,
        role: "user",
        content: lastUserMessage.content,
        createdAt: nowIso,
      });
    }
    toAppend.push({
      id: `a-${crypto.randomUUID()}`,
      role: "assistant",
      content: response.content,
      provider: response.provider,
      usedFallback,
      durationMs: totalMs,
      traceId: requestId,
      createdAt: nowIso,
    });

    const savedThread = await appendToUserThread({
      userId,
      threadId,
      model: finalModel,
      newMessages: toAppend,
    });

    const logEntry: RequestLogEntry = {
      id: requestId,
      userId,
      timestamp: nowIso,
      requestedModel: model,
      finalModel,
      finalProvider: response.provider as ProviderName,
      usedFallback,
      attempts: attemptDetails.length,
      durationMs: totalMs,
      httpStatus: 200,
      outcome: usedFallback ? "fallback" : "success",
      simulatedFault: simulateFault !== "none" ? simulateFault : undefined,
      requestBody: { model, messages },
      responseBody: { ...response, threadId: savedThread.id },
      attemptDetails,
      steps,
    };
    addRequestLog(logEntry);

    return res.status(200).json(
      includeTraceHeader
        ? { ...response, threadId: savedThread.id, _trace: logEntry }
        : { ...response, threadId: savedThread.id },
    );
  } catch (error) {
    const info = extractErrorInfo(error);
    const totalMs = Date.now() - reqStarted;
    const errorBody = {
      error: {
        code: info.code,
        message: info.message,
        ...(primaryProvider ? { provider: primaryProvider } : {}),
      },
    };
    pushStep(
      "error",
      `Request failed (${info.statusCode} ${info.code})`,
      info.message,
      "error",
      totalMs,
    );

    const logEntry: RequestLogEntry = {
      id: requestId,
      userId,
      timestamp: new Date().toISOString(),
      requestedModel: model,
      usedFallback,
      attempts: attemptDetails.length,
      durationMs: totalMs,
      httpStatus: info.statusCode,
      outcome: "error",
      errorCode: info.code,
      errorMessage: info.message,
      simulatedFault: simulateFault !== "none" ? simulateFault : undefined,
      requestBody: { model, messages },
      responseBody: errorBody,
      attemptDetails,
      steps,
    };
    addRequestLog(logEntry);

    return res
      .status(info.statusCode)
      .json(includeTraceHeader ? { ...errorBody, _trace: logEntry } : errorBody);
  }
}

function buildAllowedOrigins(): Set<string> {
  const allowed = new Set<string>();
  const raw = (process.env.CORS_ORIGINS ?? "").split(",");
  if (process.env.APP_URL?.trim()) {
    raw.push(process.env.APP_URL);
  }
  for (const entry of raw) {
    const cleaned = entry.trim().replace(/\/+$/, "").toLowerCase();
    if (cleaned) allowed.add(cleaned);
  }
  if (process.env.NODE_ENV !== "production") {
    allowed.add("http://localhost:5173");
    allowed.add("http://127.0.0.1:5173");
    allowed.add("http://localhost:3000");
    allowed.add("http://127.0.0.1:3000");
  }
  return allowed;
}

async function startServer() {

  try {
    await ensureDatabaseSchema();
  } catch {

  }

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  const allowedOrigins = buildAllowedOrigins();

  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=()",
    );
    res.setHeader("X-DNS-Prefetch-Control", "off");
    if (req.path.startsWith("/api") || req.path === "/chat") {
      res.setHeader("Cache-Control", "no-store");
    }

    const origin = req.header("origin");
    if (origin) {
      const normalized = origin.trim().replace(/\/+$/, "").toLowerCase();
      const requestHost = (
        req.header("x-forwarded-host") ||
        req.header("host") ||
        ""
      )
        .split(",")[0]
        .trim()
        .toLowerCase();
      let isSameHost = false;
      try {
        isSameHost = Boolean(
          requestHost && new URL(normalized).host.toLowerCase() === requestHost,
        );
      } catch {
        isSameHost = false;
      }

      if (isSameHost || allowedOrigins.has(normalized)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader(
          "Access-Control-Allow-Methods",
          "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        );
        res.setHeader(
          "Access-Control-Allow-Headers",
          "Content-Type, Authorization, X-Requested-With, X-ModelMesh-Trace",
        );
        res.setHeader("Access-Control-Max-Age", "86400");
        res.setHeader("Vary", "Origin");
        if (req.method === "OPTIONS") {
          res.status(204).end();
          return;
        }
      } else if (req.method === "OPTIONS") {
        res.status(403).json({
          error: {
            code: "CORS_ORIGIN_REJECTED",
            message: "Origin not allowed by CORS policy.",
          },
        });
        return;
      }
    }

    next();
  });

  app.use(express.json({ limit: "1mb" }));

  app.get(["/health", "/api/health"], (_req, res) => {
    res.json({
      status: "ok",
      service: "ai-gateway",
      uptimeMs: Date.now() - startedAt,
    });
  });

  app.use("/api/auth", authRouter);

  app.use("/api", userDataRouter);

  app.post("/chat", requireAuth, chatLimiter, (req, res) => {
    const includeTrace = req.header("x-modelmesh-trace") === "true";
    void handleChatRequest(req, res, includeTrace);
  });

  app.post("/api/chat", requireAuth, chatLimiter, (req, res) => {
    const includeTrace = req.header("x-modelmesh-trace") !== "false";
    void handleChatRequest(req, res, includeTrace);
  });

  const breakerProviderParamsSchema = z.object({
    provider: z.enum(["openai", "gemini"], {
      message: "Choose a valid breaker provider.",
    }),
  });

  app.get(
    "/api/gateway/status",
    requireAuth,
    apiHandler(async (req, res) => {
      res.json(await buildStatusPayload(req.user!.id));
    }),
  );

  app.post(
    "/api/gateway/breakers/:provider/reset",
    requireAuth,
    validateRequest({ params: breakerProviderParamsSchema }),
    apiHandler(async (req, res) => {
      const { provider } = req.params as z.infer<typeof breakerProviderParamsSchema>;
      const breaker = getCircuitBreaker(provider, req.user!.id);
      breaker.reset();
      res.json(await buildStatusPayload(req.user!.id));
    }),
  );

  app.post(
    "/api/gateway/breakers/:provider/trip",
    requireAuth,
    validateRequest({ params: breakerProviderParamsSchema }),
    apiHandler(async (req, res) => {
      const { provider } = req.params as z.infer<typeof breakerProviderParamsSchema>;
      const breaker = getCircuitBreaker(provider, req.user!.id);
      breaker.trip("Manually tripped from Resilience console");
      res.json(await buildStatusPayload(req.user!.id));
    }),
  );

  app.get(
    "/api/gateway/logs",
    requireAuth,
    apiHandler((req, res) => {
      res.json({ logs: getRequestLogs(req.user!.id) });
    }),
  );

  app.delete(
    "/api/gateway/logs",
    requireAuth,
    apiHandler((req, res) => {
      clearRequestLogs(req.user!.id);
      res.json({ ok: true });
    }),
  );

  app.use("/api/*", apiNotFoundHandler);

  const isProduction = process.env.NODE_ENV === "production";
  if (!isProduction) {
    const vite = await createViteServer({
      configFile: path.resolve(process.cwd(), "vite.config.ts"),
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  app.use(errorMiddleware);

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, "0.0.0.0", () => {
    console.log(`ModelMesh gateway listening on http://localhost:${port}`);
  });
}

void startServer();
