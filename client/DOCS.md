# ModelMesh Frontend Documentation (`client/`)

This document covers every user-facing feature, state flow, component, and module in `client/`.

## 1. Directory Layout

```text
client/
├── index.html                  # HTML entry point
├── public/                     # Static assets
└── src/
    ├── main.tsx                # React mount root
    ├── index.css               # Tailwind v4 global theme tokens & animations
    ├── App.tsx                 # Auth gate, collapsible sidebar, state sync, view router
    ├── components/
    │   ├── AuthView.tsx        # Sign in / create account screen
    │   ├── ChatHome.tsx        # Default landing chat interface + model switcher
    │   ├── AmbientWaveCanvas.tsx # GPU-light ambient animation behind chat box
    │   ├── AdvisorColumn.tsx   # Live 3-tab Suggestions drawer/rail (Models, Handoff, Checks)
    │   ├── ApiKeyModal.tsx     # Password-style modal to save encrypted user API keys
    │   ├── ModelsView.tsx      # Guided 3-step provider, key, and plan picker
    │   ├── PlaygroundView.tsx  # Dispatch & Inspect (fault simulation + trace waterfall)
    │   ├── HomeOverview.tsx    # Gateway overview, metrics & animated routing diagram
    │   ├── RoutingFlowMockup.tsx # Interactive SVG routing & failover animation
    │   ├── BreakersView.tsx    # Circuit breaker state monitor & Trip/Reset controls
    │   ├── LogsView.tsx        # Request logs with Plain English & Technical tabs
    │   ├── TraceWaterfall.tsx  # Step-by-step latency timeline renderer
    │   ├── DarkMarkdown.tsx    # Safe Markdown renderer for chat replies
    │   ├── DarkCode.tsx        # Syntax-highlighted JSON / cURL viewer
    │   └── RollText.tsx        # Kinetic hover text animation
    └── lib/
        ├── auth.ts             # In-memory JWT store + silent cookie refresh + authedFetch
        ├── api.ts              # Typed API client wrappers & formatters
        ├── models.ts           # Work category detection, model ranking, plain-English log translator
        ├── provider-catalog.ts # Provider catalog, plans, and recommended models (Gemini first)
        └── tokens.ts           # Client-side token estimator, budget state, compact handoff builder
```

## 2. Authentication & Session Flow (`lib/auth.ts`, `components/AuthView.tsx`)

- **Register / Sign In**: Calls `POST /api/auth/register` or `POST /api/auth/login`.
- **In-memory JWT**: The 15-minute access token is stored strictly in a JavaScript module variable—never in `localStorage` or `sessionStorage`.
- **Silent Restore & Auto-Rotation**: On initial page load, `refreshSession()` calls `POST /api/auth/refresh` with `credentials: "include"` and header `X-Requested-With: ModelMesh`.
- **Automatic Retry on 401**: `authedFetch()` automatically retries a request once after silently refreshing an expired access token. If refresh fails (expired or reused cookie), the user is signed out cleanly and local view state is wiped.
- **Sign Out**: Calls `POST /api/auth/logout`, clears the in-memory token, and resets user-scoped React state.

## 3. Sidebar Navigation & Private Chat History (`App.tsx`)

- Collapsible left sidebar on desktop and slide-over drawer on mobile.
- **New Chat**: Resets the active thread and returns to `ChatHome`.
- **Primary Sections**: `Overview`, `Models`, `Playground`, `Breakers`, `Logs`.
- **Recent Chats**: Loads the signed-in user's private saved threads from `GET /api/chats`. Clicking a thread loads its messages via `GET /api/chats/:id`; deleting calls `DELETE /api/chats/:id`.
- **Background Sync**: Refreshes status, logs, saved keys, user models, and chat threads when the tab is visible.

## 4. Chat Workspace (`components/ChatHome.tsx`)

- **Default Starter Model**: Starts with only the free Gemini model (`gemini-3.5-flash-lite`). Any additional models the user saves on the **Models** page automatically appear in the Chat model selector.
- **No Premature OpenAI Prompt**: Old threads that reference removed starter models gracefully default back to `gemini-3.5-flash-lite`. The API key modal only opens when a user actively picks a provider/model that lacks a configured key.
- **Ambient Background**: `AmbientWaveCanvas` renders smooth low-contrast wave motion behind the centered composer and reacts subtly to sending messages.
- **Composer Controls (`+` menu)**:
  - Switch between `gemini-3.5-flash-lite (free starter)` and all user-added models (`Ready` vs `Add key` status shown per model).
  - Optional fault simulation (`None`, `502 Err`, `Timeout`) to test retry/fallback behavior directly in chat.
- **Message Actions**: Inline `Trace` waterfall toggle, `Log` jump link, `Add <provider> key` action on missing/invalid keys, and `Retry on <backup> with context` (or `Add backup model` when no second model is added yet).
- **Safe Markdown**: Replies render via `DarkMarkdown` using React Markdown + GFM (no raw HTML injection).

## 5. Suggestions / Advisor Column (`components/AdvisorColumn.tsx`)

Three live tabs reacting to the current draft and recent chat messages:

1. **Models**: Detects chat focus (`Code & API`, `Security`, `JSON & Data`, `Architecture`, `Fast Chat`), ranks `gemini-3.5-flash-lite` plus any models the user added themselves, and shows fit percentage with one-click switching.
2. **Handoff**: Tracks estimated session token usage (`last query` + `remaining / budget`), lets users edit or reset their budget limit, and builds a compact portable context handoff packet (`buildCompactHandoffBrief`) to switch models without sending the full transcript.
3. **Checks**: Interactive security and next-feature checklists tailored to the detected work category. Completion state persists in `localStorage`.

## 6. Models & Personal API Key Vault (`components/ModelsView.tsx`, `components/ApiKeyModal.tsx`)

- **Step 1 — Provider Picker**: Google Gemini (free starter) is listed first, followed by OpenAI, Anthropic, Groq, Mistral, DeepSeek, and Ollama (local note).
- **Step 2 — Key Connection**: Opens `ApiKeyModal` (masked password input, optional label). Plaintext keys are submitted straight to `PUT /api/keys/:provider`, cleared immediately from form state, and never returned from the server or stored in `localStorage`.
- **Step 3 — Plan Picker**: Displays beginner-friendly model recommendations for `Free`, `Pay-as-you-go`, or `Pro` plans with one-click **Add to Chat** and **Add all**.
- **Manual Form (Collapsible)**: Allows power users to add custom model IDs, notes, and fallback targets.

## 7. Playground (`components/PlaygroundView.tsx`)

- Direct testing console for `POST /api/chat` with `gemini-3.5-flash-lite` plus any user-added models.
- Fault simulation (`None`, `502 Err`, `Timeout`) and optional overrides for `timeoutMs`, `maxAttempts`, and `retryDelayMs`.
- Live inspector tabs: `Trace` (waterfall), `Response` (JSON), `Request` (payload preview), and `cURL` (copyable snippet).

## 8. Overview, Breakers & Logs

- **Overview (`HomeOverview.tsx`, `RoutingFlowMockup.tsx`)**: Summary KPIs (requests, delivery %, fallbacks, average latency), interactive animated routing diagram, breaker controls, and recent calls table.
- **Breakers (`BreakersView.tsx`)**: Shows the free Gemini breaker by default (and any additional active provider breaker such as OpenAI once used), failure threshold meter, live cooldown progress bar, and manual `Trip Open` / `Reset Closed` toggles.
- **Logs (`LogsView.tsx`)**: Searchable/filterable call history with two reader modes:
  - **Plain English**: Translates HTTP codes, retries, and fallbacks into friendly sentences via `describeLogPlain()`.
  - **Technical**: Full trace waterfall, attempt timings, raw JSON request/response payloads.
- **Security Note**: No client code accesses provider API keys directly; all upstream AI traffic goes through the Express backend.
