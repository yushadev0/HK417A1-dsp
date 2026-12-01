# HK417A1 Disassembly/Assembly Sequence Optimization

**English** · [Türkçe](README.tr.md)

A course project that optimizes the field disassembly and reassembly sequence of the HK417A1 on a
precedence graph and plays the result back live on a real 3D model. Brute force, greedy, a
genetic algorithm (with and without elitism) and ant colony optimization run side by side; their
convergence is streamed to the browser and the best sequence is animated part by part.

**Live demo:** <https://yusa.app/hk417a1/> (desktop browser; the interface is in Turkish and
English)

> **Assumption:** The disassembly sequence is not taken from an official manual. The part and
> precedence model is **derived** from the AR-10 style receiver and short-stroke piston
> architecture; it is not an official sequence. Times and penalties are estimates. Small internal
> parts are simplified in the 3D model.

Project brief (Turkish): [`docs/PROJE_YONERGESI.md`](docs/PROJE_YONERGESI.md)

## Features

- **One data source.** Parts, precedence, times, tools, orientations and removal paths live in
  [`backend/data/hk417a1.yaml`](backend/data/hk417a1.yaml). The assembly graph is not written
  separately; it is the disassembly graph reversed.
- **Four algorithms behind one interface** (`run(problem, params, seed) -> Iterator[Progress]`),
  one cost function, and seed-only randomness: the same seed always gives the same result.
- **Two modes.** Constrained (default): GA and ACO never build an invalid sequence. Unconstrained
  experiment: every permutation is allowed and violations cost a penalty.
- **Live analysis.** Convergence curves stream over WebSocket; a comparison table shows best
  cost, gap to the optimum, sequences tried and run time; the precedence graph follows playback.
- **3D playback.** Each part leaves along its real removal path (multi-segment, collision-checked
  in Blender), the upper receiver hinges open on the rear takedown pin, and animation length is
  proportional to the modeled step time.
- **Built for a classroom.** Presentation mode (`P`), a cinematic camera (`C`), keyboard control,
  offline replay of saved scenarios when the backend is unreachable, and a notice on narrow
  screens.
- **Bilingual.** Turkish and English UI (TR/EN switch, remembered per browser). Part and
  algorithm names come from the data in both languages.

## Getting started

Requirements: [uv](https://docs.astral.sh/uv/) (Python 3.11+), Node.js 20+ and pnpm.

```bash
make dev      # backend (8000) + frontend (5173) → http://localhost:5173
make test     # backend + frontend tests
make lint     # Ruff, ESLint, Prettier, tsc
```

The Makefile is shell-independent (cmd, PowerShell and bash). On Windows:
`winget install --id ezwinports.make -e`.

### Backend

```bash
cd backend
uv sync
uv run pytest
uv run ruff check . && uv run ruff format .

uv run python -m dsp.cli info              # parts and number of valid sequences
uv run python -m dsp.cli run --algo brute  # exact optimum with a step-by-step breakdown
uv run python -m dsp.cli run --algo brute --mode disassembly --out ../result.json
uv run python -m dsp.cli run --algo ga --label ga_elitizmsiz --param elite_count=0
uv run python -m dsp.cli compare --seed 42 # all algorithms, gap to the optimum (%)

uv run uvicorn dsp.api.main:app --reload --port 8000   # API; Swagger at http://localhost:8000/docs
uv run python -m dsp.cli watch <run_id>               # follow a running job from the terminal
```

CLI options: `--mode` (`disassembly`, `assembly`, `disassembly+assembly`), `--constraints`
(`precedence`, `none`), `--violation-penalty`, `--include-body`, `--seed`, `--param NAME=VALUE`,
`--budget` (`sunum` = presentation, `varsayilan` = full), `--out`.

### Frontend

```bash
cd frontend
pnpm install     # also copies the Draco decoder to public/draco (offline)
pnpm dev         # http://localhost:5173
pnpm test        # Vitest
pnpm lint        # ESLint + Prettier
pnpm build       # dist/
pnpm gen:api     # regenerate src/api/schema.d.ts from OpenAPI (backend must be running)
```

The backend URL defaults to `http://127.0.0.1:8000`; set `VITE_API_URL` to change it (it may be
relative, e.g. `/hk417a1/api`).

### Offline copies and saved scenarios

Used by replay mode when the backend is unreachable:

```bash
cd backend
uv run python -m dsp.cli export
uv run python -m dsp.cli scenario varsayilan --title "Tüm algoritmalar" --title-en "All algorithms"
uv run python -m dsp.cli scenario kisitsiz --title "Kısıtsız deney" --title-en "Unconstrained experiment" \
  --constraints none --violation-penalty 20
uv run python -m dsp.cli scenario tam_butce --title "Tam bütçe" --title-en "Full budget" --budget varsayilan
```

`compare` and `scenario` use the **presentation budget** by default (`--budget sunum`): GA 20
individuals × 30 generations, ACO 5 ants × 10 iterations. With this budget the curves really do
descend and the algorithms do not always find the optimum. Use `--budget varsayilan` for the full
budget.

## Deployment (Docker)

`docker-compose.yml` runs two containers:

- `api`: FastAPI under uvicorn.
- `web`: nginx serving the built frontend under `/hk417a1/` and proxying `/hk417a1/api/`
  (REST and WebSocket) to `api`. Only `127.0.0.1:8040` is published.

```bash
# frontend/public/models/hk417a1.glb must be in place first (see "3D model")
docker compose up -d --build
```

A host nginx then forwards `/hk417a1/` to `127.0.0.1:8040` with the WebSocket upgrade headers.
The base path is a build argument (`BASE_PATH`, default `/hk417a1/`).

## Architecture

```
backend/
  data/hk417a1.yaml      single source of truth: parts, precedence, times, removal paths, hinges
  dsp/core/model.py      YAML loading and validation, cost_overrides
  dsp/core/graph.py      precedence graph, cycle check, assembly graph, violations, topological orders
  dsp/core/problem.py    model + mode + constraint settings (Problem)
  dsp/core/cost.py       the one cost function: evaluate(problem, sequence)
  dsp/algorithms/        shared interface: run(problem, params, seed) -> Iterator[Progress]
    base.py              Progress, parameter schema (ParamSpec), seeded randomness
    operators.py         precedence-preserving and standard permutation operators
    brute.py greedy.py ga.py aco.py
  dsp/api/main.py        FastAPI app (create_app)
  dsp/api/schemas.py     Pydantic schemas; frontend types are generated from these
  dsp/api/jobs.py        run management (background thread, cancellation)
  dsp/api/stream.py      WebSocket stream, rate limit
  dsp/cli.py             command line
frontend/src/
  api/                   generated types (schema.d.ts), REST client, TanStack Query, WebSocket
  i18n/                  Turkish/English dictionaries, language store
  store/                 Zustand: run, playback, configuration, app state
  scene/                 R3F scene; GLB → part mapping (by node name only), cinematic camera
  panels/                parameters (algorithm tiles), analysis, timeline, presentation rail
  lib/                   pure presentation logic (playback plan, requests, layout) + tests
  ui/                    design tokens (tokens.ts), controls, number formatting
```

All computation happens in the backend and all presentation in the frontend; they talk only over
HTTP and WebSocket.

## Cost model

The decision variable is the **disassembly sequence**. The assembly sequence is its reverse and
is evaluated against the reversed precedence graph, so no separate assembly optimization is
needed.

```
total time = Σ base time + Σ tool penalty + Σ orientation penalty + Σ branch switch penalty
           + violations × violation_penalty          (disassembly + assembly)
```

- **Tool penalty:** the tool in hand changes (steps that need no tool, `yok`, keep the current one).
- **Orientation penalty:** the way the rifle is held (side / upside down / upright) differs from
  the previous step.
- **Branch penalty:** a branch part belongs to a different branch than the last one worked on
  (A lower receiver, B bolt group, C gas system). Shared parts (`sarjor`, `arka_pim`, `on_pim`)
  carry no penalty and do not change the branch, but they do not hide a switch either (A →
  `on_pim` → C is penalized). The penalty is 3 s: switching branches in the field is an error
  risk, but not large enough to dictate the order on its own.
- **Violation:** a step is taken before a part that must come out first (only possible in the
  unconstrained experiment mode).
- Disassembly and assembly start clean; there is no penalty between the phases.

The current model has **138,600** valid sequences; brute force tries all of them in a few
seconds. In unconstrained mode (13! ≈ 6.2 billion sequences), or when the count exceeds its
threshold, it refuses with a clear message.

## Algorithms

All of them implement the same interface and report, every iteration, the best sequence so far
(`best_cost`) and the best of that iteration (`current_cost`). Randomness comes only from a local
`numpy.random.Generator` derived from `seed`.

| Algorithm | Constrained mode | Unconstrained mode | Default parameters |
| --- | --- | --- | --- |
| `brute` | every topological order, exact optimum | refuses | `max_sequences` 1,000,000 |
| `greedy` | cheapest feasible step each time | every remaining part is a candidate | `start` = automatic |
| `ga` | PPX crossover + insert or block-move mutation within the precedence window | OX + swap/insert | population 60, generations 200, `elite_count` 3, crossover 0.9, mutation 0.2, tournament 3 |
| `aco` | candidates are feasible parts only | every remaining part is a candidate | ants 30, iterations 150, α 1, β 2, ρ 0.1 |

- **Elitist and non-elitist GA** are the same code; the only difference is `elite_count`
  (0 = non-elitist). With the same seed both start from the same initial population.
- In constrained mode GA and ACO **never generate** an invalid sequence; the tests check every
  sequence they evaluate.
- Greedy and ACO score a step with `evaluate(..., partial=True)` (a partial sequence); no
  algorithm writes its own cost calculation.

`compare` with seed 42 (constrained mode, disassembly + assembly). "Tried" is the number of
distinct complete sequences whose cost the algorithm computed:

| Algorithm | Presentation budget | Gap | Tried | Full budget | Gap | Tried |
| --- | --- | --- | --- | --- | --- | --- |
| brute | 153.0 s | 0.0% | 138,600 | 153.0 s | 0.0% | 138,600 |
| greedy | 159.0 s | 3.9% | 1 | 159.0 s | 3.9% | 1 |
| ga_elitizmsiz (non-elitist) | 159.0 s | 3.9% | 151 | 153.0 s | 0.0% | 678 |
| ga_elitizmli (elitist) | 159.0 s | 3.9% | 144 | 153.0 s | 0.0% | 542 |
| aco | 153.0 s | 0.0% | 31 | 153.0 s | 0.0% | 140 |

45 of the 138,600 valid sequences are optimal (153 s). Over 15 seeds (1–15):

- **Full budget:** both GAs and ACO find the optimum every time.
- **Presentation budget:** ACO finds it 13 times, the non-elitist GA 5 times, the elitist GA 3
  times; otherwise they stop at 159 or 165 s (3.9% or 7.8%).

In the unconstrained experiment (violation penalty 20 s, presentation budget, seed 42) the two
GAs stop at 195 and 207 s with 2 violations; ACO finds 153 s without violations.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Is the backend up |
| GET | `/model` | Parts (with English names), precedence edges, cost parameters, valid sequence count |
| GET | `/algorithms` | Algorithms and parameter schemas (default, min, max, Turkish and English labels) |
| POST | `/runs` | Starts one or more algorithms, returns `run_id` (202) |
| GET | `/runs/{run_id}` | Latest state; full result and convergence history for finished labels |
| DELETE | `/runs/{run_id}` | Stops a run |
| WS | `/runs/{run_id}/stream` | Live stream: `progress`, `done`, `error` |
| POST | `/evaluate` | Validity and cost breakdown of a given sequence |

- Invalid requests (unknown algorithm, parameter out of range, duplicate label, brute force in
  unconstrained mode…) are rejected with **422** and a `detail` message (in Turkish); at most 4
  runs can be active at once (**429**).
- The algorithms of one run advance in turns: they race in the interface, but each one's
  `elapsed_s` measures only its own computation.
- **Stream:** at most 20 messages per second per connection. Unsent progress of a label is
  coalesced (only the latest is sent). The algorithms finish in under a second, so the live curve
  is sparse; each label's `done` message carries the full convergence history (`history`).
  Cancellation is reported as an `error` message with `code: "cancelled"`. The connection closes
  once everything is sent; connecting to a finished run still delivers the `done` messages.

## 3D model

`frontend/public/models/hk417a1.glb` is **not in the repository**: it is derived from a purchased
model (CGTrader, HK417A1, royalty-free license) and is not redistributed. The file exists only on
the development machine and on the server where the app is deployed. Without it, the interface
shows the parts as placeholder boxes.

- One GLB, Draco-compressed (~1.5 MB), 1024 px textures.
- Meters, Y up, muzzle towards +X, right side of the rifle +Z; centered at the origin.
- One node per part in the YAML (13 parts + the fixed `govde`), named exactly as the YAML id, plus
  the `ust_govde` hinge node (upper receiver).
- Each part's pivot is at its own center. `kapak`, `kam_pimi`, `igne_pimi` and `igne` are children
  of `kapak_tasiyici`: they move with the carrier and their paths are relative to it.
- Internal parts missing from the source model (buffer, buffer spring, cam pin, firing pin,
  retaining pin and pin bodies) are added as simple low-poly shapes.
- Removal paths are in the YAML as sequences of linear moves (direction × distance). They follow
  the real motion (e.g. the handguard first slides forward along the barrel, then moves away) and
  were checked for collisions in Blender.
- The upper receiver opens 55° on the front pivot pin when the rear takedown pin comes out, and
  comes off entirely with the front pin. This is display only and does not affect order or cost.

## Interface

The 3D model in the middle, parameters on the left, live analysis on the right, timeline at the
bottom. The frontend computes no algorithm or cost; everything comes from the backend.

- **Algorithms:** a tile per run with its chart line, a one-line summary (e.g. "20 individuals ·
  30 generations · 3 elite") and an include switch. Tapping a tile expands it in place and shows
  that algorithm's parameters, with rarely used ones under "Advanced".
- **Constants:** scope (disassembly, assembly or both), precedence rules, compute budget
  (presentation or full) and seed, shared by all algorithms.
- **Live mode:** "Run" starts the selected algorithms; when they finish the best sequence is
  selected and played on the model. Selecting a row in the comparison table plays that sequence.
- **Replay mode:** when the backend is unreachable the app replays the results in
  `public/scenarios/` and says so in the header.
- **Unconstrained experiment:** rule-breaking steps are marked in red with a warning icon in the
  timeline, and the part passes as a translucent red "ghost" in 3D.
- **Keyboard:** space = play/pause, ←/→ = step, 1–4 = speed (0.5×–4×), P = presentation mode
  (header and side panels hidden, full screen, larger type, timeline moves to a vertical rail on
  the right), C = cinematic camera in presentation mode (the camera frames and follows the part
  being removed; shots are derived from the step order, no randomness).
- **Language:** TR/EN switch in the header; the first visit follows the browser language.
- **Narrow screens:** below 1024 px a notice suggests opening the app on a wider screen (with
  "Copy link" and "Open anyway").
- Runs offline: no CDN, remote fonts or remote models.
