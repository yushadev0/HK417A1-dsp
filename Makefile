.PHONY: dev test backend-dev frontend-dev backend-test frontend-test lint

# Backend ve frontend birlikte (frontend 5. aşamada eklenecek).
dev:
	$(MAKE) -j2 backend-dev frontend-dev

backend-dev:
	cd backend && uv run uvicorn dsp.api.main:app --reload --port 8000

frontend-dev:
	@if [ -f frontend/package.json ]; then cd frontend && pnpm dev; else echo "frontend henüz kurulmadı, atlanıyor"; fi

test: backend-test frontend-test

backend-test:
	cd backend && uv run pytest

frontend-test:
	@if [ -f frontend/package.json ]; then cd frontend && pnpm test; else echo "frontend henüz kurulmadı, atlanıyor"; fi

lint:
	cd backend && uv run ruff check . && uv run ruff format --check .
