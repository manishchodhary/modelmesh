import type { AuthSessionResponse, AuthUser } from "@shared/types/gateway";

const API_BASE_URL = (
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_API_BASE_URL ?? ""
)
  .trim()
  .replace(/^["']+|["']+$/g, "")
  .replace(/\/+$/, "");

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
}

let memoryAccessToken: string | null = null;
let refreshInFlight: Promise<AuthSessionResponse | null> | null = null;
let onUnauthorizedCallback: (() => void) | null = null;

export function getAccessToken(): string | null {
  return memoryAccessToken;
}

export function setAccessToken(token: string | null): void {
  memoryAccessToken = token;
}

export function setUnauthorizedHandler(cb: (() => void) | null): void {
  onUnauthorizedCallback = cb;
}

export async function safeParseJson<T = unknown>(
  res: Response,
): Promise<T | null> {
  try {
    const text = await res.text();
    if (!text.trim()) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function isSafeDisplayMessage(msg: string): boolean {
  const lower = msg.toLowerCase();
  return (
    Boolean(msg.trim()) &&
    !lower.includes("unexpected token") &&
    !lower.includes("not valid json") &&
    !lower.includes("syntaxerror") &&
    !lower.includes("rate exceeded") &&
    !lower.includes("<html") &&
    !lower.includes("<!doctype") &&
    !lower.includes("prisma") &&
    !lower.includes("database_url") &&
    !lower.includes("migration")
  );
}

export function getFriendlyErrorMessage(
  res: Response,
  parsedBody: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  if (res.status === 429) {
    return "Too many requests right now. Please wait a moment and try again.";
  }
  if (res.status >= 500) {
    return "Internal server error";
  }

  if (parsedBody && typeof parsedBody === "object" && "error" in parsedBody) {
    const errObj = (parsedBody as { error?: { message?: unknown } }).error;
    if (
      errObj &&
      typeof errObj.message === "string" &&
      isSafeDisplayMessage(errObj.message)
    ) {
      return errObj.message;
    }
  }

  if (res.status === 401) return "Please sign in to continue.";
  if (res.status === 403) return "You don't have permission for that action.";
  if (res.status === 404) return "We couldn't find what you were looking for.";
  return fallback;
}

export function sanitizeClientError(
  err: unknown,
  fallback = "Unable to connect right now. Please try again.",
): string {
  if (err instanceof Error && isSafeDisplayMessage(err.message)) {
    return err.message;
  }
  return fallback;
}

export async function refreshSession(): Promise<AuthSessionResponse | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const res = await fetch(apiUrl("/api/auth/refresh"), {
        method: "POST",
        credentials: "include",
        headers: {
          "X-Requested-With": "ModelMesh",
        },
      });
      if (!res.ok) {

        if (res.status === 401 || res.status === 403) {
          memoryAccessToken = null;
        }
        return null;
      }
      const data = await safeParseJson<AuthSessionResponse>(res);
      if (!data?.accessToken) {
        return null;
      }
      memoryAccessToken = data.accessToken;
      return data;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function loginUser(input: {
  email: string;
  password: string;
}): Promise<AuthSessionResponse> {
  const res = await fetch(apiUrl("/api/auth/login"), {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "ModelMesh",
    },
    body: JSON.stringify(input),
  });
  const data = await safeParseJson<
    AuthSessionResponse | { error?: { message?: string } }
  >(res);
  if (!res.ok || !data || !("accessToken" in data)) {
    throw new Error(
      getFriendlyErrorMessage(res, data, "Could not sign in. Please try again."),
    );
  }
  memoryAccessToken = data.accessToken;
  return data;
}

export async function registerUser(input: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthSessionResponse> {
  const res = await fetch(apiUrl("/api/auth/register"), {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "ModelMesh",
    },
    body: JSON.stringify(input),
  });
  const data = await safeParseJson<
    AuthSessionResponse | { error?: { message?: string } }
  >(res);
  if (!res.ok || !data || !("accessToken" in data)) {
    throw new Error(
      getFriendlyErrorMessage(
        res,
        data,
        "Could not create account. Please try again.",
      ),
    );
  }
  memoryAccessToken = data.accessToken;
  return data;
}

export async function logoutUser(): Promise<void> {
  try {
    await fetch(apiUrl("/api/auth/logout"), {
      method: "POST",
      credentials: "include",
      headers: {
        "X-Requested-With": "ModelMesh",
      },
    });
  } finally {
    memoryAccessToken = null;
  }
}

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  const res = await authFetch("/api/auth/me");
  if (!res.ok) return null;
  const data = await safeParseJson<{ user?: AuthUser }>(res);
  return data?.user ?? null;
}

export async function authFetch(
  input: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (memoryAccessToken) {
    headers.set("Authorization", `Bearer ${memoryAccessToken}`);
  }

  const targetUrl = apiUrl(input);
  let res = await fetch(targetUrl, {
    ...init,
    credentials: "include",
    headers,
  });

  if (res.status === 401) {
    const cloned = res.clone();
    const parsed = await safeParseJson<{ error?: { code?: string } }>(cloned);
    const code = parsed?.error?.code ?? "";

    if (
      code !== "MISSING_PROVIDER_KEY" &&
      code !== "INVALID_PROVIDER_KEY"
    ) {
      const refreshed = await refreshSession();
      if (refreshed?.accessToken) {
        const retryHeaders = new Headers(init.headers);
        retryHeaders.set("Authorization", `Bearer ${refreshed.accessToken}`);
        res = await fetch(targetUrl, {
          ...init,
          credentials: "include",
          headers: retryHeaders,
        });
      } else {
        onUnauthorizedCallback?.();
      }
    }
  }

  return res;
}
