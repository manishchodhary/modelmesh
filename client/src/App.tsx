import { useCallback, useEffect, useRef, useState } from "react";
import {
  Loader2,
  LogOut,
  Menu,
  PanelLeft,
  RefreshCw,
  SquarePen,
  Trash2,
  X,
} from "lucide-react";
import type {
  AuthSessionResponse,
  AuthUser,
  ChatThreadSummary,
  GatewayStatusResponse,
  ModelName,
  ProviderName,
  RequestLogEntry,
  SavedApiKeyInfo,
  SavedUserModel,
  SupportedProviderId,
  ThreadMessageItem,
} from "@shared/types/gateway";
import {
  clearAllRequestLogs,
  createUserModel,
  deleteChatThread,
  deleteProviderApiKey,
  fetchChatThread,
  fetchChatThreads,
  fetchGatewayStatus,
  fetchRequestLogs,
  fetchSavedApiKeys,
  fetchUserModels,
  removeUserModel,
  resetCircuitBreaker,
  tripCircuitBreaker,
} from "./lib/api";
import {
  logoutUser,
  refreshSession,
  sanitizeClientError,
  setUnauthorizedHandler,
} from "./lib/auth";
import {
  loadCheckedItems,
  saveCheckedItems,
} from "./lib/models";
import { PROVIDER_CATALOG } from "./lib/provider-catalog";
import {
  loadTokenBudgetState,
  saveTokenBudgetState,
  type TokenBudgetState,
} from "./lib/tokens";
import { RollText } from "./components/RollText";
import { AuthView } from "./components/AuthView";
import { ApiKeyModal } from "./components/ApiKeyModal";
import { ChatHome } from "./components/ChatHome";
import { HomeOverview } from "./components/HomeOverview";
import { PlaygroundView } from "./components/PlaygroundView";
import { BreakersView } from "./components/BreakersView";
import { LogsView } from "./components/LogsView";
import { ModelsView } from "./components/ModelsView";

type NavSection =
  | "chat"
  | "overview"
  | "models"
  | "playground"
  | "breakers"
  | "logs";

const NAV_ITEMS: Array<{ id: Exclude<NavSection, "chat">; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "models", label: "Models" },
  { id: "playground", label: "Playground" },
  { id: "breakers", label: "Breakers" },
  { id: "logs", label: "Logs" },
];

export default function App() {
  const [authBooting, setAuthBooting] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);

  const [section, setSection] = useState<NavSection>("chat");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [chatResetSignal, setChatResetSignal] = useState(0);

  const [status, setStatus] = useState<GatewayStatusResponse | null>(null);
  const [logs, setLogs] = useState<RequestLogEntry[]>([]);
  const [savedKeys, setSavedKeys] = useState<SavedApiKeyInfo[]>([]);
  const [userModels, setUserModels] = useState<SavedUserModel[]>([]);
  const [chatThreads, setChatThreads] = useState<ChatThreadSummary[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [loadedThread, setLoadedThread] = useState<{
    id: string;
    model: string;
    messages: ThreadMessageItem[];
    nonce: number;
  } | null>(null);
  const [selectedModelOverride, setSelectedModelOverride] = useState<{
    model: string;
    provider: SupportedProviderId;
    nonce: number;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyProvider, setBusyProvider] = useState<ProviderName | null>(null);
  const [selectedLogId, setSelectedLogId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [keyModal, setKeyModal] = useState<{
    provider: SupportedProviderId;
    modelName?: string;
  } | null>(null);
  const keySavedCallbackRef = useRef<(() => void) | null>(null);

  const [checkedIds, setCheckedIds] = useState<string[]>(() =>
    loadCheckedItems(),
  );
  const [tokenState, setTokenState] = useState<TokenBudgetState>(() =>
    loadTokenBudgetState(),
  );

  useEffect(() => {
    saveCheckedItems(checkedIds);
  }, [checkedIds]);

  useEffect(() => {
    saveTokenBudgetState(tokenState);
  }, [tokenState]);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setSavedKeys([]);
      setUserModels([]);
      setChatThreads([]);
      setLogs([]);
      setStatus(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const session = await refreshSession();
      if (!active) return;
      if (session?.user) {
        setUser(session.user);
      }
      setAuthBooting(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const loadInFlightRef = useRef(false);

  const loadData = useCallback(async (manual = false, light = false) => {
    if (loadInFlightRef.current && !manual) return;
    loadInFlightRef.current = true;
    if (manual) setRefreshing(true);
    try {
      if (light) {
        const [nextStatus, nextLogs] = await Promise.all([
          fetchGatewayStatus(),
          fetchRequestLogs(),
        ]);
        if (nextStatus && typeof nextStatus === "object") {
          setStatus(nextStatus);
        }
        setLogs(Array.isArray(nextLogs) ? nextLogs : []);
      } else {
        const [nextStatus, nextLogs, nextKeys, nextModels, nextThreads] =
          await Promise.all([
            fetchGatewayStatus(),
            fetchRequestLogs(),
            fetchSavedApiKeys(),
            fetchUserModels(),
            fetchChatThreads(),
          ]);
        if (nextStatus && typeof nextStatus === "object") {
          setStatus(nextStatus);
        }
        setLogs(Array.isArray(nextLogs) ? nextLogs : []);
        setSavedKeys(Array.isArray(nextKeys) ? nextKeys : []);
        setUserModels(Array.isArray(nextModels) ? nextModels : []);
        setChatThreads(Array.isArray(nextThreads) ? nextThreads : []);
      }
      setLoadError(null);
    } catch (err) {

      if (!light || manual) {
        setLoadError(
          sanitizeClientError(err, "Unable to reach ModelMesh right now."),
        );
      }
    } finally {
      loadInFlightRef.current = false;
      setLoading(false);
      if (manual) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    void loadData(false, false);
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadData(false, true);
      }
    }, 30000);
    return () => window.clearInterval(id);
  }, [user, loadData]);

  const handleAuthenticated = (session: AuthSessionResponse) => {
    setUser(session.user);
    setSection("chat");
    setChatResetSignal((s) => s + 1);
    setActiveThreadId(null);
    setLoadedThread(null);
    showNotice(`Welcome, ${session.user.name}`);
  };

  const handleSignOut = async () => {
    await logoutUser();
    setUser(null);
    setSavedKeys([]);
    setUserModels([]);
    setChatThreads([]);
    setActiveThreadId(null);
    setLoadedThread(null);
    setLogs([]);
    setStatus(null);
    showNotice("Signed out securely");
  };

  const handleOpenKeyModal = useCallback(
    (
      provider: SupportedProviderId,
      modelName?: string,
      afterSave?: () => void,
    ) => {
      keySavedCallbackRef.current = afterSave ?? null;
      setKeyModal({ provider, modelName });
    },
    [],
  );

  const handleKeySaved = (saved: SavedApiKeyInfo) => {
    setSavedKeys((prev) => {
      const others = prev.filter((k) => k.provider !== saved.provider);
      return [saved, ...others];
    });
    setKeyModal(null);
    showNotice(`${saved.provider} key saved securely (${saved.maskedPreview})`);
    void loadData(false);

    const cb = keySavedCallbackRef.current;
    keySavedCallbackRef.current = null;
    if (cb) {
      window.setTimeout(() => cb(), 50);
    }
  };

  const handleDeleteKey = async (provider: SupportedProviderId) => {
    try {
      await deleteProviderApiKey(provider);
      setSavedKeys((prev) => prev.filter((k) => k.provider !== provider));
      showNotice(`Removed ${provider} API key`);
      void loadData(false);
    } catch (err) {
      showNotice(sanitizeClientError(err, "Failed to remove key"));
    }
  };

  const handleAddModel = useCallback(
    async (entry: Omit<SavedUserModel, "id" | "createdAt">) => {
      try {
        const created = await createUserModel(entry);
        setUserModels((prev) =>
          prev.some((item) => item.id === created.id)
            ? prev
            : [created, ...prev],
        );
        showNotice(`Added ${created.modelName} to Chat`);
      } catch (err) {
        showNotice(sanitizeClientError(err, "Failed to save model"));
      }
    },
    [showNotice],
  );

  const handleDeleteModel = useCallback(
    async (id: string) => {
      try {
        await removeUserModel(id);
        setUserModels((prev) => prev.filter((item) => item.id !== id));
        showNotice("Removed model from Chat");
      } catch (err) {
        showNotice(sanitizeClientError(err, "Failed to remove model"));
      }
    },
    [showNotice],
  );

  const handleUseModelInChat = (
    modelName: string,
    provider: SupportedProviderId,
  ) => {
    setSelectedModelOverride({
      model: modelName,
      provider,
      nonce: Date.now(),
    });
    setSection("chat");
    setMobileNavOpen(false);
  };

  const handleOpenThread = async (threadId: string) => {
    try {
      const detail = await fetchChatThread(threadId);
      setActiveThreadId(detail.id);
      setLoadedThread({
        id: detail.id,
        model: detail.model,
        messages: detail.messages,
        nonce: Date.now(),
      });
      setSection("chat");
      setMobileNavOpen(false);
    } catch (err) {
      showNotice(sanitizeClientError(err, "Could not open chat"));
    }
  };

  const handleDeleteThread = async (threadId: string) => {
    try {
      await deleteChatThread(threadId);
      setChatThreads((prev) => prev.filter((t) => t.id !== threadId));
      if (activeThreadId === threadId) {
        setActiveThreadId(null);
        setLoadedThread(null);
        setChatResetSignal((s) => s + 1);
      }
      showNotice("Chat deleted");
    } catch (err) {
      showNotice(sanitizeClientError(err, "Failed to delete chat"));
    }
  };

  const handleResetBreaker = async (provider: ProviderName) => {
    setBusyProvider(provider);
    try {
      const nextStatus = await resetCircuitBreaker(provider);
      setStatus(nextStatus);
      showNotice(`${provider} breaker reset to CLOSED`);
    } catch (err) {
      showNotice(sanitizeClientError(err, `Failed to reset ${provider}`));
    } finally {
      setBusyProvider(null);
    }
  };

  const handleTripBreaker = async (provider: ProviderName) => {
    setBusyProvider(provider);
    try {
      const nextStatus = await tripCircuitBreaker(provider);
      setStatus(nextStatus);
      showNotice(`${provider} breaker tripped OPEN`);
    } catch (err) {
      showNotice(sanitizeClientError(err, `Failed to trip ${provider}`));
    } finally {
      setBusyProvider(null);
    }
  };

  const handleClearLogs = async () => {
    try {
      await clearAllRequestLogs();
      setLogs([]);
      await loadData(false);
      showNotice("Request logs cleared");
    } catch (err) {
      showNotice(sanitizeClientError(err, "Failed to clear logs"));
    }
  };

  const handleRequestCompleted = useCallback(
    (trace?: RequestLogEntry) => {
      if (trace) {
        setLogs((prev) =>
          prev.some((item) => item.id === trace.id) ? prev : [trace, ...prev],
        );
      }
      void loadData(false);
    },
    [loadData],
  );

  const handleInspectLog = (logId: string) => {
    setSelectedLogId(logId);
    setSection("logs");
    setMobileNavOpen(false);
  };

  const handleNewChat = () => {
    setSection("chat");
    setActiveThreadId(null);
    setLoadedThread(null);
    setChatResetSignal((s) => s + 1);
    setMobileNavOpen(false);
  };

  const handleToggleCheck = useCallback((id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }, []);

  const handleRecordTokenUsage = useCallback(
    (inputTokens: number, outputTokens: number, usedModel: ModelName) => {
      setTokenState((prev) => ({
        ...prev,
        usedTotal: prev.usedTotal + inputTokens + outputTokens,
        lastInput: inputTokens,
        lastOutput: outputTokens,
        lastModel: usedModel,
      }));
    },
    [],
  );

  const handleUpdateBudget = useCallback(
    (budget: number) => {
      setTokenState((prev) => ({ ...prev, budget }));
      showNotice(`Session token limit updated to ${budget.toLocaleString()}`);
    },
    [showNotice],
  );

  const handleResetTokenUsage = useCallback(() => {
    setTokenState((prev) => ({
      ...prev,
      usedTotal: 0,
      lastInput: 0,
      lastOutput: 0,
    }));
    showNotice("Session token usage reset");
  }, [showNotice]);

  if (authBooting) {
    return (
      <div className="min-h-screen bg-[#050505] text-[#F5F2EB] flex items-center justify-center gap-3 text-xs font-mono">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading secure workspace...</span>
      </div>
    );
  }

  if (!user) {
    return <AuthView onAuthenticated={handleAuthenticated} />;
  }

  const openBreakersCount = status?.summary?.openBreakers ?? 0;

  const modalProviderMeta = keyModal
    ? PROVIDER_CATALOG.find((p) => p.id === keyModal.provider)
    : undefined;
  const modalExistingKey = keyModal
    ? savedKeys.find((k) => k.provider === keyModal.provider)
    : undefined;

  const sidebarContent = (
    <div className="flex flex-col h-full w-[260px] bg-[#080808] border-r border-[var(--line)] select-none">

      <div className="h-14 px-4 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={handleNewChat}
          className="text-base font-bold tracking-[-0.03em] text-[#F5F2EB] whitespace-nowrap shrink-0"
        >
          ModelMesh
        </button>

        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Collapse sidebar"
          className="hidden md:flex p-1.5 rounded-lg text-[var(--fg-muted)] hover:text-[#F5F2EB] hover:bg-white/8 transition-colors"
        >
          <PanelLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close sidebar"
          className="md:hidden p-1.5 rounded-lg text-[var(--fg-muted)] hover:text-[#F5F2EB] hover:bg-white/8 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-3 pb-3 shrink-0">
        <button
          type="button"
          onClick={handleNewChat}
          className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
            section === "chat" && !activeThreadId
              ? "bg-white/10 text-[#F5F2EB]"
              : "text-[var(--fg-secondary)] hover:bg-white/8 hover:text-[#F5F2EB]"
          }`}
        >
          <SquarePen className="w-4 h-4 shrink-0" />
          <span>New chat</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-6">
        <nav className="space-y-0.5" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const isActive = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setMobileNavOpen(false);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                aria-current={isActive ? "page" : undefined}
                className={`group w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors ${
                  isActive
                    ? "bg-white/10 text-[#F5F2EB]"
                    : "text-[var(--fg-secondary)] hover:bg-white/6 hover:text-[#F5F2EB]"
                }`}
              >
                <RollText text={item.label} />
                {item.id === "breakers" && openBreakersCount > 0 && (
                  <span className="text-[11px] font-mono text-[#E53935]">
                    {openBreakersCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div>
          <div className="px-3 pb-2 text-xs text-[var(--fg-muted)]">
            Your chats
          </div>
          {chatThreads.length === 0 ? (
            <div className="px-3 py-1.5 text-xs text-[var(--fg-muted)]">
              No saved chats yet
            </div>
          ) : (
            <div className="space-y-0.5">
              {chatThreads.slice(0, 20).map((thread) => (
                <div
                  key={thread.id}
                  className={`group flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg transition-colors ${
                    activeThreadId === thread.id && section === "chat"
                      ? "bg-white/10 text-[#F5F2EB]"
                      : "text-[var(--fg-secondary)] hover:bg-white/6 hover:text-[#F5F2EB]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void handleOpenThread(thread.id)}
                    className="flex-1 min-w-0 text-left px-1 py-0.5 text-xs truncate"
                    title={thread.title}
                  >
                    {thread.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteThread(thread.id)}
                    aria-label={`Delete chat ${thread.title}`}
                    className="p-1 opacity-0 group-hover:opacity-100 text-[var(--fg-muted)] hover:text-[#E53935] transition-all shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="px-3 py-3 border-t border-[var(--line)] shrink-0 space-y-2">
        <div className="px-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#F5F2EB] truncate">
              {user.name}
            </div>
            <div className="text-[11px] font-mono text-[var(--fg-muted)] truncate">
              {user.email}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            title="Sign out"
            aria-label="Sign out"
            className="p-1.5 text-[var(--fg-muted)] hover:text-[#E53935] transition-colors shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => void loadData(true)}
          disabled={refreshing}
          className="w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-[11px] font-mono text-[var(--fg-muted)] hover:text-[#F5F2EB] hover:bg-white/6 transition-colors disabled:opacity-50"
        >
          <span className="flex items-center gap-2">
            <RefreshCw
              className={`w-3 h-3 ${refreshing ? "animate-spin" : ""}`}
            />
            <span>{refreshing ? "Syncing..." : "Refresh"}</span>
          </span>
          <span className="tabular-nums">{logs.length}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#050505] text-[#F5F2EB]">
      <div className="ys-grain" aria-hidden="true" />

      {sidebarOpen && (
        <aside className="hidden md:block shrink-0 h-screen sticky top-0 z-30">
          {sidebarContent}
        </aside>
      )}

      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col relative min-h-screen">
        {!sidebarOpen && (
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open sidebar"
            className="hidden md:flex fixed top-3.5 left-4 z-40 p-2 rounded-lg bg-[#0B0B0B]/80 backdrop-blur-md border border-[var(--line)] text-[var(--fg-secondary)] hover:text-[#F5F2EB] transition-colors"
          >
            <PanelLeft className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          aria-label="Open navigation menu"
          className="md:hidden fixed top-3.5 left-4 z-40 p-2 rounded-lg bg-[#0B0B0B]/85 backdrop-blur-md border border-[var(--line)] text-[#F5F2EB]"
        >
          <Menu className="w-4 h-4" />
        </button>

        {(loadError || notice) && (
          <div
            role="status"
            className={`fixed top-4 right-5 z-50 px-4 py-2.5 bg-[#0C0C0C]/95 backdrop-blur-md border text-xs font-mono flex items-center gap-3 shadow-xl ${
              loadError
                ? "border-[#E53935]/60 text-[#E53935]"
                : "border-[var(--line-strong)] text-[#F5F2EB]"
            }`}
          >
            <span>{loadError ?? notice}</span>
            {loadError && (
              <button
                type="button"
                onClick={() => void loadData(true)}
                className="underline"
              >
                Retry
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setNotice(null);
                setLoadError(null);
              }}
              aria-label="Dismiss"
              className="text-[var(--fg-muted)] hover:text-[#F5F2EB]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {section === "chat" ? (
          <ChatHome
            resetSignal={chatResetSignal}
            selectedModelOverride={selectedModelOverride}
            loadedThread={loadedThread}
            customModels={userModels}
            savedKeys={savedKeys}
            breakers={status?.breakers ?? []}
            checkedIds={checkedIds}
            tokenState={tokenState}
            onRecordTokenUsage={handleRecordTokenUsage}
            onUpdateBudget={handleUpdateBudget}
            onResetTokenUsage={handleResetTokenUsage}
            onToggleCheck={handleToggleCheck}
            onOpenModels={() => {
              setSection("models");
              setMobileNavOpen(false);
            }}
            onOpenKeyModal={handleOpenKeyModal}
            onThreadSaved={(threadId) => setActiveThreadId(threadId)}
            onRequestCompleted={handleRequestCompleted}
            onOpenLog={handleInspectLog}
          />
        ) : (
          <main className="flex-1 w-full max-w-[1220px] mx-auto px-5 sm:px-10 pt-10 md:pt-4">
            {section === "overview" && (
              <HomeOverview
                status={status}
                logs={logs}
                loading={loading}
                onNavigate={setSection}
                onInspectLog={handleInspectLog}
                onResetBreaker={handleResetBreaker}
                onTripBreaker={handleTripBreaker}
                busyProvider={busyProvider}
              />
            )}

            {section === "models" && (
              <ModelsView
                builtInModels={status?.models ?? []}
                breakers={status?.breakers ?? []}
                savedKeys={savedKeys}
                customModels={userModels}
                onOpenKeyModal={handleOpenKeyModal}
                onDeleteKey={handleDeleteKey}
                onAddModel={handleAddModel}
                onDeleteModel={handleDeleteModel}
                onUseModelInChat={handleUseModelInChat}
              />
            )}

            {section === "playground" && (
              <PlaygroundView
                resilience={status?.resilience ?? null}
                customModels={userModels}
                onRecordTokenUsage={handleRecordTokenUsage}
                onRequestCompleted={handleRequestCompleted}
                onOpenLog={handleInspectLog}
              />
            )}

            {section === "breakers" && (
              <BreakersView
                status={status}
                busyProvider={busyProvider}
                onResetBreaker={handleResetBreaker}
                onTripBreaker={handleTripBreaker}
              />
            )}

            {section === "logs" && (
              <LogsView
                logs={logs}
                selectedLogId={selectedLogId}
                onSelectLog={setSelectedLogId}
                onClearLogs={handleClearLogs}
                onOpenPlayground={() => setSection("playground")}
              />
            )}
          </main>
        )}
      </div>

      {keyModal && (
        <ApiKeyModal
          provider={keyModal.provider}
          providerLabel={modalProviderMeta?.displayName ?? keyModal.provider}
          modelName={keyModal.modelName}
          existingMasked={modalExistingKey?.maskedPreview}
          needsReentry={modalExistingKey?.needsReentry}
          onSaved={handleKeySaved}
          onClose={() => {
            keySavedCallbackRef.current = null;
            setKeyModal(null);
          }}
        />
      )}
    </div>
  );
}
