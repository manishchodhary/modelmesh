import { useState, type FormEvent } from "react";
import { Loader2, Lock } from "lucide-react";
import type { AuthSessionResponse } from "@shared/types/gateway";
import { loginUser, registerUser, sanitizeClientError } from "../lib/auth";
import { AmbientWaveCanvas } from "./AmbientWaveCanvas";

interface AuthViewProps {
  onAuthenticated: (session: AuthSessionResponse) => void;
}

export function AuthView({ onAuthenticated }: AuthViewProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const session =
        mode === "login"
          ? await loginUser({ email, password })
          : await registerUser({ name, email, password });
      onAuthenticated(session);
    } catch (err) {
      setError(
        sanitizeClientError(err, "Unable to sign in right now. Please try again."),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full flex items-center justify-center bg-[#050505] text-[#F5F2EB] px-5 overflow-hidden">
      <div className="ys-grain" aria-hidden="true" />
      <AmbientWaveCanvas energyPulse={0} isActive={submitting} />

      <div className="relative z-10 w-full max-w-sm space-y-8 bg-[#0A0A0A]/85 backdrop-blur-xl border border-[var(--line-strong)] p-8">
        <div className="space-y-2">
          <div className="text-lg font-bold tracking-[-0.03em] text-[#F5F2EB]">
            ModelMesh
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F5F2EB]">
            {mode === "login" ? "Sign in to your workspace" : "Create your account"}
          </h1>
          <p className="text-xs leading-relaxed text-[var(--fg-muted)]">
            Your API keys, added models, and chat history stay private to your
            account.
          </p>
        </div>

        <div className="flex items-center gap-6 border-b border-[var(--line)] pb-3 text-xs font-mono">
          <button
            type="button"
            data-active={mode === "login"}
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`ys-link ${
              mode === "login"
                ? "text-[#F5F2EB]"
                : "text-[var(--fg-muted)] hover:text-[#F5F2EB]"
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            data-active={mode === "register"}
            onClick={() => {
              setMode("register");
              setError(null);
            }}
            className={`ys-link ${
              mode === "register"
                ? "text-[#F5F2EB]"
                : "text-[var(--fg-muted)] hover:text-[#F5F2EB]"
            }`}
          >
            Create account
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {mode === "register" && (
            <div>
              <label
                htmlFor="auth-name"
                className="block text-xs font-mono text-[var(--fg-muted)] mb-1.5"
              >
                Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="w-full px-3 py-2.5 text-sm bg-[#050505] border border-[var(--line-strong)] text-[#F5F2EB] placeholder:text-[var(--fg-muted)] focus:outline-none focus:border-[#F5F2EB]"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="block text-xs font-mono text-[var(--fg-muted)] mb-1.5"
            >
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-3 py-2.5 text-sm bg-[#050505] border border-[var(--line-strong)] text-[#F5F2EB] placeholder:text-[var(--fg-muted)] focus:outline-none focus:border-[#F5F2EB]"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="block text-xs font-mono text-[var(--fg-muted)] mb-1.5"
            >
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={8}
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="w-full px-3 py-2.5 text-sm bg-[#050505] border border-[var(--line-strong)] text-[#F5F2EB] placeholder:text-[var(--fg-muted)] focus:outline-none focus:border-[#F5F2EB]"
            />
          </div>

          {error && (
            <p className="text-xs font-mono text-[#E53935]">{error}</p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 bg-[#F5F2EB] text-[#050505] hover:bg-white disabled:opacity-40 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{mode === "login" ? "Sign in" : "Create account"}</span>
          </button>
        </form>

        <div className="pt-4 border-t border-[var(--line)] flex items-start gap-2.5 text-[11px] leading-relaxed text-[var(--fg-muted)]">
          <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#8FD694]" />
          <span>
            Short-lived access tokens stay in memory with automatic refresh
            rotation, and saved API keys are encrypted on the server.
          </span>
        </div>
      </div>
    </div>
  );
}
