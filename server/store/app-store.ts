import crypto from "crypto";
import fs from "fs";
import path from "path";
import type {
  AuthUser,
  ChatThreadDetail,
  ChatThreadSummary,
  SavedApiKeyInfo,
  SavedUserModel,
  SupportedProviderId,
  ThreadMessageItem,
} from "../../shared/types/gateway.ts";
import { getPrisma, isPrismaConfigured } from "../db/prisma.ts";
import {
  REFRESH_TOKEN_TTL_MS,
  decryptSecret,
  encryptSecret,
  generateRefreshToken,
  hashRefreshToken,
} from "../security/crypto.ts";

interface StoredUser {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  createdAt: string;
}

interface StoredRefreshToken {
  id: string;
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: number;
  revokedAt: number | null;
  replacedById: string | null;
  createdAt: string;
}

interface StoredApiKey {
  id: string;
  userId: string;
  provider: SupportedProviderId;
  encryptedKey: string;
  iv: string;
  authTag: string;
  maskedPreview: string;
  label: string;
  updatedAt: string;
}

interface StoredUserModel extends SavedUserModel {
  userId: string;
}

interface StoredChatThread extends ChatThreadDetail {
  userId: string;
}

interface StoreData {
  users: StoredUser[];
  refreshTokens: StoredRefreshToken[];
  apiKeys: StoredApiKey[];
  userModels: StoredUserModel[];
  chatThreads: StoredChatThread[];
}

const DATA_DIR = path.resolve(process.cwd(), "server", "data");
const STORE_PATH = path.resolve(DATA_DIR, "store.json");

function isSafeStorePath(candidate: string): boolean {
  return candidate.startsWith(DATA_DIR + path.sep);
}

function emptyData(): StoreData {
  return {
    users: [],
    refreshTokens: [],
    apiKeys: [],
    userModels: [],
    chatThreads: [],
  };
}

function loadFallbackFromDisk(): StoreData {
  try {
    if (!isSafeStorePath(STORE_PATH) || !fs.existsSync(STORE_PATH)) {
      return emptyData();
    }
    const raw = fs.readFileSync(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      refreshTokens: Array.isArray(parsed.refreshTokens)
        ? parsed.refreshTokens
        : [],
      apiKeys: Array.isArray(parsed.apiKeys) ? parsed.apiKeys : [],
      userModels: Array.isArray(parsed.userModels) ? parsed.userModels : [],
      chatThreads: Array.isArray(parsed.chatThreads) ? parsed.chatThreads : [],
    };
  } catch {
    return emptyData();
  }
}

const fallbackState: StoreData = loadFallbackFromDisk();

function persistFallback(): void {
  try {
    if (!isSafeStorePath(STORE_PATH)) return;
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    }
    const pruneCutoff = Date.now() - 24 * 60 * 60 * 1000;
    fallbackState.refreshTokens = fallbackState.refreshTokens.filter(
      (t) => t.expiresAt > pruneCutoff,
    );
    const tmpPath = path.resolve(DATA_DIR, `store.${crypto.randomUUID()}.tmp`);
    if (!isSafeStorePath(tmpPath)) return;
    fs.writeFileSync(tmpPath, JSON.stringify(fallbackState), {
      encoding: "utf8",
      mode: 0o600,
    });
    fs.renameSync(tmpPath, STORE_PATH);
  } catch {

  }
}

function toAuthUser(user: {
  id: string;
  email: string;
  name: string;
  createdAt: Date | string;
}): AuthUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    createdAt:
      user.createdAt instanceof Date
        ? user.createdAt.toISOString()
        : user.createdAt,
  };
}

export async function findUserByEmail(
  email: string,
): Promise<StoredUser | undefined> {
  const normalized = email.trim().toLowerCase();
  if (isPrismaConfigured()) {
    const row = await getPrisma().user.findUnique({
      where: { email: normalized },
    });
    if (!row) return undefined;
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      passwordHash: row.passwordHash,
      createdAt: row.createdAt.toISOString(),
    };
  }
  return fallbackState.users.find((u) => u.email === normalized);
}

export async function findUserById(userId: string): Promise<AuthUser | null> {
  if (isPrismaConfigured()) {
    const row = await getPrisma().user.findUnique({ where: { id: userId } });
    return row ? toAuthUser(row) : null;
  }
  const found = fallbackState.users.find((u) => u.id === userId);
  return found ? toAuthUser(found) : null;
}

export async function createUser(input: {
  email: string;
  name: string;
  passwordHash: string;
}): Promise<AuthUser> {
  const normalized = input.email.trim().toLowerCase();
  const cleanName = input.name.trim();

  if (isPrismaConfigured()) {
    const created = await getPrisma().user.create({
      data: {
        email: normalized,
        name: cleanName,
        passwordHash: input.passwordHash,
      },
    });
    return toAuthUser(created);
  }

  const user: StoredUser = {
    id: crypto.randomUUID(),
    email: normalized,
    name: cleanName,
    passwordHash: input.passwordHash,
    createdAt: new Date().toISOString(),
  };
  fallbackState.users.push(user);
  persistFallback();
  return toAuthUser(user);
}

export async function issueRefreshToken(
  userId: string,
  familyId?: string,
): Promise<{ rawToken: string; id: string; familyId: string }> {
  const rawToken = generateRefreshToken();
  const nextFamily = familyId ?? crypto.randomUUID();
  const tokenHash = hashRefreshToken(rawToken);
  const expiresAtDate = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

  if (isPrismaConfigured()) {
    const row = await getPrisma().refreshToken.create({
      data: {
        userId,
        familyId: nextFamily,
        tokenHash,
        expiresAt: expiresAtDate,
      },
    });
    return { rawToken, id: row.id, familyId: row.familyId };
  }

  const record: StoredRefreshToken = {
    id: crypto.randomUUID(),
    userId,
    familyId: nextFamily,
    tokenHash,
    expiresAt: expiresAtDate.getTime(),
    revokedAt: null,
    replacedById: null,
    createdAt: new Date().toISOString(),
  };
  fallbackState.refreshTokens.push(record);
  persistFallback();
  return { rawToken, id: record.id, familyId: record.familyId };
}

export async function revokeTokenFamily(familyId: string): Promise<void> {
  const now = new Date();
  if (isPrismaConfigured()) {
    await getPrisma().refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: now },
    });
    return;
  }

  const nowMs = now.getTime();
  let changed = false;
  for (const t of fallbackState.refreshTokens) {
    if (t.familyId === familyId && t.revokedAt === null) {
      t.revokedAt = nowMs;
      changed = true;
    }
  }
  if (changed) persistFallback();
}

export async function revokeRefreshTokenByRaw(rawToken: string): Promise<void> {
  const tokenHash = hashRefreshToken(rawToken);
  if (isPrismaConfigured()) {
    const existing = await getPrisma().refreshToken.findUnique({
      where: { tokenHash },
      select: { familyId: true },
    });
    if (existing) {
      await revokeTokenFamily(existing.familyId);
    }
    return;
  }

  const existing = fallbackState.refreshTokens.find(
    (t) => t.tokenHash === tokenHash,
  );
  if (existing) {
    await revokeTokenFamily(existing.familyId);
  }
}

export type RotateRefreshResult =
  | { ok: true; user: AuthUser; rawToken: string }
  | { ok: false; reason: "invalid" | "expired" | "reused" };

export async function rotateRefreshToken(
  rawToken: string,
): Promise<RotateRefreshResult> {
  const tokenHash = hashRefreshToken(rawToken);

  if (isPrismaConfigured()) {
    const prisma = getPrisma();
    const existing = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (!existing) return { ok: false, reason: "invalid" };

    if (existing.revokedAt !== null) {
      await revokeTokenFamily(existing.familyId);
      return { ok: false, reason: "reused" };
    }

    if (existing.expiresAt.getTime() <= Date.now()) {
      await prisma.refreshToken.update({
        where: { id: existing.id },
        data: { revokedAt: new Date() },
      });
      return { ok: false, reason: "expired" };
    }

    const nextRaw = generateRefreshToken();
    const nextHash = hashRefreshToken(nextRaw);
    const nextExpires = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

    await prisma.$transaction(async (tx) => {
      const created = await tx.refreshToken.create({
        data: {
          userId: existing.userId,
          familyId: existing.familyId,
          tokenHash: nextHash,
          expiresAt: nextExpires,
        },
      });
      await tx.refreshToken.update({
        where: { id: existing.id },
        data: {
          revokedAt: new Date(),
          replacedById: created.id,
        },
      });
    });

    return { ok: true, user: toAuthUser(existing.user), rawToken: nextRaw };
  }

  const existing = fallbackState.refreshTokens.find(
    (t) => t.tokenHash === tokenHash,
  );
  if (!existing) return { ok: false, reason: "invalid" };

  if (existing.revokedAt !== null) {
    await revokeTokenFamily(existing.familyId);
    return { ok: false, reason: "reused" };
  }

  if (existing.expiresAt <= Date.now()) {
    existing.revokedAt = Date.now();
    persistFallback();
    return { ok: false, reason: "expired" };
  }

  const user = await findUserById(existing.userId);
  if (!user) {
    await revokeTokenFamily(existing.familyId);
    return { ok: false, reason: "invalid" };
  }

  const next = await issueRefreshToken(user.id, existing.familyId);
  existing.revokedAt = Date.now();
  existing.replacedById = next.id;
  persistFallback();

  return { ok: true, user, rawToken: next.rawToken };
}

export async function listUserApiKeys(
  userId: string,
): Promise<SavedApiKeyInfo[]> {
  if (isPrismaConfigured()) {
    const rows = await getPrisma().userApiKey.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
    });
    return rows.map((k) => ({
      provider: k.provider as SupportedProviderId,
      maskedPreview: k.maskedPreview,
      label: k.label,
      updatedAt: k.updatedAt.toISOString(),
      needsReentry: decryptSecret(k, `${userId}:${k.provider}`) === null,
    }));
  }

  return fallbackState.apiKeys
    .filter((k) => k.userId === userId)
    .map((k) => ({
      provider: k.provider,
      maskedPreview: k.maskedPreview,
      label: k.label,
      updatedAt: k.updatedAt,
      needsReentry: decryptSecret(k, `${userId}:${k.provider}`) === null,
    }));
}

export async function upsertUserApiKey(input: {
  userId: string;
  provider: SupportedProviderId;
  rawApiKey: string;
  label?: string;
}): Promise<SavedApiKeyInfo> {
  const encrypted = encryptSecret(
    input.rawApiKey.trim(),
    `${input.userId}:${input.provider}`,
  );
  const cleanLabel = input.label?.trim() || "Personal key";

  if (isPrismaConfigured()) {
    const row = await getPrisma().userApiKey.upsert({
      where: {
        userId_provider: {
          userId: input.userId,
          provider: input.provider,
        },
      },
      update: {
        encryptedKey: encrypted.encryptedKey,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        maskedPreview: encrypted.maskedPreview,
        label: cleanLabel,
      },
      create: {
        userId: input.userId,
        provider: input.provider,
        encryptedKey: encrypted.encryptedKey,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        maskedPreview: encrypted.maskedPreview,
        label: cleanLabel,
      },
    });
    return {
      provider: row.provider as SupportedProviderId,
      maskedPreview: row.maskedPreview,
      label: row.label,
      updatedAt: row.updatedAt.toISOString(),
      needsReentry: false,
    };
  }

  const now = new Date().toISOString();
  const existing = fallbackState.apiKeys.find(
    (k) => k.userId === input.userId && k.provider === input.provider,
  );

  if (existing) {
    existing.encryptedKey = encrypted.encryptedKey;
    existing.iv = encrypted.iv;
    existing.authTag = encrypted.authTag;
    existing.maskedPreview = encrypted.maskedPreview;
    existing.label = cleanLabel;
    existing.updatedAt = now;
    persistFallback();
    return {
      provider: existing.provider,
      maskedPreview: existing.maskedPreview,
      label: existing.label,
      updatedAt: existing.updatedAt,
      needsReentry: false,
    };
  }

  const created: StoredApiKey = {
    id: crypto.randomUUID(),
    userId: input.userId,
    provider: input.provider,
    encryptedKey: encrypted.encryptedKey,
    iv: encrypted.iv,
    authTag: encrypted.authTag,
    maskedPreview: encrypted.maskedPreview,
    label: cleanLabel,
    updatedAt: now,
  };
  fallbackState.apiKeys.push(created);
  persistFallback();
  return {
    provider: created.provider,
    maskedPreview: created.maskedPreview,
    label: created.label,
    updatedAt: created.updatedAt,
    needsReentry: false,
  };
}

export async function deleteUserApiKey(
  userId: string,
  provider: SupportedProviderId,
): Promise<boolean> {
  if (isPrismaConfigured()) {
    const res = await getPrisma().userApiKey.deleteMany({
      where: { userId, provider },
    });
    return res.count > 0;
  }

  const before = fallbackState.apiKeys.length;
  fallbackState.apiKeys = fallbackState.apiKeys.filter(
    (k) => !(k.userId === userId && k.provider === provider),
  );
  if (fallbackState.apiKeys.length !== before) {
    persistFallback();
    return true;
  }
  return false;
}

export async function getDecryptedUserApiKey(
  userId: string,
  provider: SupportedProviderId,
): Promise<{ key: string | null; needsReentry: boolean }> {
  if (isPrismaConfigured()) {
    const record = await getPrisma().userApiKey.findUnique({
      where: { userId_provider: { userId, provider } },
    });
    if (!record) return { key: null, needsReentry: false };
    const decrypted = decryptSecret(record, `${userId}:${provider}`);
    return decrypted
      ? { key: decrypted, needsReentry: false }
      : { key: null, needsReentry: true };
  }

  const record = fallbackState.apiKeys.find(
    (k) => k.userId === userId && k.provider === provider,
  );
  if (!record) return { key: null, needsReentry: false };
  const decrypted = decryptSecret(record, `${userId}:${provider}`);
  return decrypted
    ? { key: decrypted, needsReentry: false }
    : { key: null, needsReentry: true };
}

export async function listUserModels(userId: string): Promise<SavedUserModel[]> {
  if (isPrismaConfigured()) {
    const rows = await getPrisma().userModel.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((m) => ({
      id: m.id,
      provider: m.provider as SupportedProviderId,
      modelName: m.modelName,
      fallbackModel: m.fallbackModel,
      bestFor: m.bestFor,
      speedCostNote: m.speedCostNote,
      endpointNote: m.endpointNote,
      createdAt: m.createdAt.toISOString(),
    }));
  }

  return fallbackState.userModels
    .filter((m) => m.userId === userId)
    .map(({ userId: _ignored, ...rest }) => rest)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function findUserModelByName(
  userId: string,
  modelName: string,
): Promise<SavedUserModel | null> {
  if (isPrismaConfigured()) {
    const row = await getPrisma().userModel.findFirst({
      where: { userId, modelName },
    });
    if (!row) return null;
    return {
      id: row.id,
      provider: row.provider as SupportedProviderId,
      modelName: row.modelName,
      fallbackModel: row.fallbackModel,
      bestFor: row.bestFor,
      speedCostNote: row.speedCostNote,
      endpointNote: row.endpointNote,
      createdAt: row.createdAt.toISOString(),
    };
  }

  const found = fallbackState.userModels.find(
    (m) => m.userId === userId && m.modelName === modelName,
  );
  if (!found) return null;
  const { userId: _ignored, ...rest } = found;
  return rest;
}

export async function addUserModel(
  userId: string,
  input: Omit<SavedUserModel, "id" | "createdAt">,
): Promise<SavedUserModel> {
  const cleanName = input.modelName.trim();

  if (isPrismaConfigured()) {
    const row = await getPrisma().userModel.upsert({
      where: {
        userId_provider_modelName: {
          userId,
          provider: input.provider,
          modelName: cleanName,
        },
      },
      update: {
        fallbackModel: input.fallbackModel.trim(),
        bestFor: input.bestFor.trim() || "General tasks",
        speedCostNote: input.speedCostNote.trim() || "Standard tier",
        endpointNote: input.endpointNote.trim() || "",
      },
      create: {
        userId,
        provider: input.provider,
        modelName: cleanName,
        fallbackModel: input.fallbackModel.trim(),
        bestFor: input.bestFor.trim() || "General tasks",
        speedCostNote: input.speedCostNote.trim() || "Standard tier",
        endpointNote: input.endpointNote.trim() || "",
      },
    });
    return {
      id: row.id,
      provider: row.provider as SupportedProviderId,
      modelName: row.modelName,
      fallbackModel: row.fallbackModel,
      bestFor: row.bestFor,
      speedCostNote: row.speedCostNote,
      endpointNote: row.endpointNote,
      createdAt: row.createdAt.toISOString(),
    };
  }

  const existing = fallbackState.userModels.find(
    (m) =>
      m.userId === userId &&
      m.provider === input.provider &&
      m.modelName.toLowerCase() === cleanName.toLowerCase(),
  );
  if (existing) {
    existing.fallbackModel = input.fallbackModel.trim();
    existing.bestFor = input.bestFor.trim() || "General tasks";
    existing.speedCostNote = input.speedCostNote.trim() || "Standard tier";
    existing.endpointNote = input.endpointNote.trim() || "";
    persistFallback();
    const { userId: _ignored, ...rest } = existing;
    return rest;
  }

  const record: StoredUserModel = {
    id: crypto.randomUUID(),
    userId,
    provider: input.provider,
    modelName: cleanName,
    fallbackModel: input.fallbackModel.trim(),
    bestFor: input.bestFor.trim() || "General tasks",
    speedCostNote: input.speedCostNote.trim() || "Standard tier",
    endpointNote: input.endpointNote.trim() || "",
    createdAt: new Date().toISOString(),
  };
  fallbackState.userModels.push(record);
  persistFallback();
  const { userId: _ignored, ...rest } = record;
  return rest;
}

export async function deleteUserModel(
  userId: string,
  modelId: string,
): Promise<boolean> {
  if (isPrismaConfigured()) {
    const res = await getPrisma().userModel.deleteMany({
      where: { userId, id: modelId },
    });
    return res.count > 0;
  }

  const before = fallbackState.userModels.length;
  fallbackState.userModels = fallbackState.userModels.filter(
    (m) => !(m.userId === userId && m.id === modelId),
  );
  if (fallbackState.userModels.length !== before) {
    persistFallback();
    return true;
  }
  return false;
}

export async function listUserThreads(
  userId: string,
): Promise<ChatThreadSummary[]> {
  if (isPrismaConfigured()) {
    const rows = await getPrisma().chatThread.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      include: { _count: { select: { messages: true } } },
    });
    return rows.map((t) => ({
      id: t.id,
      title: t.title,
      model: t.model,
      messageCount: t._count.messages,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    }));
  }

  return fallbackState.chatThreads
    .filter((t) => t.userId === userId)
    .map(({ id, title, model, messages, updatedAt, createdAt }) => ({
      id,
      title,
      model,
      messageCount: messages.length,
      updatedAt,
      createdAt,
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getUserThread(
  userId: string,
  threadId: string,
): Promise<ChatThreadDetail | null> {
  if (isPrismaConfigured()) {
    const row = await getPrisma().chatThread.findFirst({
      where: { id: threadId, userId },
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });
    if (!row) return null;
    return {
      id: row.id,
      title: row.title,
      model: row.model,
      messageCount: row.messages.length,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      messages: row.messages.map((m) => ({
        id: m.id,
        role: m.role as "user" | "assistant",
        content: m.content,
        provider: m.provider ?? undefined,
        usedFallback: m.usedFallback ?? undefined,
        durationMs: m.durationMs ?? undefined,
        errorCode: m.errorCode ?? undefined,
        inputTokens: m.inputTokens ?? undefined,
        outputTokens: m.outputTokens ?? undefined,
        isHandoff: m.isHandoff ?? undefined,
        traceId: m.traceId ?? undefined,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  const found = fallbackState.chatThreads.find(
    (t) => t.userId === userId && t.id === threadId,
  );
  if (!found) return null;
  const { userId: _ignored, ...rest } = found;
  return rest;
}

export async function appendToUserThread(input: {
  userId: string;
  threadId?: string;
  model: string;
  newMessages: ThreadMessageItem[];
}): Promise<ChatThreadDetail> {
  const firstUserText =
    input.newMessages.find((m) => m.role === "user")?.content ?? "New chat";
  const cleanTitle =
    firstUserText.replace(/\s+/g, " ").trim().slice(0, 56) || "New chat";

  if (isPrismaConfigured()) {
    const prisma = getPrisma();
    let threadId = input.threadId;

    if (threadId) {
      const existing = await prisma.chatThread.findFirst({
        where: { id: threadId, userId: input.userId },
        select: { id: true },
      });
      if (!existing) threadId = undefined;
    }

    const updated = await prisma.$transaction(async (tx) => {
      let targetId = threadId;
      if (!targetId) {
        const created = await tx.chatThread.create({
          data: {
            userId: input.userId,
            title: cleanTitle,
            model: input.model,
          },
        });
        targetId = created.id;
      } else {
        await tx.chatThread.update({
          where: { id: targetId },
          data: { model: input.model },
        });
      }

      if (input.newMessages.length > 0) {
        await tx.chatMessage.createMany({
          data: input.newMessages.map((m) => ({
            id: m.id,
            threadId: targetId!,
            role: m.role,
            content: m.content,
            provider: m.provider,
            usedFallback: m.usedFallback,
            durationMs: m.durationMs,
            errorCode: m.errorCode,
            inputTokens: m.inputTokens,
            outputTokens: m.outputTokens,
            isHandoff: m.isHandoff,
            traceId: m.traceId,
            createdAt: new Date(m.createdAt),
          })),
        });
      }

      return tx.chatThread.findUniqueOrThrow({
        where: { id: targetId },
        include: { messages: { orderBy: { createdAt: "asc" } } },
      });
    });

    return {
      id: updated.id,
      title: updated.title,
      model: updated.model,
      messageCount: updated.messages.length,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
      messages: updated.messages.map((m) => ({
        id: m.id,
        role: m.role as "user" | "assistant",
        content: m.content,
        provider: m.provider ?? undefined,
        usedFallback: m.usedFallback ?? undefined,
        durationMs: m.durationMs ?? undefined,
        errorCode: m.errorCode ?? undefined,
        inputTokens: m.inputTokens ?? undefined,
        outputTokens: m.outputTokens ?? undefined,
        isHandoff: m.isHandoff ?? undefined,
        traceId: m.traceId ?? undefined,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  const now = new Date().toISOString();
  let thread = input.threadId
    ? fallbackState.chatThreads.find(
        (t) => t.userId === input.userId && t.id === input.threadId,
      )
    : undefined;

  if (!thread) {
    thread = {
      id: crypto.randomUUID(),
      userId: input.userId,
      title: cleanTitle,
      model: input.model,
      messageCount: 0,
      messages: [],
      createdAt: now,
      updatedAt: now,
    };
    fallbackState.chatThreads.push(thread);
  }

  thread.model = input.model;
  thread.messages.push(...input.newMessages);
  if (thread.messages.length > 200) {
    thread.messages = thread.messages.slice(-200);
  }
  thread.messageCount = thread.messages.length;
  thread.updatedAt = now;

  persistFallback();
  const { userId: _ignored, ...rest } = thread;
  return rest;
}

export async function deleteUserThread(
  userId: string,
  threadId: string,
): Promise<boolean> {
  if (isPrismaConfigured()) {
    const res = await getPrisma().chatThread.deleteMany({
      where: { userId, id: threadId },
    });
    return res.count > 0;
  }

  const before = fallbackState.chatThreads.length;
  fallbackState.chatThreads = fallbackState.chatThreads.filter(
    (t) => !(t.userId === userId && t.id === threadId),
  );
  if (fallbackState.chatThreads.length !== before) {
    persistFallback();
    return true;
  }
  return false;
}
