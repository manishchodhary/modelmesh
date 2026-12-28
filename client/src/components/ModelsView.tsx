import { useState, type FormEvent } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Plus,
  Trash2,
} from "lucide-react";
import type {
  CircuitBreakerSnapshot,
  ModelConfigEntry,
  SavedApiKeyInfo,
  SavedUserModel,
  SupportedProviderId,
} from "@shared/types/gateway";
import {
  PROVIDER_CATALOG,
  type CatalogModelRecommendation,
  type ProviderPlanId,
} from "../lib/provider-catalog";

interface ModelsViewProps {
  builtInModels: ModelConfigEntry[];
  breakers: CircuitBreakerSnapshot[];
  savedKeys: SavedApiKeyInfo[];
  customModels: SavedUserModel[];
  onOpenKeyModal: (provider: SupportedProviderId, modelName?: string) => void;
  onDeleteKey: (provider: SupportedProviderId) => Promise<void>;
  onAddModel: (entry: Omit<SavedUserModel, "id" | "createdAt">) => Promise<void>;
  onDeleteModel: (id: string) => Promise<void>;
  onUseModelInChat: (modelName: string, provider: SupportedProviderId) => void;
}

export function ModelsView({
  builtInModels,
  breakers,
  savedKeys,
  customModels,
  onOpenKeyModal,
  onDeleteKey,
  onAddModel,
  onDeleteModel,
  onUseModelInChat,
}: ModelsViewProps) {
  const [selectedProviderId, setSelectedProviderId] =
    useState<SupportedProviderId>("gemini");
  const [selectedPlanId, setSelectedPlanId] = useState<ProviderPlanId>("free");

  const [showManualForm, setShowManualForm] = useState(false);
  const [manualProvider, setManualProvider] =
    useState<SupportedProviderId>("gemini");
  const [modelName, setModelName] = useState("");
  const [fallbackModel, setFallbackModel] = useState("");
  const [bestFor, setBestFor] = useState("Fast chat & general Q&A");
  const [speedCostNote, setSpeedCostNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const selectedProvider =
    PROVIDER_CATALOG.find((p) => p.id === selectedProviderId) ??
    PROVIDER_CATALOG[0];

  const activePlanValid = selectedProvider.availablePlans.some(
    (plan) => plan.id === selectedPlanId,
  );
  const effectivePlanId: ProviderPlanId = activePlanValid
    ? selectedPlanId
    : selectedProvider.availablePlans[0].id;

  const recommendedForPlan = selectedProvider.models.filter((m) =>
    m.plans.includes(effectivePlanId),
  );

  const handleSelectProvider = (id: SupportedProviderId) => {
    setSelectedProviderId(id);
    const next = PROVIDER_CATALOG.find((p) => p.id === id);
    if (
      next &&
      !next.availablePlans.some((plan) => plan.id === selectedPlanId)
    ) {
      setSelectedPlanId(next.availablePlans[0].id);
    }
  };

  const getKeyStatus = (providerId: string): {
    label: string;
    tone: "ok" | "warn" | "muted";
    saved?: SavedApiKeyInfo;
  } => {
    const saved = savedKeys.find((k) => k.provider === providerId);
    if (saved) {
      if (saved.needsReentry) {
        return { label: "Re-enter your key", tone: "warn", saved };
      }
      return { label: `Your key · ${saved.maskedPreview}`, tone: "ok", saved };
    }
    if (providerId === "ollama") {
      return { label: "Runs locally only", tone: "muted" };
    }
    const breaker = breakers.find((b) => b.provider === providerId);
    if (breaker?.configured) {
      return { label: "Server key available", tone: "ok" };
    }
    return { label: "Add your API key", tone: "muted" };
  };

  const selectedKeyStatus = getKeyStatus(selectedProvider.id);

  const isAlreadyAdded = (providerId: string, modelId: string): boolean => {
    const liveMatch = builtInModels.some(
      (m) => m.provider === providerId && m.model === modelId,
    );
    if (liveMatch) return true;
    return customModels.some(
      (m) =>
        m.provider.toLowerCase() === providerId.toLowerCase() &&
        m.modelName.toLowerCase() === modelId.toLowerCase(),
    );
  };

  const handleQuickAdd = async (rec: CatalogModelRecommendation) => {
    if (isAlreadyAdded(selectedProvider.id, rec.modelName)) return;
    await onAddModel({
      provider: selectedProvider.id as SupportedProviderId,
      modelName: rec.modelName,
      fallbackModel: rec.recommendedBackup,
      bestFor: rec.bestFor,
      speedCostNote: `${rec.speedLabel} · ${rec.costLabel}`,
      endpointNote: selectedProvider.envKeyName,
    });
  };

  const handleAddAllForPlan = async () => {
    for (const rec of recommendedForPlan) {
      if (!isAlreadyAdded(selectedProvider.id, rec.modelName)) {
        await handleQuickAdd(rec);
      }
    }
  };

  const missingInPlanCount = recommendedForPlan.filter(
    (rec) => !isAlreadyAdded(selectedProvider.id, rec.modelName),
  ).length;

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanModel = modelName.trim();
    if (!cleanModel) {
      setFormError("Enter a model ID.");
      return;
    }
    setFormError(null);
    await onAddModel({
      provider: manualProvider,
      modelName: cleanModel,
      fallbackModel: fallbackModel.trim(),
      bestFor: bestFor.trim() || "General tasks",
      speedCostNote: speedCostNote.trim() || "Custom tier",
      endpointNote: "Personal API key",
    });
    setModelName("");
    setSpeedCostNote("");
  };

  return (
    <div className="ys-fade-in pt-8 pb-16 space-y-12">

      <div className="border-b border-[var(--line)] pb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono text-[var(--fg-muted)] mb-2">
            Models &amp; API Keys
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#F5F2EB]">
            Pick Your Provider &amp; Plan
          </h1>
          <p className="text-sm text-[var(--fg-secondary)] mt-2 max-w-2xl">
            Choose your provider, select your plan, and paste your own API key
            safely. Every model you add appears right inside your Chat selector.
          </p>
        </div>
        <span className="text-xs font-mono text-[var(--fg-muted)] tabular-nums">
          {savedKeys.filter((k) => !k.needsReentry).length} keys saved ·{" "}
          {customModels.length} added models
        </span>
      </div>

      <section className="space-y-4">
        <h2 className="text-xs font-mono text-[var(--fg-muted)]">
          01 · Choose your AI provider
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {PROVIDER_CATALOG.map((item) => {
            const active = item.id === selectedProvider.id;
            const keyStatus = getKeyStatus(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  handleSelectProvider(item.id as SupportedProviderId)
                }
                className={`text-left p-4 border transition-colors flex flex-col justify-between gap-3 ${
                  active
                    ? "bg-[#F5F2EB]/[0.06] border-[#F5F2EB]"
                    : "bg-[#090909] border-[var(--line)] hover:border-[var(--line-strong)]"
                }`}
              >
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-[#F5F2EB]">
                    {item.displayName}
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--fg-muted)]">
                    {item.tagline}
                  </p>
                </div>

                <div className="text-[11px] font-mono">
                  <span
                    className={
                      keyStatus.tone === "ok"
                        ? "text-[#8FD694]"
                        : keyStatus.tone === "warn"
                          ? "text-[#E53935]"
                          : "text-[var(--fg-muted)]"
                    }
                  >
                    {keyStatus.label}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 border border-[var(--line-strong)] bg-[#0A0A0A] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-mono text-[var(--fg-muted)]">
              02 · Your {selectedProvider.displayName} key
            </span>
            <span
              className={`text-[11px] font-mono ${
                selectedKeyStatus.tone === "ok"
                  ? "text-[#8FD694]"
                  : selectedKeyStatus.tone === "warn"
                    ? "text-[#E53935]"
                    : "text-[var(--fg-muted)]"
              }`}
            >
              {selectedKeyStatus.saved
                ? selectedKeyStatus.saved.needsReentry
                  ? "Needs re-entry"
                  : "Encrypted"
                : selectedKeyStatus.tone === "ok"
                  ? "Server default"
                  : "Not added"}
            </span>
          </div>

          <p className="text-xs leading-relaxed text-[var(--fg-secondary)]">
            {selectedProvider.id === "ollama"
              ? "Ollama runs on your own machine rather than this hosted server. Pick OpenAI, Gemini, Anthropic, Groq, Mistral, or DeepSeek for live cloud chat."
              : selectedKeyStatus.saved
                ? `Saved key (${selectedKeyStatus.saved.maskedPreview}) is encrypted on the server and used privately for your requests.`
                : `Paste your own ${selectedProvider.displayName} API key once. It is encrypted with AES-256-GCM on the server and never exposed to the browser.`}
          </p>

          {selectedProvider.id !== "ollama" && (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() =>
                  onOpenKeyModal(selectedProvider.id as SupportedProviderId)
                }
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-mono font-semibold bg-[#F5F2EB] text-[#050505] hover:bg-white transition-colors"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>
                  {selectedKeyStatus.saved ? "Replace key" : "Add API key"}
                </span>
              </button>

              {selectedKeyStatus.saved && (
                <button
                  type="button"
                  onClick={() =>
                    void onDeleteKey(selectedProvider.id as SupportedProviderId)
                  }
                  className="text-xs font-mono text-[var(--fg-muted)] hover:text-[#E53935] transition-colors"
                >
                  Remove key
                </button>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 space-y-3">
          <h2 className="text-xs font-mono text-[var(--fg-muted)]">
            03 · Select your {selectedProvider.displayName} plan
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {selectedProvider.availablePlans.map((plan) => {
              const active = plan.id === effectivePlanId;
              return (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => setSelectedPlanId(plan.id)}
                  className={`text-left px-4 py-3.5 border transition-colors ${
                    active
                      ? "bg-[#F5F2EB] text-[#050505] border-[#F5F2EB]"
                      : "bg-transparent border-[var(--line-strong)] text-[#F5F2EB] hover:border-[#F5F2EB]"
                  }`}
                >
                  <div className="text-sm font-semibold">{plan.label}</div>
                  <div
                    className={`text-xs mt-0.5 ${
                      active ? "text-[#050505]/70" : "text-[var(--fg-muted)]"
                    }`}
                  >
                    {plan.hint}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--line)] pb-4">
          <h2 className="text-xs font-mono text-[var(--fg-muted)]">
            04 · Models you can use on this plan ({recommendedForPlan.length})
          </h2>

          {missingInPlanCount > 1 && (
            <button
              type="button"
              onClick={() => void handleAddAllForPlan()}
              className="inline-flex items-center gap-1.5 text-xs font-mono text-[#F5F2EB] underline underline-offset-4 hover:opacity-80 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add all {missingInPlanCount} to Chat</span>
            </button>
          )}
        </div>

        <div className="divide-y divide-[var(--line)] border-b border-[var(--line)]">
          {recommendedForPlan.map((rec) => {
            const added = isAlreadyAdded(selectedProvider.id, rec.modelName);

            return (
              <div
                key={rec.modelName}
                className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0 max-w-2xl">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <span className="text-base font-semibold text-[#F5F2EB]">
                      {rec.friendlyName}
                    </span>
                    <span className="text-xs font-mono text-[var(--fg-muted)]">
                      {rec.modelName}
                    </span>
                    {rec.beginnerPick && (
                      <span className="text-[11px] font-mono text-[#8FD694]">
                        Best start
                      </span>
                    )}
                  </div>

                  <p className="text-sm text-[var(--fg-secondary)] leading-relaxed">
                    {rec.plainSummary}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-[var(--fg-muted)]">
                    <span>{rec.speedLabel}</span>
                    <span>· {rec.costLabel}</span>
                    <span>· Backup: {rec.recommendedBackup}</span>
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  {added ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#8FD694]">
                        <Check className="w-3.5 h-3.5" />
                        <span>In Chat</span>
                      </span>
                      {selectedProvider.id !== "ollama" && (
                        <button
                          type="button"
                          onClick={() =>
                            onUseModelInChat(
                              rec.modelName,
                              selectedProvider.id as SupportedProviderId,
                            )
                          }
                          className="text-xs font-mono text-[#F5F2EB] underline underline-offset-4 hover:opacity-80 whitespace-nowrap"
                        >
                          Use now
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleQuickAdd(rec)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-mono font-semibold bg-[#F5F2EB] text-[#050505] hover:bg-white transition-colors whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add to Chat</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {customModels.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xs font-mono text-[var(--fg-muted)]">
            Your added models ({customModels.length})
          </h2>

          <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
            {customModels.map((entry) => {
              const keyStatus = getKeyStatus(entry.provider);
              return (
                <div
                  key={entry.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 font-mono">
                      <span className="text-sm font-semibold text-[#F5F2EB]">
                        {entry.modelName}
                      </span>
                      <span className="text-xs capitalize text-[var(--fg-muted)]">
                        {entry.provider}
                      </span>
                      <span
                        className={`text-[11px] ${
                          keyStatus.tone === "ok"
                            ? "text-[#8FD694]"
                            : "text-[var(--fg-muted)]"
                        }`}
                      >
                        · {keyStatus.label}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--fg-secondary)]">
                      {entry.bestFor} · {entry.speedCostNote}
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    {entry.provider !== "ollama" && (
                      <button
                        type="button"
                        onClick={() =>
                          onUseModelInChat(entry.modelName, entry.provider)
                        }
                        className="text-xs font-mono text-[#F5F2EB] underline underline-offset-4 hover:opacity-80"
                      >
                        Open in Chat
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void onDeleteModel(entry.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--fg-muted)] hover:text-[#E53935] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="border-t border-[var(--line)] pt-6">
        <button
          type="button"
          onClick={() => setShowManualForm((v) => !v)}
          className="inline-flex items-center gap-2 text-xs font-mono text-[var(--fg-muted)] hover:text-[#F5F2EB] transition-colors"
        >
          {showManualForm ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
          <span>Advanced: add a custom model ID manually</span>
        </button>

        {showManualForm && (
          <form
            onSubmit={(e) => void handleManualSubmit(e)}
            className="mt-5 space-y-5 border border-[var(--line)] bg-[#0A0A0A] p-6 max-w-3xl"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label
                  htmlFor="cm-provider"
                  className="block text-xs font-mono text-[var(--fg-muted)] mb-1.5"
                >
                  Provider
                </label>
                <select
                  id="cm-provider"
                  value={manualProvider}
                  onChange={(e) =>
                    setManualProvider(e.target.value as SupportedProviderId)
                  }
                  className="w-full px-3 py-2.5 text-xs font-mono bg-[#050505] border border-[var(--line-strong)] text-[#F5F2EB] focus:outline-none focus:border-[#F5F2EB]"
                >
                  {PROVIDER_CATALOG.filter((p) => p.id !== "ollama").map(
                    (p) => (
                      <option key={p.id} value={p.id}>
                        {p.displayName}
                      </option>
                    ),
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="cm-model"
                  className="block text-xs font-mono text-[var(--fg-muted)] mb-1.5"
                >
                  Model ID *
                </label>
                <input
                  id="cm-model"
                  type="text"
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  placeholder="e.g. gpt-4.1, claude-sonnet-4"
                  className="w-full px-3 py-2.5 text-xs font-mono bg-[#050505] border border-[var(--line-strong)] text-[#F5F2EB] placeholder:text-[var(--fg-muted)] focus:outline-none focus:border-[#F5F2EB]"
                />
              </div>

              <div>
                <label
                  htmlFor="cm-fallback"
                  className="block text-xs font-mono text-[var(--fg-muted)] mb-1.5"
                >
                  Backup model
                </label>
                <input
                  id="cm-fallback"
                  type="text"
                  value={fallbackModel}
                  onChange={(e) => setFallbackModel(e.target.value)}
                  placeholder="e.g. gemini-3.5-flash-lite"
                  className="w-full px-3 py-2.5 text-xs font-mono bg-[#050505] border border-[var(--line-strong)] text-[#F5F2EB] placeholder:text-[var(--fg-muted)] focus:outline-none focus:border-[#F5F2EB]"
                />
              </div>

              <div>
                <label
                  htmlFor="cm-bestfor"
                  className="block text-xs font-mono text-[var(--fg-muted)] mb-1.5"
                >
                  Best used for
                </label>
                <input
                  id="cm-bestfor"
                  type="text"
                  value={bestFor}
                  onChange={(e) => setBestFor(e.target.value)}
                  placeholder="e.g. Coding, summaries"
                  className="w-full px-3 py-2.5 text-xs font-mono bg-[#050505] border border-[var(--line-strong)] text-[#F5F2EB] placeholder:text-[var(--fg-muted)] focus:outline-none focus:border-[#F5F2EB]"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="cm-speed"
                  className="block text-xs font-mono text-[var(--fg-muted)] mb-1.5"
                >
                  Speed / cost note
                </label>
                <input
                  id="cm-speed"
                  type="text"
                  value={speedCostNote}
                  onChange={(e) => setSpeedCostNote(e.target.value)}
                  placeholder="e.g. Fast · Low cost"
                  className="w-full px-3 py-2.5 text-xs font-mono bg-[#050505] border border-[var(--line-strong)] text-[#F5F2EB] placeholder:text-[var(--fg-muted)] focus:outline-none focus:border-[#F5F2EB]"
                />
              </div>
            </div>

            {formError && (
              <p className="text-xs font-mono text-[#E53935]">{formError}</p>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-mono font-semibold bg-[#F5F2EB] text-[#050505] hover:bg-white transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add to Chat</span>
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
