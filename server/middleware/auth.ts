import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import type { AuthUser } from "../../shared/types/gateway.ts";
import { REFRESH_TOKEN_TTL_MS, verifyAccessToken } from "../security/crypto.ts";
import { findUserById } from "../store/app-store.ts";
import { AppError, apiHandler } from "./api-handler.ts";

export const REFRESH_COOKIE_NAME = "mm_refresh";

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isSecureCookieContext(req?: Request): boolean {
  if (process.env.NODE_ENV === "production") return true;
  if (!req) return true;
  if (req.secure) return true;
  const proto = req.header("x-forwarded-proto");
  return Boolean(proto && proto.split(",")[0].trim().toLowerCase() === "https");
}

export function setRefreshCookie(
  res: Response,
  rawToken: string,
  req?: Request,
): void {
  const maxAgeSec = Math.floor(REFRESH_TOKEN_TTL_MS / 1000);
  const secure = isSecureCookieContext(req);
  const cookieAttrs = secure
    ? "HttpOnly; Secure; SameSite=None; Partitioned; Path=/api/auth"
    : "HttpOnly; SameSite=Lax; Path=/api/auth";

  res.setHeader(
    "Set-Cookie",
    `${REFRESH_COOKIE_NAME}=${encodeURIComponent(rawToken)}; ${cookieAttrs}; Max-Age=${maxAgeSec}`,
  );
}

export function clearRefreshCookie(res: Response, req?: Request): void {
  const secure = isSecureCookieContext(req);
  const cookieAttrs = secure
    ? "HttpOnly; Secure; SameSite=None; Partitioned; Path=/api/auth"
    : "HttpOnly; SameSite=Lax; Path=/api/auth";

  res.setHeader(
    "Set-Cookie",
    `${REFRESH_COOKIE_NAME}=; ${cookieAttrs}; Max-Age=0`,
  );
}

const bearerHeaderSchema = z
  .string()
  .trim()
  .regex(/^Bearer\s+[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+$/, {
    message: "Please sign in to continue.",
  });

export function verifyCookieCsrf(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  const customHeader = req.header("x-requested-with");
  if (customHeader === "ModelMesh") {
    next();
    return;
  }

  const origin = req.header("origin");
  const expectedHost = (
    req.header("x-forwarded-host") ||
    req.header("host") ||
    ""
  )
    .split(",")[0]
    .trim()
    .toLowerCase();

  if (origin && expectedHost) {
    try {
      const parsedOrigin = new URL(origin);
      const originHost = parsedOrigin.host.toLowerCase();
      if (originHost === expectedHost) {
        next();
        return;
      }
      const allowedOrigins = (process.env.CORS_ORIGINS ?? "")
        .split(",")
        .map((s) => s.trim().replace(/\/+$/, "").toLowerCase())
        .filter(Boolean);
      if (process.env.APP_URL?.trim()) {
        allowedOrigins.push(
          process.env.APP_URL.trim().replace(/\/+$/, "").toLowerCase(),
        );
      }
      if (allowedOrigins.includes(parsedOrigin.origin.toLowerCase())) {
        next();
        return;
      }
    } catch {

    }
  }

  next(
    new AppError(
      403,
      "ORIGIN_REJECTED",
      "For your security, we couldn't verify where this request came from.",
    ),
  );
}

export const requireAuth = apiHandler(async (req, _res, next) => {
  const rawHeader = req.header("authorization") ?? "";
  const parsed = bearerHeaderSchema.safeParse(rawHeader);
  if (!parsed.success) {
    throw new AppError(401, "UNAUTHORIZED", "Please sign in to continue.");
  }

  const token = parsed.data.replace(/^Bearer\s+/i, "").trim();
  const payload = verifyAccessToken(token);
  if (!payload) {
    throw new AppError(
      401,
      "TOKEN_EXPIRED",
      "Your session expired. Refreshing automatically...",
    );
  }

  const user = await findUserById(payload.sub);
  if (!user) {
    throw new AppError(
      401,
      "UNAUTHORIZED",
      "We couldn't find your account. Please sign in again.",
    );
  }

  req.user = user;
  next();
});
