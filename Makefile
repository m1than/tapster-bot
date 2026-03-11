# ============================================================================
#  Tapster — Telegram Mini App Clicker Game
# ============================================================================
#  Usage: make <target>
#  Run `make help` for a list of all available targets.
# ============================================================================

.DEFAULT_GOAL := help

# Docker compose files
DC         := docker compose
DC_DEV     := $(DC) -f docker-compose.yml -f docker-compose.dev.yml
DC_PROD    := $(DC) -f docker-compose.yml -f docker-compose.prod.yml
NODE_RUN   := node --env-file=.env --import=tsx

# ============================================================================
#  Infrastructure
# ============================================================================

.PHONY: infra
infra: ## Start Redis (:6380) + Postgres (:5433) for development
	$(DC_DEV) up -d redis postgres

.PHONY: infra-stop
infra-stop: ## Stop development infrastructure
	$(DC_DEV) down

.PHONY: infra-logs
infra-logs: ## Show infrastructure container logs
	$(DC_DEV) logs -f redis postgres

# ============================================================================
#  Database
# ============================================================================

.PHONY: db-migrate
db-migrate: ## Run prisma migrate deploy
	npx prisma migrate deploy

.PHONY: db-migrate-dev
db-migrate-dev: ## Run prisma migrate dev (create new migrations)
	npx prisma migrate dev

.PHONY: db-generate
db-generate: ## Run prisma generate
	npx prisma generate

.PHONY: db-studio
db-studio: ## Open Prisma Studio
	npx prisma studio

.PHONY: db-reset
db-reset: ## Reset database (prisma migrate reset)
	npx prisma migrate reset

# ============================================================================
#  Build
# ============================================================================

.PHONY: build-shared
build-shared: ## Typecheck shared package
	cd packages/shared && npx tsc --noEmit

.PHONY: build-server
build-server: ## Build server (tsc)
	cd apps/server && npm run build

.PHONY: build-web
build-web: ## Build web app (tsc + vite build)
	cd apps/web && npm run build

.PHONY: build
build: build-shared ## Build all (shared first, then server + web in parallel)
	$(MAKE) -j2 build-server build-web

# ============================================================================
#  Development
# ============================================================================

.PHONY: dev-api
dev-api: ## Start API server (tsx watch + .env)
	$(NODE_RUN) --watch apps/server/src/main.ts

.PHONY: dev-worker
dev-worker: ## Start click-sync worker (tsx watch + .env)
	$(NODE_RUN) --watch apps/server/src/worker/index.ts

.PHONY: dev-bot
dev-bot: ## Start Telegram bot (tsx watch + .env)
	$(NODE_RUN) --watch apps/server/src/bot/index.ts

.PHONY: dev-web
dev-web: ## Start Vite dev server
	cd apps/web && npx vite --host 0.0.0.0

.PHONY: dev
dev: ## Start all dev services (requires tmux)
	@command -v tmux >/dev/null 2>&1 || { \
		echo "=== tmux not found. Start each service in a separate terminal: ==="; \
		echo "  make dev-api"; \
		echo "  make dev-worker"; \
		echo "  make dev-bot"; \
		echo "  make dev-web"; \
		exit 1; \
	}
	tmux new-session -d -s tapster 'make dev-api'  \; \
		split-window -h 'make dev-worker' \; \
		split-window -v 'make dev-bot'    \; \
		select-pane -t 0                  \; \
		split-window -v 'make dev-web'    \; \
		select-layout tiled               \; \
		attach

# ============================================================================
#  Typecheck
# ============================================================================

.PHONY: typecheck
typecheck: ## Typecheck all packages
	cd packages/shared && npx tsc --noEmit
	cd apps/server && npx tsc --noEmit
	cd apps/web && npx tsc --noEmit

.PHONY: typecheck-server
typecheck-server: ## Typecheck server only
	cd apps/server && npx tsc --noEmit

.PHONY: typecheck-web
typecheck-web: ## Typecheck web only
	cd apps/web && npx tsc --noEmit

# ============================================================================
#  Testing (k6)
# ============================================================================

.PHONY: test-smoke
test-smoke: ## k6 smoke test (10 VUs, 30s)
	k6 run k6/click-storm.js --env SCENARIO=smoke

.PHONY: test-load
test-load: ## k6 load test (50-200 VUs, 5min)
	k6 run k6/click-storm.js --env SCENARIO=load

.PHONY: test-stress
test-stress: ## k6 stress test (500 VUs, 10min)
	k6 run k6/click-storm.js --env SCENARIO=stress

.PHONY: test-leaderboard
test-leaderboard: ## k6 leaderboard read performance
	k6 run k6/leaderboard-read.js

.PHONY: test-scale-20k
test-scale-20k: ## k6 scale test — 20k VUs (requires prod-scale)
	k6 run k6/scenarios/click-storm.js --env SCENARIO=scale-20k --env USER_COUNT=200 --env CLICK_DURATION=10000

.PHONY: test-scale-30k
test-scale-30k: ## k6 scale test — 30k VUs (requires prod-scale)
	k6 run k6/scenarios/click-storm.js --env SCENARIO=scale-30k --env USER_COUNT=300 --env CLICK_DURATION=10000

# ============================================================================
#  Production
# ============================================================================

.PHONY: prod
prod: ## Start full production stack (docker compose up)
	$(DC) up -d

.PHONY: prod-build
prod-build: ## Build production Docker images
	$(DC) up -d --build

.PHONY: prod-stop
prod-stop: ## Stop production stack
	$(DC) down

.PHONY: prod-logs
prod-logs: ## Show production logs
	$(DC) logs -f

.PHONY: prod-scale
prod-scale: ## Start scaled stack (API_REPLICAS=3 WORKER_REPLICAS=2)
	API_REPLICAS=$(or $(API_REPLICAS),3) WORKER_REPLICAS=$(or $(WORKER_REPLICAS),2) \
		$(DC_PROD) up -d --build

.PHONY: prod-scale-30k
prod-scale-30k: ## Scale for 30k test (6 API + 3 workers)
	API_REPLICAS=6 WORKER_REPLICAS=3 \
		$(DC_PROD) up -d --build

.PHONY: prod-scale-stop
prod-scale-stop: ## Stop scaled production stack
	$(DC_PROD) down

.PHONY: prod-scale-status
prod-scale-status: ## Show scaled instance status
	$(DC_PROD) ps

# ============================================================================
#  Utilities
# ============================================================================

.PHONY: clean
clean: ## Remove dist directories and caches
	rm -rf apps/server/dist apps/web/dist
	rm -rf node_modules/.cache apps/*/node_modules/.cache packages/*/node_modules/.cache

.PHONY: install
install: ## Install all dependencies (npm install)
	npm install

.PHONY: setup
setup: install build-shared db-migrate ## Full setup: install + typecheck shared + migrate DB
	@echo "Setup complete. Run 'make infra' to start Redis + Postgres, then 'make dev' to start developing."

# ============================================================================
#  Help
# ============================================================================

.PHONY: help
help: ## Show this help message
	@echo ""
	@echo "  Tapster — Available Make Targets"
	@echo "  ================================"
	@echo ""
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-20s\033[0m %s\n", $$1, $$2}'
	@echo ""
