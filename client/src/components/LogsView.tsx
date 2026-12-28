import { useEffect, useMemo, useState } from "react";
import { Search, Trash2, X } from "lucide-react";
import type { RequestLogEntry } from "@shared/types/gateway";
import { formatDuration, formatTimestamp } from "../lib/api";
import { describeLogPlain } from "../lib/models";
import { TraceWaterfall } from "./TraceWaterfall";
import { DarkCode } from "./DarkCode";

interface LogsViewProps {
  logs: RequestLogEntry[];
  selectedLogId: string | null;
  onSelectLog: (id: string | null) => void;
  onClearLogs: () => Promise<void>;
  onOpenPlayground: () => void;
}

type OutcomeFilter = "all" | "success" | "fallback" | "error";
type DrawerTab = "summary" | "trace" | "response" | "request";
type ViewMode = "plain" | "technical";

export function LogsView({
  logs,
  selectedLogId,
  onSelectLog,
  onClearLogs,
  onOpenPlayground,
}: LogsViewProps) {
  const [query, setQuery] = useState("");
  const [outcome, setOutcome] = useState<OutcomeFilter>("all");
  const [modelFilter, setModelFilter] = useState("all");
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("plain");
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("summary");

  useEffect(() => {
    if (!selectedLogId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onSelectLog(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedLogId, onSelectLog]);

  const models = useMemo(() => {
    const s = new Set<string>();
    logs.forEach((l) => s.add(l.requestedModel));
    return Array.from(s).sort();
  }, [logs]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((entry) => {
      if (outcome !== "all" && entry.outcome !== outcome) return false;
      if (modelFilter !== "all" && entry.requestedModel !== modelFilter) return false;
      if (!q) return true;
      return (
        entry.id.toLowerCase().includes(q) ||
        entry.requestedModel.toLowerCase().includes(q) ||
        (entry.finalProvider?.toLowerCase().includes(q) ?? false) ||
        (entry.errorCode?.toLowerCase().includes(q) ?? false) ||
        String(entry.httpStatus).includes(q)
      );
    });
  }, [logs, outcome, modelFilter, query]);

  const selectedLog = useMemo(
    () => logs.find((l) => l.id === selectedLogId) ?? null,
    [logs, selectedLogId],
  );

  const selectedPlain = useMemo(
    () => (selectedLog ? describeLogPlain(selectedLog) : null),
    [selectedLog],
  );

  const handleConfirmClear = async () => {
    setClearing(true);
    try {
      await onClearLogs();
      setConfirmClear(false);
      onSelectLog(null);
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="ys-fade-in pt-8 pb-16 space-y-8">
      <div className="border-b border-[var(--line)] pb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono text-[var(--fg-muted)] mb-2">
            Logs
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#F5F2EB]">
            Request Index
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-6">
          <div
            className="flex items-center gap-4 text-xs font-mono"
            role="tablist"
            aria-label="Log reading mode"
          >
            {(
              [
                { id: "plain", label: "Plain English" },
                { id: "technical", label: "Technical" },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                role="tab"
                aria-selected={viewMode === mode.id}
                data-active={viewMode === mode.id}
                onClick={() => {
                  setViewMode(mode.id);
                  if (mode.id === "plain" && drawerTab === "trace") {
                    setDrawerTab("summary");
                  } else if (mode.id === "technical" && drawerTab === "summary") {
                    setDrawerTab("trace");
                  }
                }}
                className={`ys-link whitespace-nowrap ${
                  viewMode === mode.id
                    ? "text-[#F5F2EB]"
                    : "text-[var(--fg-muted)] hover:text-[#F5F2EB]"
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <span className="text-xs font-mono text-[var(--fg-muted)] tabular-nums">
            {filtered.length} of {logs.length} calls
          </span>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-6 flex-1 min-w-0">
          <div className="relative flex-1 max-w-xs border-b border-[var(--line-strong)]">
            <Search className="w-3.5 h-3.5 text-[var(--fg-muted)] absolute left-0 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search model, code, ID..."
              className="w-full pl-6 py-2 text-xs font-mono bg-transparent text-[#F5F2EB] placeholder:text-[var(--fg-muted)] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-5 text-xs font-mono">
            {(
              [
                { id: "all", label: "All" },
                { id: "success", label: "Success" },
                { id: "fallback", label: "Fallback" },
                { id: "error", label: "Error" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-active={outcome === opt.id}
                onClick={() => setOutcome(opt.id)}
                className={`ys-link ${
                  outcome === opt.id
                    ? "text-[#F5F2EB]"
                    : "text-[var(--fg-muted)] hover:text-[#F5F2EB]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {models.length > 1 && (
            <select
              aria-label="Filter model"
              value={modelFilter}
              onChange={(e) => setModelFilter(e.target.value)}
              className="px-2 py-1.5 text-xs font-mono bg-[#0B0B0B] border border-[var(--line-strong)] text-[#F5F2EB] self-start"
            >
              <option value="all">All models</option>
              {models.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          )}
        </div>

        {logs.length > 0 && (
          <div className="shrink-0">
            {confirmClear ? (
              <div className="flex items-center gap-4 text-xs font-mono">
                <button
                  type="button"
                  disabled={clearing}
                  onClick={() => void handleConfirmClear()}
                  className="text-[#E53935] underline underline-offset-4 disabled:opacity-40"
                >
                  {clearing ? "Clearing..." : "Confirm clear"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="text-[var(--fg-muted)] hover:text-[#F5F2EB]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--fg-muted)] hover:text-[#E53935] transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear logs</span>
              </button>
            )}
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="py-16 border-y border-[var(--line)] text-center space-y-3">
          <p className="text-sm text-[#F5F2EB]">
            {logs.length === 0
              ? "No requests logged yet."
              : "No calls match the active filters."}
          </p>
          {logs.length === 0 && (
            <button
              type="button"
              onClick={onOpenPlayground}
              className="text-xs font-mono text-[#F5F2EB] underline underline-offset-4"
            >
              Open Playground
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto border-y border-[var(--line)]">
          {viewMode === "plain" ? (
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--line)] text-left font-mono text-[var(--fg-muted)]">
                  <th className="py-3 pr-4 font-normal">Time</th>
                  <th className="py-3 pr-4 font-normal">What happened</th>
                  <th className="py-3 pr-4 font-normal">Status</th>
                  <th className="py-3 font-normal text-right">Speed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {filtered.map((log) => {
                  const plain = describeLogPlain(log);
                  return (
                    <tr
                      key={log.id}
                      onClick={() => {
                        setDrawerTab("summary");
                        onSelectLog(log.id);
                      }}
                      className={`cursor-pointer transition-colors ${
                        log.id === selectedLogId
                          ? "bg-white/[0.06]"
                          : "hover:bg-white/[0.03]"
                      }`}
                    >
                      <td className="py-4 pr-4 font-mono tabular-nums text-[var(--fg-muted)] whitespace-nowrap align-top">
                        {formatTimestamp(log.timestamp)}
                      </td>
                      <td className="py-4 pr-4 text-[#F5F2EB] leading-relaxed min-w-[260px]">
                        <div>{plain.headline}</div>
                        <div className="text-[11px] font-mono text-[var(--fg-muted)] mt-0.5">
                          Asked {log.requestedModel}
                          {log.simulatedFault ? " · test fault active" : ""}
                        </div>
                      </td>
                      <td
                        className={`py-4 pr-4 font-mono whitespace-nowrap align-top ${
                          log.outcome === "error"
                            ? "text-[#E53935]"
                            : log.outcome === "fallback"
                              ? "text-[#F5F2EB]"
                              : "text-[#8FD694]"
                        }`}
                      >
                        {plain.statusLabel}
                      </td>
                      <td className="py-4 font-mono text-right tabular-nums text-[var(--fg-secondary)] whitespace-nowrap align-top">
                        {formatDuration(log.durationMs)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-xs font-mono">
              <thead>
                <tr className="border-b border-[var(--line)] text-left text-[var(--fg-muted)]">
                  <th className="py-3 pr-4 font-normal">Time</th>
                  <th className="py-3 pr-4 font-normal">Model</th>
                  <th className="py-3 pr-4 font-normal">Route</th>
                  <th className="py-3 pr-4 font-normal">Outcome</th>
                  <th className="py-3 pr-4 font-normal text-right">HTTP</th>
                  <th className="py-3 pr-4 font-normal text-right">Attempts</th>
                  <th className="py-3 font-normal text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {filtered.map((log) => (
                  <tr
                    key={log.id}
                    onClick={() => {
                      setDrawerTab("trace");
                      onSelectLog(log.id);
                    }}
                    className={`cursor-pointer transition-colors ${
                      log.id === selectedLogId
                        ? "bg-white/[0.06]"
                        : "hover:bg-white/[0.03]"
                    }`}
                  >
                    <td className="py-3.5 pr-4 tabular-nums text-[var(--fg-muted)] whitespace-nowrap">
                      {formatTimestamp(log.timestamp)}
                    </td>
                    <td className="py-3.5 pr-4 text-[#F5F2EB] whitespace-nowrap">
                      {log.requestedModel}
                      {log.simulatedFault ? ` · ${log.simulatedFault}` : ""}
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
                      {log.outcome}
                      {log.errorCode ? ` · ${log.errorCode}` : ""}
                    </td>
                    <td className="py-3.5 pr-4 text-right tabular-nums text-[var(--fg-secondary)]">
                      {log.httpStatus}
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
          )}
        </div>
      )}

      {selectedLog && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Request trace details"
        >
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
            onClick={() => onSelectLog(null)}
            aria-hidden="true"
          />
          <div className="ys-drawer relative z-10 w-full max-w-2xl h-full bg-[#090909] border-l border-[var(--line-strong)] flex flex-col">
            <div className="px-6 py-5 border-b border-[var(--line)] flex items-start justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <h3 className="text-base font-mono font-semibold text-[#F5F2EB]">
                    {selectedLog.requestedModel}
                  </h3>
                  <span
                    className={`text-xs font-mono ${
                      selectedLog.outcome === "error"
                        ? "text-[#E53935]"
                        : selectedLog.outcome === "fallback"
                          ? "text-[#F5F2EB]"
                          : "text-[#8FD694]"
                    }`}
                  >
                    {viewMode === "plain" && selectedPlain
                      ? selectedPlain.statusLabel
                      : `${selectedLog.outcome} · ${selectedLog.httpStatus}`}
                  </span>
                </div>
                <div className="mt-1 text-xs font-mono text-[var(--fg-muted)] tabular-nums truncate">
                  {selectedLog.id} · {formatTimestamp(selectedLog.timestamp)} ·{" "}
                  {formatDuration(selectedLog.durationMs)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectLog(null)}
                aria-label="Close trace drawer"
                className="p-1.5 text-[var(--fg-muted)] hover:text-[#F5F2EB] transition-colors shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 pt-3 pb-3 border-b border-[var(--line)] flex items-center gap-6 text-xs font-mono shrink-0 overflow-x-auto">
              {(
                [
                  { id: "summary", label: "Summary" },
                  { id: "trace", label: "Waterfall" },
                  { id: "response", label: "Response" },
                  { id: "request", label: "Request" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-active={drawerTab === item.id}
                  onClick={() => setDrawerTab(item.id)}
                  className={`ys-link whitespace-nowrap ${
                    drawerTab === item.id
                      ? "text-[#F5F2EB]"
                      : "text-[var(--fg-muted)] hover:text-[#F5F2EB]"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {drawerTab === "summary" && selectedPlain && (
                <div className="space-y-8">
                  <div className="space-y-2 pb-6 border-b border-[var(--line)]">
                    <div className="text-xs font-mono text-[var(--fg-muted)]">
                      What happened
                    </div>
                    <p className="text-base leading-relaxed text-[#F5F2EB]">
                      {selectedPlain.headline}
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div className="text-xs font-mono text-[var(--fg-muted)]">
                      Step-by-step
                    </div>
                    <ol className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
                      {selectedPlain.stepsSummary.map((line, index) => (
                        <li
                          key={`${index}-${line.slice(0, 12)}`}
                          className="py-3.5 flex items-start gap-4 text-sm leading-relaxed text-[var(--fg-secondary)]"
                        >
                          <span className="font-mono text-xs text-[var(--fg-muted)] tabular-nums pt-0.5 shrink-0">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <span>{line}</span>
                        </li>
                      ))}
                    </ol>
                  </div>

                  <div className="flex flex-wrap items-center gap-6 text-xs font-mono pt-1">
                    <button
                      type="button"
                      onClick={() => setDrawerTab("trace")}
                      className="text-[#F5F2EB] underline underline-offset-4 hover:opacity-80"
                    >
                      View technical waterfall
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrawerTab("response")}
                      className="text-[var(--fg-muted)] hover:text-[#F5F2EB]"
                    >
                      Inspect raw response
                    </button>
                  </div>
                </div>
              )}
              {drawerTab === "trace" && (
                <TraceWaterfall
                  steps={selectedLog.steps}
                  attemptDetails={selectedLog.attemptDetails}
                  totalDurationMs={selectedLog.durationMs}
                />
              )}
              {drawerTab === "response" && (
                <DarkCode
                  value={selectedLog.responseBody}
                  label={`RESPONSE · HTTP ${selectedLog.httpStatus}`}
                  maxHeightClass="max-h-none"
                />
              )}
              {drawerTab === "request" && (
                <DarkCode
                  value={selectedLog.requestBody}
                  label="REQUEST PAYLOAD"
                  maxHeightClass="max-h-none"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
