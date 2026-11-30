# Kabuktan bağımsız: Windows'ta cmd/PowerShell, Linux/macOS'ta sh ile aynı şekilde çalışır.
# Koşullar kabukta değil, make'in kendisinde (wildcard) değerlendirilir.

# Vite iskeleti 5. aşamada kurulunca frontend hedefleri devreye girer.
HAS_FRONTEND := $(wildcard frontend/vite.config.ts)

.PHONY: dev test lint backend-dev frontend-dev backend-test frontend-test backend-lint frontend-lint

# Backend ve frontend birlikte (frontend 5. aşamada eklenecek).
dev:
	$(MAKE) -j2 backend-dev frontend-dev

backend-dev:
	cd backend && uv run uvicorn dsp.api.main:app --reload --port 8000

test: backend-test frontend-test

backend-test:
	cd backend && uv run pytest

lint: backend-lint frontend-lint

backend-lint:
	cd backend && uv run ruff check . && uv run ruff format --check .

ifneq ($(HAS_FRONTEND),)
frontend-dev:
	cd frontend && pnpm dev

frontend-test:
	cd frontend && pnpm test

frontend-lint:
	cd frontend && pnpm lint && pnpm typecheck
else
frontend-dev frontend-test frontend-lint:
	@echo frontend henuz kurulmadi, atlaniyor
endif
