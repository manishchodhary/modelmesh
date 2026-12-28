# ModelMesh Documentation

ModelMesh is a multi-provider AI gateway console built with a clean separation between frontend, backend, shared contracts, and database migrations.

## Documentation Map

- **Frontend functionalities** → [`../client/DOCS.md`](../client/DOCS.md)
  - Pages & navigation, in-memory JWT auth flow, Chat & ambient wave canvas, Suggestions/Advisor column, token budget & compact context handoff, guided Models picker, Playground, Breakers, Plain/Technical Logs, API key modal.
- **Backend functionalities** → [`../server/DOCS.md`](../server/DOCS.md)
  - Express server lifecycle, JWT + rotating HttpOnly refresh token auth, CSRF checks, AES-256-GCM per-user API key vault, free Gemini starter vs bring-your-own-key multi-provider routing, retries/timeouts/circuit breakers, rate limiting, Prisma dual-mode storage, full API reference.
- **Database schema & migrations** → [`../prisma/schema.prisma`](../prisma/schema.prisma) and [`../prisma/migrations/`](../prisma/migrations/)
- **Shared TypeScript contracts** → [`../shared/types/gateway.ts`](../shared/types/gateway.ts)
- **Environment variables template** → [`../.env.example`](../.env.example)

## Quick Start with Neon PostgreSQL

1. Copy `.env.example` to `.env` and fill in:
   - `GEMINI_API_KEY` (provides the built-in free `gemini-3.5-flash-lite` starter model)
   - `DATABASE_URL` (your Neon PostgreSQL connection string)
   - `JWT_SECRET` (random 32+ char hex string)
   - `API_KEY_ENCRYPTION_SECRET` (random 32+ char hex string — keep constant across restarts)
2. Apply Prisma migrations to Neon:
   ```bash
   npm run db:generate
   npm run db:migrate
   ```
3. Start the app:
   ```bash
   npm run dev
   ```

> No server-side `OPENAI_API_KEY` is required. OpenAI, Anthropic, Groq, Mistral, and DeepSeek are added per user with their own encrypted API key directly in the app.
