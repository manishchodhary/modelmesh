import { useEffect, useState } from "react";
import type { GatewayStatusResponse, ProviderName } from "@shared/types/gateway";
import { formatDuration, formatRelativeTime } from "../lib/api";

interface BreakersViewProps {
  status: GatewayStatusResponse | null;
  busyProvider: ProviderName | null;
  onResetBreaker: (provider: ProviderName) => void;
  onTripBreaker: (provider: ProviderName) => void;
}

export function BreakersView({
  status,
  busyProvider,
  onResetBreaker,
  onTripBreaker,
}: BreakersViewProps) {
  const [now, setNow] = useState(() => Date.now());
  const breakers = status?.breakers ?? [];
  const hasOpen = breakers.some((b) => b.state === "OPEN");

  useEffect(() => {
    if (!hasOpen) return;
    const id = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [hasOpen]);

  return (
    <div className="ys-fade-in pt-8 pb-16 space-y-14">
      <div className="border-b border-[var(--line)] pb-6">
        <div className="text-xs font-mono text-[var(--fg-muted)] mb-2">
          Circuit Breakers
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#F5F2EB]">
          Fail-Fast Controls
        </h1>
      </div>

      <section className="divide-y divide-[var(--line)] border-b border-[var(--line)]">
        {breakers.length === 0 ? (
          <div className="py-12 text-sm text-[var(--fg-muted)]">
            Loading breaker states...
          </div>
        ) : (
          breakers.map((b) => {
            const isOpen = b.state === "OPEN";
            const isHalf = b.state === "HALF_OPEN";
            const isBusy = busyProvider === b.provider;
            const remainingMs =
              isOpen && b.openedAt
                ? Math.max(0, b.cooldownMs - (now - b.openedAt))
                : b.remainingCooldownMs;
            const cooldownPct =
              isOpen && b.cooldownMs > 0
                ? Math.min(100, Math.round((remainingMs / b.cooldownMs) * 100))
                : 0;
            const errorRate =
              b.totalCalls > 0
                ? `${Math.round((b.totalFailures / b.totalCalls) * 100)}%`
                : "0%";

            const slots = Array.from(
              { length: Math.max(b.failureThreshold, 1) },
              (_, i) => i < b.failureCount,
            );

            return (
              <div
                key={b.provider}
                className="py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
              >
                <div className="lg:col-span-5 space-y-3">
                  <div className="flex items-baseline gap-3">
                    <h2 className="text-3xl font-bold tracking-tight capitalize text-[#F5F2EB]">
                      {b.provider}
                    </h2>
                    <span
                      className={`text-xs font-mono font-semibold ${
                        isOpen
                          ? "text-[#E53935]"
                          : isHalf
                            ? "text-[#F5F2EB]"
                            : "text-[#8FD694]"
                      }`}
                    >
                      {b.state}
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed text-[var(--fg-muted)] max-w-sm">
                    {isOpen
                      ? "Failing fast with HTTP 503 CIRCUIT_OPEN until cooldown completes."
                      : isHalf
                        ? "Allowing a single trial request to test upstream recovery."
                        : "Forwarding all requests normally to this provider."}
                  </p>
                  <div className="text-xs font-mono text-[var(--fg-muted)] pt-1 tabular-nums">
                    {b.configured ? "Key configured" : "Key missing"} · Changed{" "}
                    {formatRelativeTime(b.lastTransitionAt)}
                  </div>
                </div>

                <div className="lg:col-span-5 space-y-5">
                  <div>
                    <div className="flex items-center justify-between text-xs font-mono mb-2">
                      <span className="text-[var(--fg-muted)]">
                        Failure threshold
                      </span>
                      <span className="tabular-nums text-[#F5F2EB]">
                        {b.failureCount} / {b.failureThreshold}
                      </span>
                    </div>
                    <div className="flex gap-1.5">
                      {slots.map((failed, idx) => (
                        <div
                          key={idx}
                          className={`h-[3px] flex-1 transition-colors ${
                            failed ? "bg-[#E53935]" : "bg-white/15"
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  {isOpen && (
                    <div>
                      <div className="flex items-center justify-between text-xs font-mono mb-2">
                        <span className="text-[#E53935]">Cooldown</span>
                        <span className="tabular-nums text-[#E53935]">
                          {formatDuration(remainingMs)}
                        </span>
                      </div>
                      <div className="h-[2px] w-full bg-[#E53935]/20">
                        <div
                          className="h-full bg-[#E53935]"
                          style={{ width: `${cooldownPct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <dl className="grid grid-cols-4 gap-4 text-xs font-mono pt-1">
                    <div>
                      <dt className="text-[var(--fg-muted)]">Calls</dt>
                      <dd className="text-base text-[#F5F2EB] tabular-nums mt-0.5">
                        {b.totalCalls}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--fg-muted)]">Fails</dt>
                      <dd className="text-base text-[#F5F2EB] tabular-nums mt-0.5">
                        {b.totalFailures}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--fg-muted)]">Rate</dt>
                      <dd className="text-base text-[#F5F2EB] tabular-nums mt-0.5">
                        {errorRate}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--fg-muted)]">Last OK</dt>
                      <dd className="text-xs text-[#F5F2EB] tabular-nums mt-1.5">
                        {formatRelativeTime(b.lastSuccessAt)}
                      </dd>
                    </div>
                  </dl>

                  {b.lastError && (
                    <p className="text-xs font-mono text-[#E53935] break-words">
                      {b.lastError}
                    </p>
                  )}
                </div>

                <div className="lg:col-span-2 flex lg:flex-col items-center lg:items-end gap-4 pt-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      isOpen
                        ? onResetBreaker(b.provider)
                        : onTripBreaker(b.provider)
                    }
                    aria-label={
                      isOpen
                        ? `Reset ${b.provider} breaker`
                        : `Trip ${b.provider} breaker`
                    }
                    className={`relative w-12 h-6 rounded-full border transition-colors disabled:opacity-40 ${
                      isOpen
                        ? "bg-[#E53935] border-[#E53935]"
                        : "bg-transparent border-[var(--line-strong)]"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-[18px] h-[18px] rounded-full transition-transform duration-200 ease-out ${
                        isOpen
                          ? "translate-x-6 bg-[#050505]"
                          : "translate-x-0 bg-[#F5F2EB]"
                      }`}
                    />
                  </button>

                  <div className="flex lg:flex-col items-end gap-2 text-xs font-mono">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onTripBreaker(b.provider)}
                      className="text-[var(--fg-muted)] hover:text-[#E53935] transition-colors disabled:opacity-40 whitespace-nowrap"
                    >
                      Trip Open
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onResetBreaker(b.provider)}
                      className="text-[var(--fg-secondary)] hover:text-[#8FD694] transition-colors disabled:opacity-40 whitespace-nowrap"
                    >
                      Reset Closed
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </section>

      {status && (
        <section className="space-y-4">
          <h3 className="text-xs font-mono text-[var(--fg-muted)]">
            Default Resilience Policy
          </h3>
          <div className="overflow-x-auto border-y border-[var(--line)]">
            <table className="w-full text-xs font-mono">
              <thead>
                <tr className="border-b border-[var(--line)] text-left text-[var(--fg-muted)]">
                  <th className="py-3 pr-4 font-normal">Parameter</th>
                  <th className="py-3 pr-4 font-normal">Default</th>
                  <th className="py-3 font-normal">Behavior</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                <tr>
                  <td className="py-3.5 pr-4 text-[#F5F2EB]">timeoutMs</td>
                  <td className="py-3.5 pr-4 tabular-nums text-[#F5F2EB]">
                    {formatDuration(status.resilience.timeoutMs)}
                  </td>
                  <td className="py-3.5 font-sans text-[var(--fg-muted)]">
                    Per-attempt deadline before aborting with HTTP 504 GATEWAY_TIMEOUT
                  </td>
                </tr>
                <tr>
                  <td className="py-3.5 pr-4 text-[#F5F2EB]">maxAttempts</td>
                  <td className="py-3.5 pr-4 tabular-nums text-[#F5F2EB]">
                    {status.resilience.maxAttempts}
                  </td>
                  <td className="py-3.5 font-sans text-[var(--fg-muted)]">
                    Maximum attempts per provider before triggering fallback or error
                  </td>
                </tr>
                <tr>
                  <td className="py-3.5 pr-4 text-[#F5F2EB]">retryDelayMs</td>
                  <td className="py-3.5 pr-4 tabular-nums text-[#F5F2EB]">
                    {formatDuration(status.resilience.retryDelayMs)}
                  </td>
                  <td className="py-3.5 font-sans text-[var(--fg-muted)]">
                    Delay interval between retry attempts
                  </td>
                </tr>
                <tr>
                  <td className="py-3.5 pr-4 text-[#F5F2EB]">
                    failureThreshold
                  </td>
                  <td className="py-3.5 pr-4 tabular-nums text-[#F5F2EB]">
                    {status.resilience.failureThreshold} failures
                  </td>
                  <td className="py-3.5 font-sans text-[var(--fg-muted)]">
                    Consecutive failures required to open the circuit
                  </td>
                </tr>
                <tr>
                  <td className="py-3.5 pr-4 text-[#F5F2EB]">cooldownMs</td>
                  <td className="py-3.5 pr-4 tabular-nums text-[#F5F2EB]">
                    {formatDuration(status.resilience.cooldownMs)}
                  </td>
                  <td className="py-3.5 font-sans text-[var(--fg-muted)]">
                    Duration before allowing a HALF_OPEN probe call
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
