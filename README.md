# Tapster

High-load Telegram Mini App clicker game with real-time leaderboard. Players tap to earn points, compete on a live leaderboard, and celebrate milestones with confetti.

## Architecture

```
tapster/
├── apps/
│   ├── server/          # Fastify API + WebSocket server
│   └── web/             # React 19 + Vite SPA (Telegram WebApp)
├── packages/
│   └── shared/          # Shared types, constants, WS message schemas
├── prisma/              # Database schema & migrations
├── k6/                  # Load testing (smoke, load, stress, scale)
├── nginx/               # Production reverse proxy config
├── docker-compose.yml        # Base production stack
├── docker-compose.dev.yml    # Dev overrides (exposed ports)
└── docker-compose.prod.yml   # Horizontal scaling overlay (replicas, resource limits)
```

### System Design

```
                                                    ┌──────────────┐
                                              ┌────>│  API :3000   │──┐
┌─────────────┐     HTTPS      ┌──────────┐  │     └──────────────┘  │
│  Telegram    │ ──────────────>│  nginx   │──┤     ┌──────────────┐  │
│  WebApp      │                │  :80     │──┼────>│  API :3000   │──┤
└─────────────┘                │ ip_hash  │  │     └──────────────┘  │
                                └──────────┘  │     ┌──────────────┐  │
                                              └────>│  API :3000   │──┤
                                                    └──────────────┘  │
                                                                      │
                                     ┌────────────────────────────────┤
                                     │                                │
                                ┌────▼────┐                     ┌─────▼──────┐
                                │  Redis  │◄── pub/sub ────────>│ PostgreSQL │
                                │  :6379  │  (cross-instance)   │  :5432     │
                                └────┬────┘                     └────────────┘
                                     │                                ▲
                                     │  Redis Streams                 │
                                     │  (consumer groups)             │
                               ┌─────┴─────┐                         │
                               │           │  Batch INSERT            │
                          ┌────▼───┐  ┌────▼───┐                      │
                          │Worker 1│  │Worker 2│──────────────────────┘
                          └────────┘  └────────┘
```

The system scales horizontally. API instances are stateless — session state lives in Redis. nginx uses `ip_hash` for WebSocket sticky sessions. Workers share load via Redis Stream consumer groups with at-least-once delivery.

**Data flow:**

1. Player taps in the WebApp — clicks are batched client-side (300ms interval)
2. Batch is sent via WebSocket as `click:batch` message
3. API validates, deduplicates (idempotency), rate-limits, then:
   - Increments Redis sorted set (`leaderboard`) via `ZINCRBY`
   - Appends to Redis Stream (`clicks:stream`) for durable persistence
4. Worker consumes the stream and batch-inserts into PostgreSQL
5. Leaderboard broadcasts top 25 + personal ranks every 2 seconds via WebSocket

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19, Vite 6, TailwindCSS 4, Zustand 5 |
| Backend | Fastify 5, TypeScript, Zod |
| Database | PostgreSQL 16 (durable storage), Redis 7 (hot path) |
| ORM | Prisma 6 |
| WebSocket | @fastify/websocket (ws) |
| Metrics | Prometheus (prom-client) |
| Logging | Pino |
| Bot | Telegram Bot API (long polling) |
| Load testing | k6 |
| Deployment | Docker Compose, nginx, PM2 |

## Prerequisites

- Node.js >= 20
- Docker & Docker Compose
- A Telegram Bot Token (from [@BotFather](https://t.me/BotFather))
- ngrok or similar HTTPS tunnel (for local development)

## Quick Start

### 1. Clone and install

```bash
git clone <repo-url> tapster
cd tapster
npm install
```

### 2. Start infrastructure

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d redis postgres
```

This starts Redis on `localhost:6380` and PostgreSQL on `localhost:5433`.

### 3. Configure environment

```bash
cp .env.example .env
```

Edit `.env` with your values:

```env
# Required
TELEGRAM_BOT_TOKEN=123456:ABC-DEF...
WEB_APP_URL=https://<your-ngrok-domain>.ngrok-free.dev
DATABASE_URL=postgresql://tapster:tapster@localhost:5433/tapster
REDIS_URL=redis://localhost:6380

# Server
HOST=0.0.0.0
PORT=3000
LOG_LEVEL=debug
NODE_ENV=development

# Game tuning (all have sensible defaults)
GAME_MAX_CLICKS_PER_SESSION=10000
GAME_SESSION_DURATION_SEC=3600
GAME_BATCH_MAX_CLICKS=15
GAME_BATCH_INTERVAL_MS=300
GAME_RATE_LIMIT_WINDOW_SEC=1
GAME_RATE_LIMIT_MAX_BATCHES=20

# Leaderboard
LEADERBOARD_BROADCAST_INTERVAL_MS=2000
LEADERBOARD_TOP_SIZE=25
```

### 4. Run database migrations

```bash
cd prisma
npx prisma migrate deploy
cd ..
```

### 5. Build shared package

```bash
cd packages/shared
npm run build
cd ../..
```

### 6. Start all services

Open 4 terminals:

```bash
# Terminal 1 — API server
node --env-file=.env --import=tsx apps/server/src/main.ts

# Terminal 2 — Click sync worker
node --env-file=.env --import=tsx apps/server/src/worker/index.ts

# Terminal 3 — Telegram bot
node --env-file=.env --import=tsx apps/server/src/bot/index.ts

# Terminal 4 — Frontend dev server
cd apps/web && npx vite --host 0.0.0.0
```

### 7. Set up ngrok tunnel

```bash
ngrok http 5173
```

Copy the ngrok URL and update `WEB_APP_URL` in `.env`, then restart the bot.

### 8. Open in Telegram

Send `/start` to your bot. Tap "Play Tapster" to launch the Mini App.

## Makefile Commands

All common operations are available via `make`. Run `make help` to see every target.

**Quick start alternative:**

```bash
make setup    # install deps + typecheck shared + run migrations
make infra    # start Redis (:6380) + Postgres (:5433)
make dev      # start all services in tmux (or see per-service commands)
```

### Infrastructure

| Command | Description |
|---------|-------------|
| `make infra` | Start Redis + Postgres for development |
| `make infra-stop` | Stop development infrastructure |
| `make infra-logs` | Tail infrastructure container logs |

### Database

| Command | Description |
|---------|-------------|
| `make db-migrate` | Run `prisma migrate deploy` |
| `make db-migrate-dev` | Run `prisma migrate dev` (create new migrations) |
| `make db-generate` | Run `prisma generate` |
| `make db-studio` | Open Prisma Studio |
| `make db-reset` | Reset database (`prisma migrate reset`) |

### Build

| Command | Description |
|---------|-------------|
| `make build-shared` | Typecheck shared package |
| `make build-server` | Build server (tsc) |
| `make build-web` | Build web app (tsc + vite) |
| `make build` | Build all (shared first, then server + web in parallel) |

### Development

| Command | Description |
|---------|-------------|
| `make dev-api` | Start API server with tsx watch |
| `make dev-worker` | Start click-sync worker with tsx watch |
| `make dev-bot` | Start Telegram bot with tsx watch |
| `make dev-web` | Start Vite dev server |
| `make dev` | Start all services in a tmux session |

### Typecheck

| Command | Description |
|---------|-------------|
| `make typecheck` | Typecheck all packages |
| `make typecheck-server` | Typecheck server only |
| `make typecheck-web` | Typecheck web only |

### Testing (k6)

| Command | Description |
|---------|-------------|
| `make test-smoke` | Smoke test (10 VUs, 30s) |
| `make test-load` | Load test (50-200 VUs, 5min) |
| `make test-stress` | Stress test (500 VUs, 10min) |
| `make test-leaderboard` | Leaderboard read performance |
| `make test-scale-20k` | Scale test (20k VUs, requires `prod-scale`) |
| `make test-scale-30k` | Scale test (30k VUs, requires `prod-scale`) |

### Production

| Command | Description |
|---------|-------------|
| `make prod` | Start full production stack (single instance) |
| `make prod-build` | Build and start production Docker images |
| `make prod-stop` | Stop production stack |
| `make prod-logs` | Tail production logs |
| `make prod-scale` | Start scaled stack (3 API + 2 workers) |
| `make prod-scale-stop` | Stop scaled stack |
| `make prod-scale-status` | Show running instances and health |

### Utilities

| Command | Description |
|---------|-------------|
| `make clean` | Remove dist directories and caches |
| `make install` | Install all dependencies |
| `make setup` | Full setup (install + typecheck shared + migrate DB) |
| `make help` | Show all available targets |

## Environment Variables Reference

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `TELEGRAM_BOT_TOKEN` | Yes | — | Bot token from BotFather |
| `WEB_APP_URL` | Yes | — | Public HTTPS URL of the web app |
| `DATABASE_URL` | Yes | — | PostgreSQL connection string |
| `REDIS_URL` | No | `redis://localhost:6379` | Redis connection string |
| `HOST` | No | `0.0.0.0` | API server bind address |
| `PORT` | No | `3000` | API server port |
| `INSTANCE_ID` | No | `process.pid` | Stable instance identifier for worker consumer groups |
| `LOG_LEVEL` | No | `info` | Pino log level |
| `NODE_ENV` | No | `development` | Environment (`development`, `production`, `test`) |
| `GAME_MAX_CLICKS_PER_SESSION` | No | `10000` | Max taps per session |
| `GAME_SESSION_DURATION_SEC` | No | `3600` | Session duration in seconds |
| `GAME_BATCH_MAX_CLICKS` | No | `15` | Max clicks per WebSocket batch |
| `GAME_BATCH_INTERVAL_MS` | No | `300` | Client-side batch interval |
| `GAME_RATE_LIMIT_WINDOW_SEC` | No | `1` | Rate limit sliding window |
| `GAME_RATE_LIMIT_MAX_BATCHES` | No | `20` | Max batches per window |
| `LEADERBOARD_BROADCAST_INTERVAL_MS` | No | `2000` | Leaderboard push interval |
| `LEADERBOARD_TOP_SIZE` | No | `25` | Number of top players shown |

## API Reference

### HTTP Endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `POST` | `/auth/telegram` | No | Authenticate via Telegram initData |
| `POST` | `/auth/test` | No | Dev-only test auth (disabled in production) |
| `GET` | `/health` | No | Health check (pings Redis) |
| `GET` | `/metrics` | No | Prometheus metrics |

#### POST /auth/telegram

```json
// Request
{ "initData": "<Telegram.WebApp.initData string>" }

// Response 200
{
  "token": "session-token-uuid",
  "user": {
    "id": 1,
    "username": "player1",
    "firstName": "John"
  }
}
```

### WebSocket Protocol

Connect to `ws://<host>/ws?token=<session-token>`.

#### Client -> Server

```json
{
  "type": "click:batch",
  "batchId": "uuid-v4",
  "clicks": 5
}
```

#### Server -> Client

```json
// Click acknowledgement
{ "type": "click:ack", "total": 150, "remaining": 9850 }

// Leaderboard broadcast (every 2s)
{
  "type": "leaderboard:top",
  "players": [
    { "userId": 1, "username": "alice", "firstName": "Alice", "rank": 1, "score": 5000 }
  ]
}

// Personal rank (for users outside top N)
{ "type": "leaderboard:rank", "rank": 42, "score": 120 }

// Session limit reached
{ "type": "session:limit", "remaining": 0 }

// Kicked (another device connected)
{ "type": "session:kick", "reason": "new_connection" }

// Error
{ "type": "error", "code": "RATE_LIMITED", "message": "Too many requests" }
```

## Redis Data Model

| Key Pattern | Type | TTL | Purpose |
|------------|------|-----|---------|
| `leaderboard` | Sorted Set | — | Global scoreboard (member: `user:{id}`, score: total clicks) |
| `session:{userId}` | Hash | 24h | Session data (token, telegramId) |
| `token:{token}` | String | 24h | Reverse lookup: token -> userId |
| `idem:{batchId}` | String | 300s | Click batch deduplication |
| `sess:clicks:{userId}` | String | session duration | Per-session click counter |
| `rl:{userId}` | Sorted Set | window + 1s | Rate limit sliding window |
| `ws:conn:{userId}` | String | 300s | WebSocket connection slot |
| `clicks:stream` | Stream | trimmed at 100k | Click events for worker persistence |

**Pub/Sub channels:**
- `ws:broadcast` — global messages to all connected clients
- `ws:user:{userId}` — messages to a specific user

## Database Schema

```sql
CREATE TABLE users (
  id          SERIAL PRIMARY KEY,
  telegram_id BIGINT UNIQUE NOT NULL,
  username    TEXT,
  first_name  TEXT,
  total_clicks BIGINT DEFAULT 0,
  created_at  TIMESTAMPTZ DEFAULT now(),
  updated_at  TIMESTAMPTZ DEFAULT now()
);
```

The `total_clicks` column is the durable source of truth. Redis sorted set is the hot-path used for real-time reads. The worker syncs Redis -> PostgreSQL via Redis Streams.

## Frontend Architecture

```
apps/web/src/
├── app/App.tsx           # Root component, auth flow, game layout
├── components/
│   ├── Counter.tsx        # Displays serverTotal + localClicks
│   ├── ClickButton.tsx    # TAP button with haptic feedback
│   ├── Leaderboard.tsx    # Animated leaderboard (absolute positioning)
│   ├── BottomSheet.tsx    # Draggable bottom sheet (touch gestures)
│   ├── UserRank.tsx       # Personal rank display
│   └── ui/                # shadcn/ui primitives (button, badge, card)
├── hooks/
│   ├── useWebSocket.ts    # WS lifecycle, message routing to store
│   ├── useClicker.ts      # Click batching (300ms), flush on unmount
│   └── useLeaderboard.ts  # Optimistic re-sorting of leaderboard
├── stores/
│   └── game.store.ts      # Zustand store (auth, clicks, leaderboard)
└── lib/
    ├── api.ts             # HTTP client (auth)
    ├── ws-client.ts       # WebSocket client with auto-reconnect
    └── telegram.ts        # Telegram WebApp SDK wrapper
```

### Optimistic Updates

The frontend maintains two click counters:

- `serverTotal` — last confirmed total from the server
- `localClicks` — unconfirmed taps since last ACK

Display total = `serverTotal + localClicks`. When a `click:ack` arrives, only the confirmed portion is subtracted from `localClicks`, preserving any taps made between send and ACK.

The leaderboard re-sorts optimistically: your score is patched with the optimistic total, entries are sorted by score, and ranks are recalculated. CSS transitions on `top` property animate rank changes smoothly.

### UI Features

- **Bottom sheet leaderboard** — swipe up to expand full-screen, swipe down to collapse
- **Animated rank changes** — players slide smoothly when positions change
- **Confetti celebration** — burst from left, right, and center when reaching 10,000 taps
- **Session kick screen** — shown when another device connects
- **Progressive loading** — "Authenticating..." -> "Connecting..." -> "Syncing..."
- **Haptic feedback** — vibration on tap (Telegram WebApp API)

## Horizontal Scaling

The application scales horizontally out of the box. API servers are stateless — all session and game state is stored in Redis. WebSocket connections are pinned to specific instances via nginx `ip_hash`, and cross-instance messaging uses Redis pub/sub.

### Quick Start

```bash
# Start with 3 API replicas + 2 workers (default)
make prod-scale

# Custom replica counts
API_REPLICAS=5 WORKER_REPLICAS=3 make prod-scale

# Check instance health
make prod-scale-status

# Stop
make prod-scale-stop
```

### How It Works

| Component | Scaling strategy |
|-----------|-----------------|
| **API servers** | Stateless replicas behind nginx `ip_hash` (sticky sessions for WebSocket) |
| **Click workers** | Redis Stream consumer groups — each message processed exactly once across all workers |
| **nginx** | Single entry point, distributes traffic based on client IP hash |
| **Redis** | Single instance (can be replaced with Redis Cluster for extreme scale) |
| **PostgreSQL** | Single instance (read replicas for analytics workloads) |

### Architecture Details

- **Sticky sessions** — nginx `ip_hash` ensures a WebSocket connection always reaches the same API instance. This is required because the `localClients` map (which socket belongs to which user) is process-local.
- **Cross-instance messaging** — Redis pub/sub delivers leaderboard broadcasts and session-kick messages across all API instances. Every instance subscribes to the `ws:broadcast` channel and per-user channels.
- **Worker consumer groups** — Multiple workers consume from the `clicks:stream` Redis Stream via `XREADGROUP`. Redis guarantees each message is delivered to exactly one consumer in the group. Workers recover pending (unacked) messages on startup.
- **Connection slots** — Redis NX keys prevent duplicate WebSocket connections across instances. A new connection kicks the old one via pub/sub.
- **Docker healthchecks** — API containers have `HEALTHCHECK` that hits `/health`. Unhealthy instances are restarted automatically.
- **Resource limits** — The `docker-compose.prod.yml` overlay sets CPU and memory limits per service to prevent noisy-neighbor issues.

### Configuration

The production overlay (`docker-compose.prod.yml`) supports environment variables:

| Variable | Default | Description |
|----------|---------|-------------|
| `API_REPLICAS` | `3` | Number of API server instances |
| `WORKER_REPLICAS` | `2` | Number of click-sync worker instances |
| `INSTANCE_ID` | `process.pid` | Stable worker identifier (set per container for predictable consumer names) |

### Scale Testing

After starting the scaled stack, run the dedicated scale tests:

```bash
# 20,000 concurrent VUs (ramp: 5k → 10k → 20k, hold 2min)
make test-scale-20k

# 30,000 concurrent VUs (ramp: 5k → 15k → 25k → 30k, hold 3min)
make test-scale-30k
```

These scenarios use more users (200-300 auth tokens) and longer click durations to properly stress-test the load-balanced setup.

## Load Testing

k6 scenarios are in the `k6/` directory.

```bash
# Smoke test (10 VUs, 30s)
k6 run k6/scenarios/click-storm.js --env SCENARIO=smoke

# Load test (1k-5k VUs, 9min)
k6 run k6/scenarios/click-storm.js --env SCENARIO=load

# Stress test (1k-10k VUs, 6min)
k6 run k6/scenarios/click-storm.js --env SCENARIO=stress

# Scale tests (requires `make prod-scale` first)
k6 run k6/scenarios/click-storm.js --env SCENARIO=scale-20k --env USER_COUNT=200
k6 run k6/scenarios/click-storm.js --env SCENARIO=scale-30k --env USER_COUNT=300

# Leaderboard read performance
k6 run k6/scenarios/leaderboard-read.js
```

## Production Deployment

### Docker Compose

```bash
# Single-instance stack
docker compose up -d --build

# Horizontally scaled stack (3 API + 2 workers)
make prod-scale

# Custom replica counts
API_REPLICAS=5 WORKER_REPLICAS=3 make prod-scale

# Check logs
docker compose logs -f api worker
```

The production stack includes nginx (port 80), API, worker, Redis, and PostgreSQL. The scaled variant uses `docker-compose.prod.yml` overlay with configurable replicas, resource limits, and Docker healthchecks.

### PM2 (bare metal)

```bash
# Build everything
npm run build --workspaces

# Run migrations
npx prisma migrate deploy

# Start with PM2
pm2 start ecosystem.config.cjs
```

PM2 runs the API in cluster mode (max instances) and the worker as a single fork.

### nginx

Production nginx config (`nginx/nginx.conf`) handles:

- Static file serving (built web app)
- API proxy (`/auth/*`, `/health`)
- WebSocket upgrade (`/ws`) with 24h read timeout
- Rate limiting on auth endpoints (100 req/s per IP, burst 20)
- `ip_hash` sticky sessions for load-balanced WebSocket connections

## CI/CD & Deployment

Automated CI/CD via GitHub Actions. Push to `dev` triggers CI checks followed by parallel deployment of the server (Railway) and web app (Cloudflare Pages).

### Pipeline Overview

```
push to any branch ──> CI (typecheck shared + server + web)
push to dev branch ──> CI ──> Deploy Server (Railway) + Deploy Web (Cloudflare Pages)
```

- **CI** (`ci.yml`) runs on every push and PR: installs dependencies, builds the shared package, generates the Prisma client, and typechecks both `server` and `web`.
- **Deploy** (`deploy.yml`) runs only on push to `dev`: waits for CI to pass, then deploys server services to Railway and the web SPA to Cloudflare Pages in parallel.

### Required GitHub Secrets

Configure these in your repository under **Settings > Secrets and variables > Actions**:

| Secret | Source | Description |
|--------|--------|-------------|
| `RAILWAY_TOKEN` | [Railway Dashboard](https://railway.app/account/tokens) | Project-scoped deploy token |
| `CLOUDFLARE_API_TOKEN` | [Cloudflare Dashboard](https://dash.cloudflare.com/profile/api-tokens) | API token with "Cloudflare Pages: Edit" permission |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare Dashboard > Account Home | Your Cloudflare account ID |

Optionally, set **repository variables** (Settings > Variables) for the web build:

| Variable | Example | Description |
|----------|---------|-------------|
| `VITE_API_URL` | `https://api.tapster.example.com` | Production API base URL |
| `VITE_WS_URL` | `wss://api.tapster.example.com/ws` | Production WebSocket URL |

### Free Hosting Setup

#### 1. Railway.app (API + Worker + Bot)

1. Create a new project at [railway.app](https://railway.app)
2. Link your GitHub repository
3. Create three services from the same repo, each using `apps/server/Dockerfile`:
   - **api** -- default start command (`node dist/main.js`)
   - **worker** -- custom start command: `node dist/worker/index.js`
   - **bot** -- custom start command: `node dist/bot/index.js`
4. Set environment variables on each service (see table below)
5. Generate a project-scoped deploy token and add it as `RAILWAY_TOKEN` in GitHub secrets

#### 2. Neon.tech (PostgreSQL)

1. Create a free database at [neon.tech](https://neon.tech)
2. Copy the connection string (format: `postgresql://user:pass@host/dbname?sslmode=require`)
3. Set this as `DATABASE_URL` in Railway service variables

#### 3. Upstash.com (Redis)

1. Create a free Redis database at [upstash.com](https://upstash.com)
2. Copy the Redis URL (format: `rediss://default:token@host:port`)
3. Set this as `REDIS_URL` in Railway service variables

#### 4. Cloudflare Pages (Web SPA)

1. Create a Pages project at [dash.cloudflare.com](https://dash.cloudflare.com) named `tapster`
2. No build settings needed -- the GitHub Action handles the build and deploys the `apps/web/dist` directory
3. Create an API token with **Cloudflare Pages: Edit** permission
4. Add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` to GitHub secrets

### Railway Environment Variables

Set these on all three Railway services (api, worker, bot):

| Variable | Value |
|----------|-------|
| `DATABASE_URL` | Neon.tech connection string |
| `REDIS_URL` | Upstash Redis URL |
| `TELEGRAM_BOT_TOKEN` | Bot token from BotFather |
| `WEB_APP_URL` | Your Cloudflare Pages URL (e.g., `https://tapster.pages.dev`) |
| `NODE_ENV` | `production` |
| `PORT` | `3000` (for api service only) |

### How the Pipeline Works

1. Developer pushes code to the `dev` branch
2. **CI job** runs: installs deps, builds shared package, generates Prisma client, typechecks server and web
3. If CI passes, two deploy jobs run **in parallel**:
   - **deploy-server**: Railway CLI deploys all three services (api, worker, bot), then runs `prisma migrate deploy`
   - **deploy-web**: Builds the React SPA with Vite and deploys to Cloudflare Pages via Wrangler
4. Railway automatically restarts services with the new Docker image
5. Cloudflare Pages serves the new static build globally via CDN

## Monitoring

### Prometheus Metrics

Available at `GET /metrics`:

| Metric | Type | Description |
|--------|------|-------------|
| `tapster_ws_connections` | Gauge | Active WebSocket connections |
| `tapster_click_batches_total` | Counter | Click batches (labels: `status`) |
| `tapster_clicks_total` | Counter | Total clicks processed |
| `tapster_click_batch_duration_seconds` | Histogram | Batch processing latency |
| `tapster_auth_total` | Counter | Auth attempts (labels: `status`) |
| `tapster_rate_limit_total` | Counter | Rate limit hits |
| `tapster_leaderboard_broadcast_duration_seconds` | Histogram | Broadcast latency |
| `tapster_sync_*` | Various | Worker sync metrics |

### Health Check

```bash
curl http://localhost:3000/health
# {"status":"ok"}
```

## Security

- **Telegram initData validation** — HMAC-SHA256 per [Telegram Web App protocol](https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app)
- **Session tokens** — Random UUIDs stored in Redis with 24h TTL
- **One device per user** — New WebSocket connections kick previous sessions
- **Rate limiting** — Sliding window per user (default: 20 batches/second)
- **Idempotency** — Click batches are deduplicated via UUID + Redis NX
- **Session click limits** — 10,000 clicks per session (configurable)
- **Config validation** — All env vars validated with Zod on startup
- **Test auth disabled in production** — `/auth/test` endpoint returns 403
