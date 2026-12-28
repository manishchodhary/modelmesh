import { useState } from "react";
import {
  ArrowRightLeft,
  Check,
  Copy,
  RotateCcw,
  Shield,
  Sparkles,
  X,
} from "lucide-react";
import type { ChatMessage, ModelName } from "@shared/types/gateway";
import {
  WORK_CATEGORIES,
  getAdvisorRecommendation,
  type CustomModelEntry,
  type WorkCategory,
} from "../lib/models";
import {
  buildCompactHandoffBrief,
  formatTokenCount,
  getAlternateModel,
  type TokenBudgetState,
} from "../lib/tokens";

export type AdvisorTab = "match" | "handoff" | "checklist";

interface AdvisorColumnProps {
  prompt: string;
  conversation: ChatMessage[];
  activeModel: ModelName;
  onSelectModel: (model: ModelName) => void;
  onFailoverWithContext: (targetModel: ModelName, brief: string) => void;
  category: WorkCategory;
  onChangeCategory: (c: WorkCategory) => void;
  activeTab: AdvisorTab;
  onChangeTab: (tab: AdvisorTab) => void;
  tokenState: TokenBudgetState;
  onUpdateBudget: (budget: number) => void;
  onResetTokenUsage: () => void;
  customModels: CustomModelEntry[];
  checkedIds: string[];
  onToggleCheck: (id: string) => void;
  onClose: () => void;
  onOpenModels: () => void;
  sending: boolean;
}

export function AdvisorColumn({
  prompt,
  conversation,
  activeModel,
  onSelectModel,
  onFailoverWithContext,
  category,
  onChangeCategory,
  activeTab,
  onChangeTab,
  tokenState,
  onUpdateBudget,
  onResetTokenUsage,
  customModels,
  checkedIds,
  onToggleCheck,
  onClose,
  onOpenModels,
  sending,
}: AdvisorColumnProps) {
  const [copied, setCopied] = useState(false);
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState(String(tokenState.budget));

  const remaining = Math.max(0, tokenState.budget - tokenState.usedTotal);
  const usedPct = Math.min(
    100,
    tokenState.budget > 0
      ? Math.round((tokenState.usedTotal / tokenState.budget) * 100)
      : 0,
  );
  const lowBudget = remaining / Math.max(1, tokenState.budget) < 0.2;

  const rec = getAdvisorRecommendation(prompt, category, customModels, {
    lowBudget,
    turnCount: conversation.length,
  });

  const availableModels = [
    "gemini-3.5-flash-lite",
    ...customModels
      .filter((m) => m.provider !== "ollama")
      .map((m) => m.modelName),
  ];
  const alternateModel = getAlternateModel(activeModel, availableModels);
  const handoff = buildCompactHandoffBrief(
    conversation,
    alternateModel ?? "your backup model",
    lowBudget ? "budget" : "manual",
  );

  const checklistTotal = rec.securityItems.length + rec.nextFunctions.length;
  const checklistDone = [...rec.securityItems, ...rec.nextFunctions].filter(
    (item) => checkedIds.includes(item.id),
  ).length;

  const handleCopyBrief = async () => {
    try {
      await navigator.clipboard.writeText(handoff.brief);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleSaveBudget = () => {
    const num = Number(budgetDraft.replace(/[^\d]/g, ""));
    if (Number.isFinite(num) && num >= 500) {
      onUpdateBudget(Math.round(num));
    } else {
      setBudgetDraft(String(tokenState.budget));
    }
    setEditingBudget(false);
  };

  const lastTotal = tokenState.lastInput + tokenState.lastOutput;

  return (
    <aside
      aria-label="Suggestions and advisor"
      className="w-full xl:w-[340px] shrink-0 bg-[#080808]/95 backdrop-blur-xl border-l border-[var(--line)] flex flex-col h-full overflow-hidden"
    >

      <div className="h-14 px-5 border-b border-[var(--line)] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-mono font-semibold text-[#F5F2EB]">
            Suggestions
          </span>
          <span className="text-[11px] font-mono text-[var(--fg-muted)] truncate">
            · {rec.categoryLabel}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close suggestions panel"
          className="p-1 text-[var(--fg-muted)] hover:text-[#F5F2EB] transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div
        className="px-5 pt-3 pb-3 border-b border-[var(--line)] flex items-center gap-5 text-xs font-mono shrink-0"
        role="tablist"
        aria-label="Suggestions views"
      >
        {(
          [
            { id: "match", label: "Models" },
            { id: "handoff", label: "Handoff" },
            { id: "checklist", label: `Checks ${checklistDone}/${checklistTotal}` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            data-active={activeTab === tab.id}
            onClick={() => onChangeTab(tab.id)}
            className={`ys-link whitespace-nowrap tabular-nums ${
              activeTab === tab.id
                ? "text-[#F5F2EB]"
                : "text-[var(--fg-muted)] hover:text-[#F5F2EB]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">

        {activeTab === "match" && (
          <>
            <div>
              <div className="flex items-center justify-between text-[11px] font-mono text-[var(--fg-muted)] mb-2.5">
                <span>Chat context focus</span>
                <span>{conversation.length} msgs</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {WORK_CATEGORIES.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeCategory(opt.id)}
                    className={`px-2.5 py-1 text-[11px] font-mono border transition-colors whitespace-nowrap ${
                      category === opt.id
                        ? "bg-[#F5F2EB] text-[#050505] border-[#F5F2EB] font-semibold"
                        : "border-[var(--line)] text-[var(--fg-muted)] hover:text-[#F5F2EB] hover:border-[var(--line-strong)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {lowBudget && (
              <div className="border border-[#E53935]/40 bg-[#E53935]/8 px-3.5 py-2.5 text-[11px] font-mono text-[#F5F2EB] leading-relaxed">
                Low budget ({formatTokenCount(remaining)} est. left). Preferring{" "}
                <span className="text-[#8FD694]">gemini-3.5-flash-lite</span>{" "}
                or compact handoff.
              </div>
            )}

            <section className="space-y-3">
              <div className="flex items-center justify-between text-[11px] font-mono text-[var(--fg-muted)]">
                <span>Available live models</span>
                <span>Fit</span>
              </div>

              <div className="space-y-3">
                {rec.rankedModels.map((entry) => {
                  const isActive = activeModel === entry.model;
                  return (
                    <div
                      key={entry.model}
                      className={`p-3.5 border transition-colors space-y-2 ${
                        isActive
                          ? "border-[#F5F2EB]/45 bg-white/[0.04]"
                          : "border-[var(--line)] hover:border-[var(--line-strong)]"
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-mono font-semibold text-[#F5F2EB] truncate">
                          {entry.model}
                        </span>
                        <span className="text-xs font-mono tabular-nums text-[#8FD694] shrink-0">
                          {entry.fitScore}%
                        </span>
                      </div>

                      <div className="text-[11px] font-mono text-[var(--fg-muted)]">
                        {entry.badge} · {entry.speedLabel} · {entry.contextLabel}
                      </div>

                      <p className="text-xs leading-relaxed text-[var(--fg-secondary)]">
                        {entry.reason}
                      </p>

                      <div className="pt-1 flex items-center justify-between gap-3">
                        {isActive ? (
                          <span className="text-[11px] font-mono text-[#8FD694]">
                            Active in chat
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onSelectModel(entry.model)}
                            className="text-[11px] font-mono text-[#F5F2EB] underline underline-offset-4 hover:opacity-80"
                          >
                            Switch to {entry.model}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="pt-4 border-t border-[var(--line)] space-y-3">
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className="text-[var(--fg-muted)]">
                  Your saved models ({customModels.length})
                </span>
                <button
                  type="button"
                  onClick={onOpenModels}
                  className="text-[#F5F2EB] hover:opacity-80 underline underline-offset-4"
                >
                  Manage
                </button>
              </div>

              {customModels.length === 0 ? (
                <p className="text-xs leading-relaxed text-[var(--fg-muted)]">
                  Add Anthropic, Groq, Mistral, or Ollama in{" "}
                  <button
                    type="button"
                    onClick={onOpenModels}
                    className="text-[#F5F2EB] underline underline-offset-4"
                  >
                    Models
                  </button>{" "}
                  to compare them alongside live routes.
                </p>
              ) : (
                <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
                  {(rec.matchingCustom.length > 0
                    ? rec.matchingCustom
                    : customModels.slice(0, 3)
                  ).map((m) => (
                    <div key={m.id} className="py-2.5 space-y-1">
                      <div className="flex items-baseline justify-between gap-2 font-mono text-xs">
                        <span className="text-[#F5F2EB] truncate">
                          {m.modelName}
                        </span>
                        <span className="text-[10px] text-[var(--fg-muted)] shrink-0">
                          {m.provider}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--fg-muted)] truncate">
                        {m.bestFor}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {activeTab === "handoff" && (
          <>
            <section className="space-y-3 pb-5 border-b border-[var(--line)]">
              <div className="flex items-center justify-between text-[11px] font-mono text-[var(--fg-muted)]">
                <span>Session tokens (est.)</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setBudgetDraft(String(tokenState.budget));
                      setEditingBudget((v) => !v);
                    }}
                    className="hover:text-[#F5F2EB]"
                  >
                    {editingBudget ? "Cancel" : "Edit limit"}
                  </button>
                  <button
                    type="button"
                    onClick={onResetTokenUsage}
                    aria-label="Reset session token usage"
                    title="Reset session usage"
                    className="hover:text-[#F5F2EB]"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {editingBudget && (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={500}
                    step={1000}
                    value={budgetDraft}
                    onChange={(e) => setBudgetDraft(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#050505] border border-[var(--line-strong)] text-[#F5F2EB] focus:outline-none focus:border-[#F5F2EB]"
                  />
                  <button
                    type="button"
                    onClick={handleSaveBudget}
                    className="px-3 py-1.5 text-xs font-mono bg-[#F5F2EB] text-[#050505] font-semibold"
                  >
                    Save
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4 pt-1">
                <div>
                  <div className="text-[11px] font-mono text-[var(--fg-muted)]">
                    Last query
                  </div>
                  <div className="text-lg font-mono font-semibold text-[#F5F2EB] tabular-nums mt-0.5">
                    ~{formatTokenCount(lastTotal)}
                  </div>
                  <div className="text-[10px] font-mono text-[var(--fg-muted)] tabular-nums">
                    {formatTokenCount(tokenState.lastInput)} in ·{" "}
                    {formatTokenCount(tokenState.lastOutput)} out
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-mono text-[var(--fg-muted)]">
                    Remaining
                  </div>
                  <div
                    className={`text-lg font-mono font-semibold tabular-nums mt-0.5 ${
                      lowBudget ? "text-[#E53935]" : "text-[#8FD694]"
                    }`}
                  >
                    ~{formatTokenCount(remaining)}
                  </div>
                  <div className="text-[10px] font-mono text-[var(--fg-muted)] tabular-nums">
                    of {formatTokenCount(tokenState.budget)} ({usedPct}% used)
                  </div>
                </div>
              </div>

              <div className="h-[2px] w-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    lowBudget ? "bg-[#E53935]" : "bg-[#F5F2EB]"
                  }`}
                  style={{ width: `${usedPct}%` }}
                />
              </div>

              <p className="text-[11px] leading-relaxed text-[var(--fg-muted)]">
                Calculated client-side (~4 chars/token) since `/api/chat` does
                not return billing token counts.
              </p>
            </section>

            <section className="space-y-3">
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className="text-[#F5F2EB]">Context handoff packet</span>
                {handoff.savedTokens > 0 && (
                  <span className="text-[#8FD694] tabular-nums">
                    saves ~{formatTokenCount(handoff.savedTokens)} tok
                  </span>
                )}
              </div>

              <p className="text-xs leading-relaxed text-[var(--fg-secondary)]">
                When a provider fails or tokens run out, pass this compact
                summary instead of full history so the new model keeps your goal
                and latest step with minimal token cost.
              </p>

              <pre className="p-3 bg-[#050505] border border-[var(--line)] text-[11px] font-mono text-[var(--fg-secondary)] whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
                {handoff.brief}
              </pre>

              <div className="space-y-2 pt-1">
                {alternateModel ? (
                  <button
                    type="button"
                    disabled={conversation.length === 0 || sending}
                    onClick={() =>
                      onFailoverWithContext(alternateModel, handoff.brief)
                    }
                    className="w-full py-2.5 px-3 bg-[#F5F2EB] text-[#050505] hover:bg-white disabled:opacity-35 text-xs font-mono font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>Continue on {alternateModel}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenModels}
                    className="w-full py-2.5 px-3 bg-[#F5F2EB] text-[#050505] hover:bg-white text-xs font-mono font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>Add a backup model</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={conversation.length === 0}
                  onClick={() => void handleCopyBrief()}
                  className="w-full py-2 px-3 border border-[var(--line-strong)] text-[#F5F2EB] hover:border-[#F5F2EB] disabled:opacity-35 text-xs font-mono flex items-center justify-center gap-2 transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#8FD694]" />
                      <span>Copied handoff packet</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy for any external model</span>
                    </>
                  )}
                </button>
              </div>
            </section>

            <section className="pt-4 border-t border-[var(--line)] space-y-2">
              <div className="text-[11px] font-mono text-[var(--fg-muted)]">
                Best practice flow
              </div>
              <ol className="space-y-1.5 text-[11px] leading-relaxed text-[var(--fg-secondary)]">
                <li>1. Keep last 2–3 turns verbatim + summarize older turns.</li>
                <li>2. On 502/timeout, auto-replay the packet on backup model.</li>
                <li>3. In production, store summaries server-side by thread ID.</li>
              </ol>
            </section>
          </>
        )}

        {activeTab === "checklist" && (
          <>
            <section className="space-y-3 pb-6 border-b border-[var(--line)]">
              <div className="flex items-center gap-2 text-xs font-mono text-[#F5F2EB]">
                <Shield className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
                <span>Security to add</span>
              </div>

              <div className="space-y-2.5">
                {rec.securityItems.map((item) => {
                  const checked = checkedIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onToggleCheck(item.id)}
                      className="w-full text-left flex items-start gap-2.5 group"
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 shrink-0 border flex items-center justify-center transition-colors ${
                          checked
                            ? "bg-[#8FD694] border-[#8FD694] text-[#050505]"
                            : "border-[var(--line-strong)] group-hover:border-[#F5F2EB]"
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </span>
                      <span className="min-w-0">
                        <span
                          className={`block text-xs font-medium ${
                            checked
                              ? "line-through text-[var(--fg-muted)]"
                              : "text-[#F5F2EB]"
                          }`}
                        >
                          {item.title}
                        </span>
                        <span className="block text-[11px] leading-relaxed text-[var(--fg-muted)] mt-0.5">
                          {item.detail}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-mono text-[#F5F2EB]">
                <Sparkles className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
                <span>What to build next</span>
              </div>

              <div className="space-y-2.5">
                {rec.nextFunctions.map((item) => {
                  const checked = checkedIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onToggleCheck(item.id)}
                      className="w-full text-left flex items-start gap-2.5 group"
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 shrink-0 border flex items-center justify-center transition-colors ${
                          checked
                            ? "bg-[#F5F2EB] border-[#F5F2EB] text-[#050505]"
                            : "border-[var(--line-strong)] group-hover:border-[#F5F2EB]"
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </span>
                      <span className="min-w-0">
                        <span
                          className={`block text-xs font-medium ${
                            checked
                              ? "line-through text-[var(--fg-muted)]"
                              : "text-[#F5F2EB]"
                          }`}
                        >
                          {item.title}
                        </span>
                        <span className="block text-[11px] leading-relaxed text-[var(--fg-muted)] mt-0.5">
                          {item.detail}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
