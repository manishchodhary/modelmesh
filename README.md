# ModelMesh

A multi-provider AI gateway and resilience console built with React, TypeScript, Express, and Prisma (PostgreSQL). ModelMesh routes chat requests across Google Gemini, OpenAI, Anthropic, Groq, Mistral, and DeepSeek with per-user encrypted API key storage, retry backoff, per-user circuit breakers, automatic fallback, and full request trace inspection.

## Features

- **Multi-Provider Routing:** Built-in free starter tier (`gemini-3.5-flash-lite`) plus bring-your-own-key (BYOK) support for Gemini, OpenAI, Anthropic, Groq, Mistral, and DeepSeek.
- **Resilience & Observability:**
  - Configurable timeouts and exponential retry backoff (skipping non-retryable `4xx` errors).
  - Per-user circuit breakers with `CLOSED` / `OPEN` / `HALF_OPEN` state tracking, manual trip/reset controls, and automatic fallback routing.
  - Interactive request trace waterfall and live request logs.
- **Security & Auth:**
  - Short-lived HS256 JWT access tokens in memory + rotating `HttpOnly` refresh cookies (`scrypt` password hashing, CSRF origin verification).
  - Encrypted API key vault using **HKDF** + **AES-256-GCM** with `userId:provider` AAD binding.
  - Per-IP and per-user rate limiting, CORS origin allowlisting, and HTTP security headers.
- **Persistent Workspace:** Chat threads, custom models, and encrypted provider keys persisted in PostgreSQL via Prisma (with an automatic local fallback store when `DATABASE_URL` is not configured).

## Project Structure

```text
modelmesh/
├── client/                 # React + Vite + Tailwind CSS frontend
│   ├── index.html
│   └── src/
│       ├── components/     # Views (Chat, Playground, Models, Breakers, Logs, Auth)
│       └── lib/            # API client, auth session, model catalog, tokens
├── server/                 # Express API & AI gateway
│   ├── db/                 # Prisma singleton & schema bootstrap
│   ├── gateway/            # Provider adapters, circuit breaker, retry, timeout, logs
│   ├── middleware/         # Auth, CSRF, rate limiting, error handling
│   ├── routes/             # Auth and user data routes (/api/auth, /api/keys, /api/models, /api/chats)
│   ├── security/           # scrypt, HKDF, AES-256-GCM, HS256 JWT
│   └── store/              # Prisma + local fallback persistence
├── shared/                 # Shared TypeScript types across client & server
├── prisma/                 # Prisma schema and SQL migrations
├── server.ts               # Server entry point
└── vite.config.ts          # Vite config & dev proxy
```

## Getting Started

### Prerequisites

- [Bun](https://bun.sh/) (or Node.js 20+)
- PostgreSQL database (e.g. [Neon](https://neon.tech/))

### 1. Install Dependencies

```bash
bun install
```

### 2. Configure Environment

Copy `.env.example` to `.env` and fill in your values:

```bash
cp .env.example .env
```

Key variables:
- `DATABASE_URL` — PostgreSQL connection string
- `JWT_SECRET` — 32+ character secret (`openssl rand -hex 32`)
- `API_KEY_ENCRYPTION_SECRET` — 32+ character secret (`openssl rand -hex 32`)
- `GEMINI_API_KEY` — Optional server-side Gemini key for the free starter model
- `APP_URL` / `CORS_ORIGINS` — Allowed frontend origin(s) in production
- `VITE_API_BASE_URL` — Backend URL when frontend & backend are hosted on separate domains

### 3. Database Setup

```bash
bun run db:generate
bun run db:migrate
```

### 4. Run Locally

```bash
bun run dev
```

The app runs on `http://localhost:3000`.

## Scripts

| Command | Description |
| --- | --- |
| `bun run dev` | Start Express + Vite dev server |
| `bun run build` | Build production frontend into `dist/` |
| `bun run start` | Start production server |
| `bun run lint` | Run TypeScript typechecking (`tsc --noEmit`) |
| `bun run db:generate` | Generate Prisma Client |
| `bun run db:migrate` | Deploy Prisma migrations |
| `bun run db:migrate:dev` | Create and apply dev migrations |
| `bun run db:push` | Push schema directly without migrations |
| `bun run db:studio` | Open Prisma Studio |

## Deployment (Vercel + Render)

- **Frontend (Vercel):** Set `VITE_API_BASE_URL` to your Render backend URL (no quotes, no trailing slash) and redeploy.
- **Backend (Render):** Set `NODE_ENV=production`, `APP_URL`, `CORS_ORIGINS`, `DATABASE_URL`, `JWT_SECRET`, `API_KEY_ENCRYPTION_SECRET`, and `GEMINI_API_KEY`.
