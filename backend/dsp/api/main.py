"""FastAPI uygulaması.

Çalıştırma: `uv run uvicorn dsp.api.main:app --reload --port 8000`
Swagger: http://localhost:8000/docs
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.openapi.utils import get_openapi
from pydantic import TypeAdapter

from dsp import __version__
from dsp.algorithms import ALGORITHMS
from dsp.api.jobs import JobManager, RunRequestError, TooManyRunsError, build_problem, step_costs
from dsp.api.schemas import (
    AlgorithmInfo,
    ErrorDetail,
    ErrorMessage,
    EvaluateRequest,
    EvaluateResponse,
    Health,
    ModelOut,
    ParamSchema,
    PartOut,
    Penalties,
    RunCreated,
    RunRequest,
    RunState,
    StreamMessage,
    dump,
)
from dsp.api.stream import MAX_MESSAGES_PER_SECOND, pump
from dsp.core.cost import evaluate
from dsp.core.graph import PrecedenceGraph
from dsp.core.model import DEFAULT_MODEL_PATH, load_model

# Vite geliştirme ve önizleme sunucuları (yalnızca yerel).
DEV_ORIGINS = [
    f"http://{host}:{port}" for host in ("localhost", "127.0.0.1") for port in (5173, 4173)
]

DESCRIPTION = f"""
MPT-76 sökme/takma sırası optimizasyonu.

**Varsayım:** MPT-76'nın resmi sökme sırası açık kaynakta yok; model AR tipi gövde ve kısa
stroklu piston mimarisinden türetilmiştir.

### Canlı akış (WebSocket)

`POST /runs` ile başlatılan çalışma `ws://<sunucu>/runs/{{run_id}}/stream` üzerinden izlenir.
Mesajlar `StreamMessage` şemasındadır (`progress`, `done`, `error`); bağlantı başına saniyede
en fazla {MAX_MESSAGES_PER_SECOND} mesaj gelir. Her etiket için son mesaj `done` (tam sonuç ve
yakınsama geçmişi) veya `error`'dur; hepsi gönderilince bağlantı kapanır.

Terminalden izlemek için: `uv run python -m dsp.cli watch <run_id>`
"""

NOT_FOUND = {404: {"model": ErrorDetail, "description": "Çalışma bulunamadı"}}
INVALID = {422: {"model": ErrorDetail, "description": "Geçersiz istek"}}


def create_app(model_path: Path | str = DEFAULT_MODEL_PATH) -> FastAPI:
    model = load_model(model_path)
    jobs = JobManager(model)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        yield
        jobs.shutdown()

    app = FastAPI(
        title="MPT-76 DSP",
        version=__version__,
        description=DESCRIPTION,
        lifespan=lifespan,
    )
    app.state.jobs = jobs
    app.add_middleware(
        CORSMiddleware,
        allow_origins=DEV_ORIGINS,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # --- uç noktalar --------------------------------------------------------------------

    @app.get("/health", response_model=Health, tags=["genel"])
    def health() -> Health:
        return Health(version=__version__)

    @app.get("/model", response_model=ModelOut, tags=["model"])
    def get_model() -> ModelOut:
        graph = PrecedenceGraph.from_model(model)
        return ModelOut(
            name=model.name,
            assumption=model.assumption,
            branches=dict(model.branches),
            tools=list(model.tools),
            orientations=list(model.orientations),
            penalties=Penalties(
                tool_change=model.penalties.tool_change,
                orientation_change=model.penalties.orientation_change,
                branch_switch=model.penalties.branch_switch,
            ),
            parts=[
                PartOut(
                    id=p.id,
                    name=p.name,
                    branch=p.branch,
                    after=list(p.after),
                    disassembly_time=p.disassembly_time,
                    assembly_time=p.assembly_time,
                    tool=p.tool,
                    orientation=p.orientation,
                    direction=p.direction,
                    distance=p.distance,
                    body=p.body,
                )
                for p in model.parts
            ],
            edges=[(before, p.id) for p in model.parts for before in p.after],
            valid_sequence_count=graph.count_topological_orders(),
        )

    @app.get("/algorithms", response_model=list[AlgorithmInfo], tags=["algoritmalar"])
    def get_algorithms() -> list[AlgorithmInfo]:
        return [
            AlgorithmInfo(
                name=spec.name,
                label=spec.label,
                description=spec.description,
                params=[
                    ParamSchema(
                        name=p.name,
                        label=p.label,
                        kind=p.kind,
                        default=p.default,
                        minimum=p.minimum,
                        maximum=p.maximum,
                        choices=list(p.choices) if p.choices is not None else None,
                        advanced=p.advanced,
                        description=p.description,
                    )
                    for p in spec.params
                ],
            )
            for spec in ALGORITHMS.values()
        ]

    @app.post(
        "/runs",
        response_model=RunCreated,
        status_code=status.HTTP_202_ACCEPTED,
        responses={**INVALID, 429: {"model": ErrorDetail, "description": "Çok fazla çalışma"}},
        tags=["çalışmalar"],
    )
    def create_run(body: RunRequest, request: Request) -> RunCreated:
        try:
            run = _jobs(request).create(body)
        except RunRequestError as exc:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc
        except TooManyRunsError as exc:
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, str(exc)) from exc
        return RunCreated(
            run_id=run.id,
            labels=[lv.label for lv in run.view().labels],
            stream_url=f"/runs/{run.id}/stream",
        )

    @app.get("/runs/{run_id}", response_model=RunState, responses=NOT_FOUND, tags=["çalışmalar"])
    def get_run(run_id: str, request: Request) -> RunState:
        return _get_run(request, run_id).state()

    @app.delete("/runs/{run_id}", response_model=RunState, responses=NOT_FOUND, tags=["çalışmalar"])
    def cancel_run(run_id: str, request: Request) -> RunState:
        run = _get_run(request, run_id)
        run.cancel()
        run.join(timeout=2.0)
        return run.state()

    @app.websocket("/runs/{run_id}/stream")
    async def stream_run(websocket: WebSocket, run_id: str) -> None:
        await websocket.accept()
        run = websocket.app.state.jobs.get(run_id)
        if run is None:
            await websocket.send_json(
                dump(ErrorMessage(code="not_found", message=f"Çalışma bulunamadı: {run_id}"))
            )
            await websocket.close(code=4404)
            return
        try:
            await pump(run, websocket.send_json)
        except WebSocketDisconnect:
            return
        await websocket.close()

    @app.post(
        "/evaluate", response_model=EvaluateResponse, responses=INVALID, tags=["değerlendirme"]
    )
    def evaluate_sequence(body: EvaluateRequest) -> EvaluateResponse:
        try:
            problem = build_problem(model, body)
            result = evaluate(problem, body.sequence)
        except (RunRequestError, ValueError) as exc:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc
        return EvaluateResponse(
            total=result.total,
            violations=result.violations,
            valid=result.valid,
            steps=step_costs(result),
        )

    app.openapi = lambda: _openapi(app)  # type: ignore[method-assign]
    return app


def _jobs(request: Request) -> JobManager:
    jobs: JobManager = request.app.state.jobs
    return jobs


def _get_run(request: Request, run_id: str) -> Any:  # noqa: ANN401
    run = _jobs(request).get(run_id)
    if run is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Çalışma bulunamadı: {run_id}")
    return run


def _openapi(app: FastAPI) -> dict[str, Any]:
    """OpenAPI şemasına WebSocket mesajlarını da ekler; TS tipleri onlar için de üretilsin."""
    if app.openapi_schema:
        return app.openapi_schema
    schema = get_openapi(
        title=app.title, version=app.version, description=app.description, routes=app.routes
    )
    components = schema.setdefault("components", {}).setdefault("schemas", {})
    stream_schema = TypeAdapter(StreamMessage).json_schema(
        mode="serialization", ref_template="#/components/schemas/{model}"
    )
    for name, definition in stream_schema.pop("$defs", {}).items():
        components.setdefault(name, definition)
    components["StreamMessage"] = stream_schema
    app.openapi_schema = schema
    return schema


app = create_app()
