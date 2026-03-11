# Tapster — Claude Code Instructions

## Project Overview

Telegram Mini App clicker game. Monorepo with npm workspaces (Node >= 20).

## Repository Structure

```
tapster/
├── apps/server/       # Fastify 5 API + WebSocket + Bot + Worker
├── apps/web/          # React 19 + Vite 6 + TailwindCSS 4 SPA
├── packages/shared/   # Shared types, constants, WS message schemas
├── prisma/            # Prisma schema & migrations
├── k6/                # Load tests (k6)
├── nginx/             # Production reverse proxy
└── docker-compose*.yml
```

## Tech Stack

- **Backend**: Fastify 5, TypeScript, Zod, ioredis, Prisma 6, pino, prom-client
- **Frontend**: React 19, Vite 6, TailwindCSS 4, Zustand 5, canvas-confetti
- **Infrastructure**: PostgreSQL 16, Redis 7, nginx, PM2, Docker

## Commands

### Development

```bash
# Infrastructure (Redis :6380, Postgres :5433)
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d redis postgres

# API server
node --env-file=.env --import=tsx apps/server/src/main.ts

# Worker (click sync to PostgreSQL)
node --env-file=.env --import=tsx apps/server/src/worker/index.ts

# Telegram bot
node --env-file=.env --import=tsx apps/server/src/bot/index.ts

# Frontend dev server
cd apps/web && npx vite --host 0.0.0.0
```

### Build & Typecheck

```bash
# Typecheck server
cd apps/server && npx tsc --noEmit

# Typecheck web
cd apps/web && npx tsc --noEmit

# Build shared package (must run first)
cd packages/shared && npm run build

# Build server
cd apps/server && npm run build

# Build web
cd apps/web && npm run build
```

### Database

```bash
# Run migrations
cd prisma && npx prisma migrate deploy

# Create migration
cd prisma && npx prisma migrate dev --name <name>

# Generate client
npx prisma generate
```

### Load Testing

```bash
k6 run k6/click-storm.js --env SCENARIO=smoke
k6 run k6/click-storm.js --env SCENARIO=load
k6 run k6/leaderboard-read.js
```

## Code Conventions

### TypeScript

- Strict mode enabled, ES2022 target
- ESM throughout (`"type": "module"`)
- Server imports use `.js` extensions (ESM resolution)
- Zod for all validation (env config, WS messages, HTTP bodies)
- No `any` in production code

### Backend Patterns

- **Config**: Zod-validated env vars, loaded once via `loadConfig()` / `getConfig()`
- **Logging**: `createLogger(name)` — pino with child loggers per module
- **Errors**: `AppError` class with `statusCode` and `code` for HTTP/WS errors
- **Redis**: Main client + subscriber client (pub/sub requires separate connection)
- **Metrics**: Prometheus via prom-client, exposed at `GET /metrics`
- **Idempotency**: Redis NX flag for click batch deduplication (`idem:{batchId}`, 300s TTL)
- **Rate limiting**: Sliding window sorted set per user
- **Session**: One WS connection per user; new connection kicks the old one

### Frontend Patterns

- **State**: Zustand store (`game.store.ts`) — single source of truth
- **Optimistic UI**: `localClicks` + `serverTotal` for instant feedback; reconciled on ACK
- **Click batching**: `useClicker` hook batches taps every 300ms, flushes on unmount
- **Leaderboard**: `useLeaderboard` hook patches own score, re-sorts, re-assigns ranks
- **WS lifecycle**: `useWebSocket` hook manages connection, routes messages to store
- **Components**: shadcn/ui primitives in `components/ui/`
- **Path alias**: `@/` maps to `apps/web/src/`

### WebSocket Message Types

Defined in `packages/shared/src/ws-messages.ts`:

- Client: `click:batch` (batchId UUID, clicks count)
- Server: `click:ack`, `leaderboard:top`, `leaderboard:rank`, `session:limit`, `session:kick`, `error`

### Redis Key Patterns

- `leaderboard` — Sorted Set (global scoreboard)
- `session:{userId}` — Hash (session data, 24h TTL)
- `token:{token}` — String (reverse lookup, 24h TTL)
- `idem:{batchId}` — String (dedup, 300s TTL)
- `sess:clicks:{userId}` — String (per-session counter)
- `rl:{userId}` — Sorted Set (rate limit window)
- `ws:conn:{userId}` — String (connection slot, 300s TTL)
- `clicks:stream` — Stream (for worker persistence)

## Important Files

| File | Purpose |
|------|---------|
| `apps/server/src/main.ts` | Server bootstrap (Fastify + plugins + routes) |
| `apps/server/src/config/env.schema.ts` | Zod env validation schema |
| `apps/server/src/transport/ws/click.handler.ts` | WebSocket handler (auth, click processing) |
| `apps/server/src/service/click.service.ts` | Click business logic (idempotency, limits, Redis ops) |
| `apps/server/src/service/leaderboard.service.ts` | Leaderboard queries + broadcast timer |
| `apps/server/src/service/auth.service.ts` | Telegram auth (HMAC-SHA256) + session management |
| `apps/server/src/provider/ws-adapter.provider.ts` | WS connection registry + Redis pub/sub |
| `apps/server/src/worker/click-sync.worker.ts` | Redis Stream consumer -> PostgreSQL batch insert |
| `apps/web/src/stores/game.store.ts` | Zustand store (all client state) |
| `apps/web/src/hooks/useClicker.ts` | Click batching logic |
| `apps/web/src/hooks/useWebSocket.ts` | WS connection lifecycle |
| `apps/web/src/hooks/useLeaderboard.ts` | Optimistic leaderboard with re-sorting |
| `packages/shared/src/constants.ts` | WS_EVENTS, DEFAULTS |
| `packages/shared/src/ws-messages.ts` | WS message type definitions |

## Architecture Decisions

1. **Redis for hot path, PostgreSQL for durability** — Clicks go to Redis first (sorted set + stream), worker syncs to PG asynchronously
2. **One WS per user** — Prevents multi-device score manipulation; new connection kicks old via pub/sub
3. **Client-side batching** — Reduces WS messages from 1/tap to ~3/second under rapid tapping
4. **Optimistic UI** — Counter updates instantly on tap; server ACK reconciles without losing unconfirmed taps
5. **Redis Streams for persistence** — At-least-once delivery with consumer groups; stream trimmed at 100k entries
