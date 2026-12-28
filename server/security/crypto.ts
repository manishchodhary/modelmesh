import crypto from "crypto";

const JWT_ISSUER = "modelmesh-gateway";
const JWT_AUDIENCE = "modelmesh-client";
export const ACCESS_TOKEN_TTL_SEC = 15 * 60;
export const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const HAS_PERSISTENT_JWT_SECRET = Boolean(
  process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16,
);

const jwtSecretValue = HAS_PERSISTENT_JWT_SECRET
  ? process.env.JWT_SECRET!.trim()
  : crypto.randomBytes(32).toString("hex");

export const HAS_PERSISTENT_ENCRYPTION_KEY = Boolean(
  process.env.API_KEY_ENCRYPTION_SECRET &&
    process.env.API_KEY_ENCRYPTION_SECRET.trim().length >= 16,
);

const encryptionMasterSource = HAS_PERSISTENT_ENCRYPTION_KEY
  ? process.env.API_KEY_ENCRYPTION_SECRET!.trim()
  : crypto.randomBytes(32).toString("hex");

const encryptionKey = Buffer.from(
  crypto.hkdfSync(
    "sha256",
    encryptionMasterSource,
    "modelmesh-api-key-vault-v1",
    "aes-256-gcm",
    32,
  ),
);

if (process.env.NODE_ENV === "production") {
  if (!HAS_PERSISTENT_JWT_SECRET) {
    console.warn(
      "Security warning: JWT_SECRET is missing or < 16 chars; using ephemeral secret.",
    );
  }
  if (!HAS_PERSISTENT_ENCRYPTION_KEY) {
    console.warn(
      "Security warning: API_KEY_ENCRYPTION_SECRET is missing or < 16 chars; saved API keys will not persist across restarts.",
    );
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const original = Buffer.from(originalHex, "hex");
    if (derived.length !== original.length) return false;
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}

export interface EncryptedSecretPayload {
  encryptedKey: string;
  iv: string;
  authTag: string;
  maskedPreview: string;
}

export function maskApiKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.length <= 12) return "••••••••••••";
  const prefix = trimmed.slice(0, 4);
  const suffix = trimmed.slice(-4);
  return `${prefix}…${suffix}`;
}

export function encryptSecret(
  plaintext: string,
  aad?: string,
): EncryptedSecretPayload {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey, iv);
  if (aad) {
    cipher.setAAD(Buffer.from(aad, "utf8"));
  }
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    encryptedKey: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    maskedPreview: maskApiKey(plaintext),
  };
}

export function decryptSecret(
  payload: {
    encryptedKey: string;
    iv: string;
    authTag: string;
  },
  aad?: string,
): string | null {
  try {
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      encryptionKey,
      Buffer.from(payload.iv, "base64"),
    );
    if (aad) {
      decipher.setAAD(Buffer.from(aad, "utf8"));
    }
    decipher.setAuthTag(Buffer.from(payload.authTag, "base64"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(payload.encryptedKey, "base64")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}

export function generateRefreshToken(): string {
  return crypto.randomBytes(48).toString("base64url");
}

export function hashRefreshToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export interface AccessTokenPayload {
  sub: string;
  email: string;
  name: string;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
  jti: string;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlDecode(input: string): string {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const pad = normalized.length % 4;
  const padded = pad ? normalized + "=".repeat(4 - pad) : normalized;
  return Buffer.from(padded, "base64").toString("utf8");
}

function signHmac(data: string): string {
  return crypto
    .createHmac("sha256", jwtSecretValue)
    .update(data)
    .digest("base64url");
}

export function signAccessToken(user: {
  id: string;
  email: string;
  name: string;
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payloadObj: AccessTokenPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    iss: JWT_ISSUER,
    aud: JWT_AUDIENCE,
    iat: nowSec,
    exp: nowSec + ACCESS_TOKEN_TTL_SEC,
    jti: crypto.randomUUID(),
  };
  const payload = base64UrlEncode(JSON.stringify(payloadObj));
  const signature = signHmac(`${header}.${payload}`);
  return `${header}.${payload}.${signature}`;
}

export function verifyAccessToken(token: string): AccessTokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  try {
    const header = JSON.parse(base64UrlDecode(headerB64)) as {
      alg?: string;
      typ?: string;
    };
    if (header.alg !== "HS256") return null;

    const expectedSig = signHmac(`${headerB64}.${payloadB64}`);
    const actualBuf = Buffer.from(sigB64, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");
    if (actualBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) return null;

    const payload = JSON.parse(
      base64UrlDecode(payloadB64),
    ) as AccessTokenPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      typeof payload.sub !== "string" ||
      typeof payload.email !== "string" ||
      payload.iss !== JWT_ISSUER ||
      payload.aud !== JWT_AUDIENCE ||
      typeof payload.exp !== "number" ||
      payload.exp <= nowSec
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}
