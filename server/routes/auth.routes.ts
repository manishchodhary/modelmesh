import { Router } from "express";
import { z } from "zod";
import {
  ACCESS_TOKEN_TTL_SEC,
  hashPassword,
  signAccessToken,
  verifyPassword,
} from "../security/crypto.ts";
import {
  createUser,
  findUserByEmail,
  issueRefreshToken,
  revokeRefreshTokenByRaw,
  rotateRefreshToken,
} from "../store/app-store.ts";
import {
  REFRESH_COOKIE_NAME,
  clearRefreshCookie,
  parseCookies,
  requireAuth,
  setRefreshCookie,
  verifyCookieCsrf,
} from "../middleware/auth.ts";
import {
  AppError,
  apiHandler,
  validateRequest,
} from "../middleware/api-handler.ts";
import { createRateLimiter } from "../middleware/rate-limit.ts";

export const authRouter = Router();

const authLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 20,
  keyPrefix: "auth",
});

const registerSchema = z.object({
  name: z
    .string({ message: "Please enter your name." })
    .trim()
    .min(1, "Please enter your name.")
    .max(60, "Name must be 60 characters or fewer."),
  email: z
    .string({ message: "Please enter your email address." })
    .trim()
    .toLowerCase()
    .email("Please enter a valid email address.")
    .max(120, "Email address is too long."),
  password: z
    .string({ message: "Please enter a password." })
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password must be 128 characters or fewer."),
});

const loginSchema = z.object({
  email: z
    .string({ message: "Please enter your email address." })
    .trim()
    .toLowerCase()
    .email("Please enter a valid email address.")
    .max(120, "Email address is too long."),
  password: z
    .string({ message: "Please enter your password." })
    .min(1, "Please enter your password.")
    .max(128, "Password must be 128 characters or fewer."),
});

const refreshCookieSchema = z
  .string()
  .trim()
  .min(32, "Please sign in to continue.")
  .max(256, "Please sign in again.");

authRouter.post(
  "/register",
  authLimiter,
  validateRequest({ body: registerSchema }),
  apiHandler(async (req, res) => {
    const { name, email, password } = req.body as z.infer<typeof registerSchema>;

    if (await findUserByEmail(email)) {
      throw new AppError(
        409,
        "EMAIL_EXISTS",
        "An account with that email already exists. Try signing in instead.",
      );
    }

    const user = await createUser({
      name,
      email,
      passwordHash: hashPassword(password),
    });

    const { rawToken } = await issueRefreshToken(user.id);
    setRefreshCookie(res, rawToken, req);
    const accessToken = signAccessToken(user);

    res.status(201).json({
      accessToken,
      expiresInSec: ACCESS_TOKEN_TTL_SEC,
      user,
    });
  }),
);

authRouter.post(
  "/login",
  authLimiter,
  validateRequest({ body: loginSchema }),
  apiHandler(async (req, res) => {
    const { email, password } = req.body as z.infer<typeof loginSchema>;
    const userRecord = await findUserByEmail(email);
    if (!userRecord || !verifyPassword(password, userRecord.passwordHash)) {
      throw new AppError(
        401,
        "INVALID_CREDENTIALS",
        "Email or password didn't match. Please try again.",
      );
    }

    const user = {
      id: userRecord.id,
      email: userRecord.email,
      name: userRecord.name,
      createdAt: userRecord.createdAt,
    };

    const { rawToken } = await issueRefreshToken(user.id);
    setRefreshCookie(res, rawToken, req);
    const accessToken = signAccessToken(user);

    res.json({
      accessToken,
      expiresInSec: ACCESS_TOKEN_TTL_SEC,
      user,
    });
  }),
);

authRouter.post(
  "/refresh",
  authLimiter,
  verifyCookieCsrf,
  apiHandler(async (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const parsedCookie = refreshCookieSchema.safeParse(
      cookies[REFRESH_COOKIE_NAME],
    );

    if (!parsedCookie.success) {
      clearRefreshCookie(res, req);
      throw new AppError(401, "NO_SESSION", "Please sign in to continue.");
    }

    const result = await rotateRefreshToken(parsedCookie.data);
    if (!result.ok) {
      clearRefreshCookie(res, req);
      throw new AppError(
        401,
        result.reason === "reused" ? "SESSION_REVOKED" : "REFRESH_EXPIRED",
        result.reason === "reused"
          ? "For your security, your session was reset. Please sign in again."
          : "Your session expired. Please sign in again.",
      );
    }

    setRefreshCookie(res, result.rawToken, req);
    const accessToken = signAccessToken(result.user);

    res.json({
      accessToken,
      expiresInSec: ACCESS_TOKEN_TTL_SEC,
      user: result.user,
    });
  }),
);

authRouter.post(
  "/logout",
  verifyCookieCsrf,
  apiHandler(async (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const parsedCookie = refreshCookieSchema.safeParse(
      cookies[REFRESH_COOKIE_NAME],
    );
    clearRefreshCookie(res);
    if (parsedCookie.success) {
      await revokeRefreshTokenByRaw(parsedCookie.data);
    }
    res.json({ ok: true });
  }),
);

authRouter.get(
  "/me",
  requireAuth,
  apiHandler((req, res) => {
    res.json({ user: req.user });
  }),
);
