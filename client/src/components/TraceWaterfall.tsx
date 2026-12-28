import { useEffect, useRef } from "react";
import gsap from "gsap";
import type { TraceAttempt, TraceStep } from "@shared/types/gateway";
import { formatDuration } from "../lib/api";

interface TraceWaterfallProps {
  steps: TraceStep[];
  attemptDetails?: TraceAttempt[];
  totalDurationMs: number;
}

const STAGE_LABEL: Record<TraceStep["stage"], string> = {
  validation: "Validate",
  circuit_check: "Circuit",
  attempt: "Attempt",
  retry_wait: "Backoff",
  fallback: "Fallback",
  response: "Response",
  error: "Error",
};

export function TraceWaterfall({
  steps,
  attemptDetails,
  totalDurationMs,
}: TraceWaterfallProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const safeTotal = Math.max(totalDurationMs, 1);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        el.querySelectorAll("[data-wf-row]"),
        { opacity: 0, x: -12 },
        {
          opacity: 1,
          x: 0,
          duration: 0.4,
          stagger: 0.045,
          ease: "power3.out",
          clearProps: "transform",
        },
      );
      gsap.fromTo(
        el.querySelectorAll("[data-wf-bar]"),
        { scaleX: 0 },
        {
          scaleX: 1,
          duration: 0.56,
          stagger: 0.045,
          ease: "expo.out",
          transformOrigin: "left center",
        },
      );
    }, el);
    return () => ctx.revert();
  }, [steps]);

  if (steps.length === 0) {
    return (
      <p className="text-sm text-[var(--fg-muted)] py-10 text-center">
        No execution trace recorded yet.
      </p>
    );
  }

  return (
    <div ref={wrapRef} className="space-y-8">
      <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
        {steps.map((step, idx) => {
          const duration = step.durationMs ?? 0;
          const startMs = Math.max(0, step.timestampMs - duration);
          const leftPct = Math.min(95, (startMs / safeTotal) * 100);
          const widthPct =
            duration > 0
              ? Math.max(3, Math.min(100 - leftPct, (duration / safeTotal) * 100))
              : 2;

          const barColor =
            step.status === "error"
              ? "#E53935"
              : step.status === "warn"
                ? "rgba(245, 242, 235, 0.65)"
                : "#F5F2EB";

          return (
            <div
              key={`${step.id}-${idx}`}
              data-wf-row
              className="py-4 hover:bg-white/[0.025] transition-colors"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <span className="text-sm font-medium text-[#F5F2EB]">
                      {step.label}
                    </span>
                    <span className="text-[11px] font-mono text-[var(--fg-muted)]">
                      {STAGE_LABEL[step.stage]}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--fg-muted)] mt-1 break-words">
                    {step.detail}
                  </p>
                </div>
                <div className="text-right font-mono tabular-nums text-xs shrink-0">
                  <div
                    className={
                      step.status === "error"
                        ? "text-[#E53935]"
                        : "text-[#F5F2EB]"
                    }
                  >
                    {step.durationMs !== undefined
                      ? formatDuration(step.durationMs)
                      : "0 ms"}
                  </div>
                  <div className="text-[var(--fg-muted)] mt-0.5">
                    +{formatDuration(step.timestampMs)}
                  </div>
                </div>
              </div>

              <div className="mt-3 relative h-[2px] w-full bg-white/10">
                <div
                  data-wf-bar
                  className="absolute top-0 bottom-0"
                  style={{
                    left: `${leftPct}%`,
                    width: `${widthPct}%`,
                    backgroundColor: barColor,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {attemptDetails && attemptDetails.length > 0 && (
        <div>
          <div className="text-xs font-mono text-[var(--fg-muted)] mb-3">
            Attempts ({attemptDetails.length})
          </div>
          <div className="overflow-x-auto border-y border-[var(--line)]">
            <table className="w-full text-xs font-mono">
              <thead>
                <tr className="border-b border-[var(--line)] text-left text-[var(--fg-muted)]">
                  <th className="py-2.5 pr-4 font-normal">#</th>
                  <th className="py-2.5 pr-4 font-normal">Route</th>
                  <th className="py-2.5 pr-4 font-normal">Result</th>
                  <th className="py-2.5 text-right font-normal">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {attemptDetails.map((att, idx) => (
                  <tr key={`${att.provider}-${att.model}-${att.attempt}-${idx}`}>
                    <td className="py-2.5 pr-4 tabular-nums text-[var(--fg-muted)]">
                      {att.attempt}
                    </td>
                    <td className="py-2.5 pr-4 text-[#F5F2EB] whitespace-nowrap">
                      {att.provider} / {att.model}
                    </td>
                    <td
                      className={`py-2.5 pr-4 ${
                        att.status === "ok"
                          ? "text-[#8FD694]"
                          : "text-[#E53935]"
                      }`}
                    >
                      {att.status === "ok" ? "OK" : (att.errorCode ?? "ERR")}
                    </td>
                    <td className="py-2.5 text-right tabular-nums text-[#F5F2EB] whitespace-nowrap">
                      {formatDuration(att.durationMs)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
