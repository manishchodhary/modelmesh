import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import type {
  GatewayStatusResponse,
  ProviderName,
  RequestLogEntry,
} from "@shared/types/gateway";
import { formatDuration, formatTimestamp, formatUptime } from "../lib/api";
import {
  RoutingFlowMockup,
  type SimulationScenario,
} from "./RoutingFlowMockup";
import { RollText } from "./RollText";

interface HomeOverviewProps {
  status: GatewayStatusResponse | null;
  logs: RequestLogEntry[];
  loading: boolean;
  onNavigate: (section: "playground" | "breakers" | "logs") => void;
  onInspectLog: (logId: string) => void;
  onResetBreaker: (provider: ProviderName) => void;
  onTripBreaker: (provider: ProviderName) => void;
  busyProvider: ProviderName | null;
}

const CAPABILITIES = [
  {
    index: "01",
    title: "Schema Validation",
    detail: "Every POST /api/chat payload is verified with Zod before hitting an upstream model.",
  },
  {
    index: "02",
    title: "Retry Backoff",
    detail: "Transient upstream failures trigger timed retries with per-request attempt overrides.",
  },
  {
    index: "03",
    title: "Circuit Breakers",
    detail: "Repeated failures open the provider circuit to fail fast with HTTP 503 during cooldown.",
  },
  {
    index: "04",
    title: "Automatic Fallback",
    detail: "Errors or timeouts reroute to your configured backup model and normalize the response shape.",
  },
];

export function HomeOverview({
  status,
  logs,
  loading,
  onNavigate,
  onInspectLog,
  onResetBreaker,
  onTripBreaker,
  busyProvider,
}: HomeOverviewProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const flowRef = useRef<HTMLDivElement | null>(null);
  const [simTrigger, setSimTrigger] = useState<{
    id: number;
    scenario: SimulationScenario;
  } | null>(null);

  const summary = status?.summary;
  const breakers = status?.breakers ?? [];
  const openaiBreaker = breakers.find((b) => b.provider === "openai");
  const geminiBreaker = breakers.find((b) => b.provider === "gemini");
  const recentLogs = logs.slice(0, 7);

  const deliveryRate =
    summary && summary.totalRequests > 0
      ? Math.round(
          ((summary.successCount + summary.fallbackCount) /
            summary.totalRequests) *
            100,
        )
      : null;

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        el.querySelectorAll("[data-mask-line]"),
        { yPercent: 108 },
        {
          yPercent: 0,
          duration: 0.9,
          stagger: 0.08,
          ease: "expo.out",
          clearProps: "transform",
        },
      );
      gsap.fromTo(
        el.querySelectorAll("[data-fade]"),
        { opacity: 0, y: 16 },
        {
          opacity: 1,
          y: 0,
          duration: 0.72,
          delay: 0.18,
          stagger: 0.07,
          ease: "power3.out",
          clearProps: "transform",
        },
      );
    }, el);
    return () => ctx.revert();
  }, []);

  const handleWatchFailover = () => {
    setSimTrigger((prev) => ({
      id: (prev?.id ?? 0) + 1,
      scenario: "failover",
    }));
    flowRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <div ref={rootRef} className="space-y-20 pb-16">

      <section className="pt-12 sm:pt-20 pb-4 max-w-5xl">
        <div
          data-fade
          className="text-xs font-mono text-[var(--fg-muted)] mb-7"
        >
          ModelMesh — Free Gemini Starter &amp; BYOK Gateway
        </div>

        <h1 className="text-[clamp(2.75rem,7.2vw,6.25rem)] font-bold leading-[0.95] tracking-[-0.045em] text-[#F5F2EB]">
          <span className="block overflow-hidden pb-1">
            <span data-mask-line className="block">
              Route without
            </span>
          </span>
          <span className="block overflow-hidden pb-2">
            <span data-mask-line className="block text-[var(--fg-secondary)]">
              interruption.
            </span>
          </span>
        </h1>

        <div
          data-fade
          className="mt-10 flex flex-col sm:flex-row sm:items-end justify-between gap-8 max-w-4xl"
        >
          <p className="text-base leading-relaxed text-[var(--fg-secondary)] max-w-md">
            Start immediately with the free Gemini model, then add your own
            OpenAI, Claude, Groq, Mistral, or DeepSeek keys for retries, circuit
            breakers, and automatic fallback.
          </p>

          <div className="flex flex-wrap items-center gap-6 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate("playground")}
              className="group inline-flex items-center gap-2.5 px-6 py-3 text-sm font-semibold bg-[#F5F2EB] text-[#050505] hover:bg-white transition-colors whitespace-nowrap shrink-0"
            >
              <RollText text="Open Playground" />
              <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
            </button>

            <button
              type="button"
              onClick={handleWatchFailover}
              className="group text-sm font-medium text-[var(--fg-secondary)] hover:text-[#F5F2EB] underline underline-offset-8 decoration-white/25 hover:decoration-[#F5F2EB] transition-colors whitespace-nowrap shrink-0"
            >
              <RollText text="Watch failover" />
            </button>
          </div>
        </div>
      </section>

      <section ref={flowRef} data-fade>
        <RoutingFlowMockup
          openaiBreaker={openaiBreaker}
          geminiBreaker={geminiBreaker}
          externalTrigger={simTrigger}
        />
      </section>

      <section
        data-fade
        aria-label="Gateway summary metrics"
        className="grid grid-cols-2 lg:grid-cols-4 border-y border-[var(--line)] divide-y lg:divide-y-0 lg:divide-x divide-[var(--line)]"
      >
        <div className="py-7 lg:pr-8">
          <div className="text-xs font-mono text-[var(--fg-muted)]">
            Requests
          </div>
          <div className="mt-3 text-3xl sm:text-4xl font-semibold font-mono tabular-nums tracking-tight text-[#F5F2EB]">
            {loading && !status ? "—" : (summary?.totalRequests ?? 0)}
          </div>
          <div className="mt-1.5 text-xs font-mono text-[var(--fg-muted)] tabular-nums">
            {summary
              ? `${summary.successCount} primary · ${summary.errorCount} failed`
              : "Awaiting traffic"}
          </div>
        </div>

        <div className="py-7 lg:px-8">
          <div className="text-xs font-mono text-[var(--fg-muted)]">
            Delivery
          </div>
          <div className="mt-3 text-3xl sm:text-4xl font-semibold font-mono tabular-nums tracking-tight text-[#F5F2EB]">
            {loading && !status
              ? "—"
              : deliveryRate === null
                ? "—"
                : `${deliveryRate}%`}
          </div>
          <div className="mt-1.5 text-xs font-mono text-[var(--fg-muted)]">
            Primary + fallback
          </div>
        </div>

        <div className="py-7 lg:px-8">
          <div className="text-xs font-mono text-[var(--fg-muted)]">
            Fallbacks
          </div>
          <div className="mt-3 text-3xl sm:text-4xl font-semibold font-mono tabular-nums tracking-tight text-[#F5F2EB]">
            {loading && !status ? "—" : (summary?.fallbackCount ?? 0)}
          </div>
          <div className="mt-1.5 text-xs font-mono text-[var(--fg-muted)]">
            Rerouted to Gemini
          </div>
        </div>

        <div className="py-7 lg:pl-8">
          <div className="text-xs font-mono text-[var(--fg-muted)]">
            Avg Latency
          </div>
          <div className="mt-3 text-3xl sm:text-4xl font-semibold font-mono tabular-nums tracking-tight text-[#F5F2EB]">
            {loading && !status
              ? "—"
              : summary && summary.totalRequests > 0
                ? formatDuration(summary.avgLatencyMs)
                : "—"}
          </div>
          <div className="mt-1.5 text-xs font-mono text-[var(--fg-muted)] tabular-nums">
            {status ? `Uptime ${formatUptime(status.uptimeMs)}` : "Measuring"}
          </div>
        </div>
      </section>

      <section data-fade className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-4">
          <h2 className="text-xs font-mono text-[var(--fg-muted)]">
            Pipeline
          </h2>
          <p className="mt-3 text-2xl font-semibold tracking-tight text-[#F5F2EB] leading-snug">
            Four guards between every prompt and response.
          </p>
        </div>

        <div className="lg:col-span-8 divide-y divide-[var(--line)] border-t border-b border-[var(--line)]">
          {CAPABILITIES.map((item) => (
            <div
              key={item.index}
              className="group py-6 grid grid-cols-12 gap-4 items-baseline transition-colors hover:bg-white/[0.02]"
            >
              <span className="col-span-2 sm:col-span-1 text-xs font-mono text-[var(--fg-muted)]">
                {item.index}
              </span>
              <h3 className="col-span-10 sm:col-span-4 text-lg font-semibold text-[#F5F2EB] transition-transform duration-300 group-hover:translate-x-1.5">
                {item.title}
              </h3>
              <p className="col-span-10 col-start-3 sm:col-span-7 sm:col-start-auto text-sm leading-relaxed text-[var(--fg-muted)]">
                {item.detail}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section data-fade className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-xs font-mono text-[var(--fg-muted)]">
            Circuit Breakers
          </h2>
          <button
            type="button"
            onClick={() => onNavigate("breakers")}
            className="inline-flex items-center gap-1 text-xs font-mono text-[var(--fg-secondary)] hover:text-[#F5F2EB] transition-colors whitespace-nowrap"
          >
            <span>Configure</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
          {breakers.length === 0 ? (
            <div className="py-6 text-sm text-[var(--fg-muted)]">
              Loading provider states...
            </div>
          ) : (
            breakers.map((b) => {
              const isOpen = b.state === "OPEN";
              const isBusy = busyProvider === b.provider;
              return (
                <div
                  key={b.provider}
                  className="py-6 flex flex-wrap items-center justify-between gap-6"
                >
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-3">
                      <span className="text-2xl font-semibold tracking-tight capitalize text-[#F5F2EB]">
                        {b.provider}
                      </span>
                      <span
                        className={`text-xs font-mono font-semibold ${
                          isOpen
                            ? "text-[#E53935]"
                            : b.state === "HALF_OPEN"
                              ? "text-[#F5F2EB]"
                              : "text-[#8FD694]"
                        }`}
                      >
                        {b.state}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-mono text-[var(--fg-muted)] tabular-nums">
                      {b.failureCount}/{b.failureThreshold} failures ·{" "}
                      {b.totalCalls} calls ·{" "}
                      {b.configured ? "Key configured" : "Key missing"}
                    </div>
                  </div>

                  <div className="flex items-center gap-5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        isOpen
                          ? onResetBreaker(b.provider)
                          : onTripBreaker(b.provider)
                      }
                      className={`text-xs font-mono underline underline-offset-4 transition-colors disabled:opacity-40 whitespace-nowrap ${
                        isOpen
                          ? "text-[#8FD694] hover:text-[#F5F2EB]"
                          : "text-[var(--fg-secondary)] hover:text-[#E53935]"
                      }`}
                    >
                      {isOpen ? "Reset Closed" : "Trip Open"}
                    </button>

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
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      <section data-fade className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-xs font-mono text-[var(--fg-muted)]">
            Recent Calls
          </h2>
          <button
            type="button"
            onClick={() => onNavigate("logs")}
            className="inline-flex items-center gap-1 text-xs font-mono text-[var(--fg-secondary)] hover:text-[#F5F2EB] transition-colors whitespace-nowrap"
          >
            <span>All logs ({logs.length})</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentLogs.length === 0 ? (
          <div className="py-10 border-y border-[var(--line)] text-sm text-[var(--fg-muted)] flex flex-wrap items-center justify-between gap-4">
            <span>No requests recorded yet.</span>
            <button
              type="button"
              onClick={() => onNavigate("playground")}
              className="text-xs font-mono text-[#F5F2EB] underline underline-offset-4"
            >
              Send first request
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto border-y border-[var(--line)]">
            <table className="w-full text-xs font-mono">
              <thead>
                <tr className="border-b border-[var(--line)] text-left text-[var(--fg-muted)]">
                  <th className="py-3 pr-4 font-normal">Time</th>
                  <th className="py-3 pr-4 font-normal">Model</th>
                  <th className="py-3 pr-4 font-normal">Route</th>
                  <th className="py-3 pr-4 font-normal">Outcome</th>
                  <th className="py-3 pr-4 font-normal text-right">Attempts</th>
                  <th className="py-3 font-normal text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {recentLogs.map((log) => (
                  <tr
                    key={log.id}
                    onClick={() => onInspectLog(log.id)}
                    className="cursor-pointer hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="py-3.5 pr-4 tabular-nums text-[var(--fg-muted)] whitespace-nowrap">
                      {formatTimestamp(log.timestamp)}
                    </td>
                    <td className="py-3.5 pr-4 text-[#F5F2EB] whitespace-nowrap">
                      {log.requestedModel}
                    </td>
                    <td className="py-3.5 pr-4 text-[var(--fg-secondary)] whitespace-nowrap">
                      {log.finalProvider ?? "—"}
                      {log.usedFallback ? " (fallback)" : ""}
                    </td>
                    <td
                      className={`py-3.5 pr-4 whitespace-nowrap ${
                        log.outcome === "error"
                          ? "text-[#E53935]"
                          : log.outcome === "fallback"
                            ? "text-[#F5F2EB]"
                            : "text-[#8FD694]"
                      }`}
                    >
                      {log.outcome} · {log.httpStatus}
                    </td>
                    <td className="py-3.5 pr-4 text-right tabular-nums text-[var(--fg-secondary)]">
                      {log.attempts}
                    </td>
                    <td className="py-3.5 text-right tabular-nums text-[#F5F2EB] whitespace-nowrap">
                      {formatDuration(log.durationMs)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
