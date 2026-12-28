import { useState, type FormEvent } from "react";
import { Loader2, Lock, X } from "lucide-react";
import type {
  SavedApiKeyInfo,
  SupportedProviderId,
} from "@shared/types/gateway";
import { saveProviderApiKey } from "../lib/api";
import { sanitizeClientError } from "../lib/auth";

interface ApiKeyModalProps {
  provider: SupportedProviderId;
  providerLabel: string;
  modelName?: string;
  existingMasked?: string;
  needsReentry?: boolean;
  onSaved: (keyInfo: SavedApiKeyInfo) => void;
  onClose: () => void;
}

const KEY_HELP_PLACEHOLDER: Record<SupportedProviderId, string> = {
  openai: "sk-proj-...",
  gemini: "AIza...",
  anthropic: "sk-ant-...",
  groq: "gsk_...",
  mistral: "Enter your Mistral API key",
  deepseek: "sk-...",
  ollama: "Local models run on your machine",
};

export function ApiKeyModal({
  provider,
  providerLabel,
  modelName,
  existingMasked,
  needsReentry,
  onSaved,
  onClose,
}: ApiKeyModalProps) {
  const [apiKey, setApiKey] = useState("");
  const [label, setLabel] = useState("Personal key");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = apiKey.trim();
    if (trimmed.length < 6) {
      setError("Paste a valid API key (at least 6 characters).");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const saved = await saveProviderApiKey(provider, trimmed, label.trim());
      setApiKey("");
      onSaved(saved);
    } catch (err) {
      setError(sanitizeClientError(err, "Could not save your API key."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Connect ${providerLabel} API key`}
    >
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md bg-[#0A0A0A] border border-[var(--line-strong)] p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-mono text-[var(--fg-muted)]">
              Connect provider key
            </div>
            <h2 className="text-lg font-semibold text-[#F5F2EB]">
              {providerLabel} API key
            </h2>
            {modelName && (
              <p className="text-xs text-[var(--fg-secondary)]">
                Required to send chat messages to{" "}
                <span className="font-mono text-[#F5F2EB]">{modelName}</span>.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close API key dialog"
            className="p-1 text-[var(--fg-muted)] hover:text-[#F5F2EB] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {needsReentry && (
          <p className="text-xs font-mono text-[#E53935]">
            Your previously saved key needs to be entered again after a server
            restart.
          </p>
        )}

        {existingMasked && !needsReentry && (
          <p className="text-xs font-mono text-[var(--fg-muted)]">
            Current saved key: <span className="text-[#8FD694]">{existingMasked}</span>{" "}
            — entering a new key replaces it safely.
          </p>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label
              htmlFor="modal-api-key"
              className="block text-xs font-mono text-[var(--fg-muted)] mb-1.5"
            >
              API key
            </label>
            <input
              id="modal-api-key"
              type="password"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={KEY_HELP_PLACEHOLDER[provider]}
              className="w-full px-3 py-2.5 text-sm font-mono bg-[#050505] border border-[var(--line-strong)] text-[#F5F2EB] placeholder:text-[var(--fg-muted)] focus:outline-none focus:border-[#F5F2EB]"
            />
          </div>

          <div>
            <label
              htmlFor="modal-key-label"
              className="block text-xs font-mono text-[var(--fg-muted)] mb-1.5"
            >
              Label (optional)
            </label>
            <input
              id="modal-key-label"
              type="text"
              maxLength={40}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Work account"
              className="w-full px-3 py-2 text-xs font-mono bg-[#050505] border border-[var(--line)] text-[#F5F2EB] placeholder:text-[var(--fg-muted)] focus:outline-none focus:border-[#F5F2EB]"
            />
          </div>

          {error && (
            <p className="text-xs font-mono text-[#E53935]">{error}</p>
          )}

          <div className="flex items-start gap-2 text-[11px] leading-relaxed text-[var(--fg-muted)] pt-1">
            <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#8FD694]" />
            <span>
              Your key is encrypted on the server (AES-256-GCM) and never sent
              back to the browser or saved in localStorage.
            </span>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-mono text-[var(--fg-muted)] hover:text-[#F5F2EB]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !apiKey.trim()}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-mono font-semibold bg-[#F5F2EB] text-[#050505] hover:bg-white disabled:opacity-35 transition-colors"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Save securely</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
