import { Router } from "express";
import { z } from "zod";
import type { SupportedProviderId } from "../../shared/types/gateway.ts";
import { requireAuth } from "../middleware/auth.ts";
import { createRateLimiter } from "../middleware/rate-limit.ts";
import {
  AppError,
  apiHandler,
  validateRequest,
} from "../middleware/api-handler.ts";
import {
  addUserModel,
  deleteUserApiKey,
  deleteUserModel,
  deleteUserThread,
  getUserThread,
  listUserApiKeys,
  listUserModels,
  listUserThreads,
  upsertUserApiKey,
} from "../store/app-store.ts";

export const userDataRouter = Router();

const keyVaultLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 20,
  keyPrefix: "keys",
});

const PROVIDER_VALUES = [
  "openai",
  "gemini",
  "anthropic",
  "groq",
  "mistral",
  "deepseek",
  "ollama",
] as const;

const providerSchema = z.enum(PROVIDER_VALUES, {
  message: "Please choose a supported AI provider.",
});

const providerParamsSchema = z.object({
  provider: providerSchema,
});

const idParamsSchema = z.object({
  id: z.string().trim().min(1, "Invalid item ID.").max(120, "Invalid item ID."),
});

const saveKeySchema = z.object({
  apiKey: z
    .string({ message: "Please paste your API key." })
    .trim()
    .min(6, "API key must be at least 6 characters.")
    .max(512, "API key looks too long.")
    .refine((val) => !/[\s\r\n\0]/.test(val), {
      message: "API key cannot contain spaces or line breaks.",
    }),
  label: z
    .string()
    .trim()
    .max(40, "Label must be 40 characters or fewer.")
    .optional(),
});

const createModelSchema = z.object({
  provider: providerSchema,
  modelName: z
    .string({ message: "Please enter a model name." })
    .trim()
    .min(1, "Please enter a model name.")
    .max(120, "Model name must be 120 characters or fewer."),
  fallbackModel: z
    .string()
    .trim()
    .max(120, "Fallback model name is too long.")
    .optional()
    .default(""),
  bestFor: z
    .string()
    .trim()
    .max(160, "Description must be 160 characters or fewer.")
    .optional()
    .default("General tasks"),
  speedCostNote: z
    .string()
    .trim()
    .max(80, "Note must be 80 characters or fewer.")
    .optional()
    .default("Standard tier"),
  endpointNote: z
    .string()
    .trim()
    .max(120, "Endpoint note must be 120 characters or fewer.")
    .optional()
    .default(""),
});

userDataRouter.use(requireAuth);

userDataRouter.get(
  "/keys",
  keyVaultLimiter,
  apiHandler(async (req, res) => {
    const keys = await listUserApiKeys(req.user!.id);
    res.json({ keys });
  }),
);

userDataRouter.put(
  "/keys/:provider",
  keyVaultLimiter,
  validateRequest({ params: providerParamsSchema, body: saveKeySchema }),
  apiHandler(async (req, res) => {
    const { provider } = req.params as z.infer<typeof providerParamsSchema>;
    const { apiKey, label } = req.body as z.infer<typeof saveKeySchema>;

    const saved = await upsertUserApiKey({
      userId: req.user!.id,
      provider: provider as SupportedProviderId,
      rawApiKey: apiKey,
      label,
    });

    res.json({ key: saved });
  }),
);

userDataRouter.delete(
  "/keys/:provider",
  keyVaultLimiter,
  validateRequest({ params: providerParamsSchema }),
  apiHandler(async (req, res) => {
    const { provider } = req.params as z.infer<typeof providerParamsSchema>;
    await deleteUserApiKey(req.user!.id, provider as SupportedProviderId);
    res.json({ ok: true });
  }),
);

userDataRouter.get(
  "/models",
  apiHandler(async (req, res) => {
    const models = await listUserModels(req.user!.id);
    res.json({ models });
  }),
);

userDataRouter.post(
  "/models",
  validateRequest({ body: createModelSchema }),
  apiHandler(async (req, res) => {
    const created = await addUserModel(
      req.user!.id,
      req.body as z.infer<typeof createModelSchema>,
    );
    res.status(201).json({ model: created });
  }),
);

userDataRouter.delete(
  "/models/:id",
  validateRequest({ params: idParamsSchema }),
  apiHandler(async (req, res) => {
    const { id } = req.params as z.infer<typeof idParamsSchema>;
    const deleted = await deleteUserModel(req.user!.id, id);
    if (!deleted) {
      throw new AppError(404, "NOT_FOUND", "We couldn't find that model.");
    }
    res.json({ ok: true });
  }),
);

userDataRouter.get(
  "/chats",
  apiHandler(async (req, res) => {
    const threads = await listUserThreads(req.user!.id);
    res.json({ threads });
  }),
);

userDataRouter.get(
  "/chats/:id",
  validateRequest({ params: idParamsSchema }),
  apiHandler(async (req, res) => {
    const { id } = req.params as z.infer<typeof idParamsSchema>;
    const thread = await getUserThread(req.user!.id, id);
    if (!thread) {
      throw new AppError(404, "NOT_FOUND", "We couldn't find that chat.");
    }
    res.json({ thread });
  }),
);

userDataRouter.delete(
  "/chats/:id",
  validateRequest({ params: idParamsSchema }),
  apiHandler(async (req, res) => {
    const { id } = req.params as z.infer<typeof idParamsSchema>;
    const deleted = await deleteUserThread(req.user!.id, id);
    if (!deleted) {
      throw new AppError(404, "NOT_FOUND", "We couldn't find that chat.");
    }
    res.json({ ok: true });
  }),
);
