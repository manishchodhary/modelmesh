# ModelMesh Backend Documentation (`server/`)

This document covers the Express server architecture, authentication, encryption, database persistence, AI routing pipeline, and API contract in `server/`.

## 1. Directory Layout

```text
server.ts                       # Thin root entrypoint importing ./server/index.ts
server/
├── index.ts                    # Express app, /api/chat pipeline, gateway status/breakers/logs, Vite dev middleware
├── db/
│   └── prisma.ts               # Lazy PrismaClient singleton + isPrismaConfigured() check
├── store/
│   └── app-store.ts            # Dual-mode async repository (Neon PostgreSQL via Prisma, temp JSON fallback)
├── security/
│   └── crypto.ts               # scrypt password hashing, AES-256-GCM vault, SHA-256 refresh hash, HS256 JWT
├── middleware/
│   ├── api-handler.ts          # Centralized apiHandler wrapper, Zod validation, Prisma error mapper & global error middleware
│   ├── auth.ts                 # requireAuth Bearer JWT verifier (Zod-checked), HttpOnly refresh cookie helpers, CSRF guard
│   └── rate-limit.ts           # In-memory sliding-window rate limiter factory
├── routes/
│   ├── auth.routes.ts          # /api/auth/{register,login,refresh,logout,me}
│   └── user-data.routes.ts     # /api/{keys,models,chats} (all requireAuth, user-scoped)
└── gateway/
    ├── config/
    │   └── model.config.ts     # Built-in starter model config (gemini-3.5-flash-lite only) & resilience defaults
    ├── errors/
    │   └── gateway.error.ts    # Typed GatewayError (statusCode, code, message)
    ├── providers/
    │   ├── multi-provider.ts   # Allowlisted multi-provider runner (OpenAI, Gemini, Anthropic, Groq, Mistral, DeepSeek)
    │   ├── gemini.ts           # GoogleGenAI SDK provider adapter
    │   ├── openai.ts           # OpenAI SDK provider adapter
    │   └── provider.interface.ts
    ├── registry/
    │   ├── model.registry.ts
    │   └── provider.registry.ts
    ├── store/
    │   └── request-log.ts      # User-scoped in-memory request trace log buffer
    └── utils/
        ├── circuit-breaker.ts  # Per-provider CLOSED / OPEN / HALF_OPEN state machine
        ├── retry.ts            # Bounded retry loop with delay callback
        ├── timeout.ts          # Promise deadline wrapper (504 GATEWAY_TIMEOUT)
        └── response.normalizer.ts
```

## 2. Authentication & Session Security

- **Passwords (`security/crypto.ts`)**: Hashed with `crypto.scryptSync` and a unique 16-byte random salt (`scrypt$<salt>$<hex>`). Verified with `crypto.timingSafeEqual`.
- **Access Tokens**: HS256 JWTs signed with `JWT_SECRET` (15-minute TTL, `iss`, `aud`, `exp`, `jti` checked on every request). Stored in JS memory on the client only.
- **Refresh Tokens**: 48-byte CSPRNG opaque tokens stored **SHA-256 hashed** in PostgreSQL (`RefreshToken.tokenHash`). Sent via cookie:
  - `HttpOnly; Secure; SameSite=None; Partitioned; Path=/api/auth; Max-Age=604800`
- **Rotation & Reuse Detection**: Every `POST /api/auth/refresh` revokes the used token, links `replacedById`, and issues a new token in the same `familyId`. If a revoked token is ever replayed, the **entire token family is revoked immediately**.
- **CSRF Protection (`verifyCookieCsrf`)**: Cookie-authenticated refresh/logout endpoints require either `X-Requested-With: ModelMesh` or an `Origin` header matching `Host` / `X-Forwarded-Host`.
- **Rate Limiting**: `auth` routes limited to 20 req/min/IP; `chat` routes limited to 60 req/min/IP.

## 3. Per-User Encrypted API Key Vault

- **Encryption**: AES-256-GCM using a key derived from `API_KEY_ENCRYPTION_SECRET` (SHA-256 → 32 bytes), a unique random 12-byte IV, and an authentication tag stored per row (`UserApiKey`).
- **Zero Plaintext Return**: API endpoints only return `maskedPreview` (e.g. `AIza…9xQ2`), `label`, `provider`, and `updatedAt`.
- **Key Scrubbing**: `multi-provider.ts` strips the exact API key string plus common key prefixes (`sk-`, `AIza`, `gsk_`) from upstream error messages before returning or logging them.
- **Restart Safety**: If `API_KEY_ENCRYPTION_SECRET` is omitted and changes on restart, undecryptable keys return `needsReentry: true` instead of crashing.
- **Allowlisted Endpoints Only**: Providers use hardcoded official HTTPS endpoints only (no arbitrary user-supplied base URLs). Ollama is explicitly rejected on the hosted server.

## 4. Free Gemini Starter vs Bring-Your-Own-Key Routing

- `server/gateway/config/model.config.ts` registers **only** `"gemini-3.5-flash-lite"` as the built-in starter model.
- `resolveApiKeyForProvider()`:
  1. Checks the signed-in user's encrypted API key for that provider first.
  2. Only for `gemini`, falls back to server-side `process.env.GEMINI_API_KEY` so users can start chatting right away on the free starter tier.
  3. For all other providers (`openai`, `anthropic`, `groq`, `mistral`, `deepseek`), strictly requires the user's own encrypted key (`401 MISSING_PROVIDER_KEY`). There is **no** server-side `OPENAI_API_KEY` fallback.
- `listCircuitBreakers()` initializes only the `gemini` breaker on startup. Additional breakers (such as `openai`) appear in status responses only once the user adds a key or triggers traffic for them.

## 5. Resilience Pipeline (`handleChatRequest`)

Every `POST /api/chat` or `POST /chat` executes:
1. **Zod Schema Validation** (`model`, `threadId`, `provider`, `messages`, optional `consoleOptions`).
2. **Model & Key Resolution** (built-in Gemini, user's `UserModel`, or known prefix inference).
3. **Circuit Breaker Check** (`CLOSED` → allow, `OPEN` → fail fast with `503 CIRCUIT_OPEN`, `HALF_OPEN` → single trial probe).
4. **Timeout + Retry Loop** (defaults: `10s` timeout, `3` max attempts, `1s` retry delay; overridable per Playground request).
5. **Fallback Routing** (if a user-configured `fallbackModel` exists and its provider has a valid key, reroutes automatically on `PROVIDER_ERROR`, `GATEWAY_TIMEOUT`, `CIRCUIT_OPEN`, or `MISSING_PROVIDER_KEY`).
6. **Persistent Thread Save & Trace Recording**: Appends the latest user + assistant turn to `ChatThread`/`ChatMessage` scoped by `userId` and records a user-scoped `RequestLogEntry`.

## 6. Database Persistence (Prisma + Neon PostgreSQL)

- Schema: `prisma/schema.prisma` (`User`, `RefreshToken`, `UserApiKey`, `UserModel`, `ChatThread`, `ChatMessage`) with cascading deletes, unique constraints, and query indexes.
- Initial SQL migration: `prisma/migrations/20261227082900_init/migration.sql` (with `migration_lock.toml`).
- **Dual-Mode Adapter (`server/store/app-store.ts`)**:
  - When `DATABASE_URL` is set → executes parameterized async **Prisma Client** queries against Neon PostgreSQL.
  - When `DATABASE_URL` is not yet configured → falls back cleanly to local `server/data/store.json` (mode `0600`) so preview stays runnable.
- **Automatic Schema Bootstrap**: `ensureDatabaseSchema()` in `server/db/prisma.ts` runs idempotently on server startup when `DATABASE_URL` is configured, creating any missing tables, indexes, and foreign keys matching `prisma/schema.prisma`.
- **Sanitized Errors**: All routes flow through `apiHandler` and `errorMiddleware`. Client errors (4xx validation/auth) return clear messages, while database/migration/unexpected failures log codes internally and return a generic `500 INTERNAL_SERVER_ERROR` (`"Internal server error"`) without leaking SQL, migrations, or `DATABASE_URL`.
- **CLI Commands**:
  - `npm run db:generate` — regenerate Prisma Client
  - `npm run db:migrate` — apply checked-in migrations to Neon (`prisma migrate deploy`)
  - `npm run db:migrate:dev` — create & apply a new migration during development
  - `npm run db:push` — push schema directly without migration history
  - `npm run db:studio` — browse Neon data visually

## 7. API Endpoints Reference

| Method & Path | Auth | Purpose |
| :--- | :--- | :--- |
| `GET /health`, `GET /api/health` | Public | Health check & server uptime |
| `POST /api/auth/register` | Public (rate-limited) | Create account, set refresh cookie, return JWT |
| `POST /api/auth/login` | Public (rate-limited) | Verify password, set refresh cookie, return JWT |
| `POST /api/auth/refresh` | Cookie + CSRF | Rotate refresh token & return fresh JWT |
| `POST /api/auth/logout` | Cookie + CSRF | Revoke refresh token & clear cookie |
| `GET /api/auth/me` | Bearer JWT | Return current authenticated user |
| `GET /api/keys` | Bearer JWT | List masked metadata for user's saved API keys |
| `PUT /api/keys/:provider` | Bearer JWT | Encrypt & store/replace user's API key |
| `DELETE /api/keys/:provider` | Bearer JWT | Delete user's saved API key |
| `GET /api/models` | Bearer JWT | List user's saved models |
| `POST /api/models` | Bearer JWT | Save a model (auto-synced into Chat & Playground) |
| `DELETE /api/models/:id` | Bearer JWT | Remove a user's saved model |
| `GET /api/chats` | Bearer JWT | List user's saved chat thread summaries |
| `GET /api/chats/:id` | Bearer JWT | Fetch full messages for one thread |
| `DELETE /api/chats/:id` | Bearer JWT | Delete a user's chat thread |
| `POST /api/chat`, `POST /chat` | Bearer JWT (rate-limited) | Run resilient chat request & persist turn |
| `GET /api/gateway/status` | Bearer JWT | Status, resilience config, active breakers & summary |
| `POST /api/gateway/breakers/:provider/trip` | Bearer JWT | Manually open a provider breaker |
| `POST /api/gateway/breakers/:provider/reset` | Bearer JWT | Manually close/reset a provider breaker |
| `GET /api/gateway/logs` | Bearer JWT | List caller's recent request trace logs |
| `DELETE /api/gateway/logs` | Bearer JWT | Clear caller's request trace logs |

## 8. Environment Variables

See [`../.env.example`](../.env.example) for the complete template (`GEMINI_API_KEY`, `DATABASE_URL`, `JWT_SECRET`, `API_KEY_ENCRYPTION_SECRET`, `APP_URL`, `PORT`, `NODE_ENV`).
