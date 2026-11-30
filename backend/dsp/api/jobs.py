"""Çalışma (run) yönetimi: algoritmaları arka plan iş parçacığında koşturur.

- Her çalışmanın kendi iş parçacığı vardır. Bir çalışmadaki algoritmalar dönüşümlü ilerletilir
  (her biri sırayla bir iterasyon): arayüzde aynı anda yarışırlar, ama her birinin süresi
  yalnızca kendi `next()` çağrılarının toplamıdır.
- Parametre ve problem hataları çalışma başlamadan, `create` sırasında yakalanır.
- Durum, kilit altında tutulur; dışarıya yalnızca değiştirilemez anlık görüntüler verilir.
"""

from __future__ import annotations

import threading
import time
import uuid
from collections import OrderedDict
from collections.abc import Iterator
from dataclasses import dataclass, field
from typing import Literal

from dsp.algorithms import ALGORITHMS, AlgorithmError, Progress
from dsp.api.schemas import (
    AlgorithmResult,
    HistoryPoint,
    LabelState,
    ProblemSettings,
    RunRequest,
    RunState,
    StepCostOut,
)
from dsp.core.cost import CostResult, evaluate
from dsp.core.model import Model, ModelError
from dsp.core.problem import Problem

MAX_ACTIVE_RUNS = 4
MAX_KEPT_RUNS = 50

LabelStatus = Literal["pending", "running", "done", "cancelled", "error"]
RunStatus = Literal["running", "done", "cancelled", "error"]


class RunRequestError(ValueError):
    """İstek geçersiz; mesaj kullanıcıya olduğu gibi gösterilir (HTTP 422)."""


class TooManyRunsError(RuntimeError):
    """Aynı anda çalışan iş sayısı sınırı aşıldı (HTTP 429)."""


def build_problem(model: Model, settings: ProblemSettings) -> Problem:
    try:
        return Problem.build(
            model,
            mode=settings.mode,
            constraints=settings.constraints,
            violation_penalty=settings.violation_penalty,
            include_body=settings.include_body,
            cost_overrides=settings.cost_overrides.model_dump(),
        )
    except (ModelError, ValueError) as exc:
        raise RunRequestError(str(exc)) from exc


def step_costs(result: CostResult) -> list[StepCostOut]:
    return [
        StepCostOut(
            phase=s.phase,
            part=s.part,
            base_time=s.base_time,
            tool_penalty=s.tool_penalty,
            orientation_penalty=s.orientation_penalty,
            branch_penalty=s.branch_penalty,
            violation_penalty=s.violation_penalty,
            violated=s.violated,
            total=s.total,
        )
        for s in result.steps
    ]


@dataclass(frozen=True, slots=True)
class LabelView:
    """Akış için bir etiketin anlık görüntüsü. `seq`: kaç ilerleme alındığı."""

    label: str
    algorithm: str
    status: LabelStatus
    seq: int
    progress: Progress | None
    elapsed_s: float
    result: AlgorithmResult | None
    error: str | None


@dataclass(frozen=True, slots=True)
class RunView:
    status: RunStatus
    labels: tuple[LabelView, ...]


@dataclass(slots=True)
class _LabelRun:
    label: str
    algorithm: str
    params: dict[str, int | float | str]
    iterator: Iterator[Progress]
    status: LabelStatus = "pending"
    seq: int = 0
    last: Progress | None = None
    history: list[Progress] = field(default_factory=list)
    elapsed_s: float = 0.0
    result: AlgorithmResult | None = None
    error: str | None = None


class _Cancelled(Exception):
    pass


class Run:
    def __init__(self, run_id: str, request: RunRequest, problem: Problem) -> None:
        self.id = run_id
        self.seed = request.seed
        self.settings = ProblemSettings.model_validate(
            request.model_dump(exclude={"algorithms", "seed"})
        )
        self._problem = problem
        self._lock = threading.Lock()
        self._cancel = threading.Event()
        self._status: RunStatus = "running"
        self._error: str | None = None
        self._labels = self._prepare(request, problem)
        self._thread = threading.Thread(target=self._work, name=f"run-{run_id[:8]}", daemon=True)

    # --- kurulum --------------------------------------------------------------------------

    def _prepare(self, request: RunRequest, problem: Problem) -> list[_LabelRun]:
        labels: list[_LabelRun] = []
        seen: set[str] = set()
        for item in request.algorithms:
            spec = ALGORITHMS.get(item.name)
            if spec is None:
                known = ", ".join(sorted(ALGORITHMS))
                raise RunRequestError(f"Bilinmeyen algoritma '{item.name}'. Geçerli: {known}")
            label = item.label or item.name
            if label in seen:
                raise RunRequestError(
                    f"Etiketler benzersiz olmalı: '{label}' birden fazla kez kullanılmış"
                )
            seen.add(label)
            try:
                iterator = spec.run(problem, item.params, request.seed)
            except AlgorithmError as exc:
                raise RunRequestError(f"{label}: {exc}") from exc
            labels.append(_LabelRun(label, item.name, dict(item.params), iterator))
        return labels

    # --- yaşam döngüsü ----------------------------------------------------------------------

    def start(self) -> None:
        self._thread.start()

    def cancel(self) -> None:
        self._cancel.set()

    def join(self, timeout: float | None = None) -> None:
        if self._thread.is_alive():
            self._thread.join(timeout)

    @property
    def active(self) -> bool:
        with self._lock:
            return self._status == "running"

    def _work(self) -> None:
        with self._lock:
            for lr in self._labels:
                lr.status = "running"
        active = list(self._labels)
        try:
            while active:
                for lr in list(active):
                    if self._cancel.is_set():
                        raise _Cancelled
                    if not self._step(lr):
                        active.remove(lr)
        except _Cancelled:
            with self._lock:
                for lr in self._labels:
                    if lr.status == "running":
                        lr.status = "cancelled"
                self._status = "cancelled"
            return

        with self._lock:
            failed = [lr.label for lr in self._labels if lr.status == "error"]
            self._status = "error" if failed else "done"
            if failed:
                self._error = f"Hata veren algoritmalar: {', '.join(failed)}"

    def _step(self, lr: _LabelRun) -> bool:
        """Bir iterasyon ilerletir. Etiket bittiyse veya hata verdiyse False döner."""
        started = time.perf_counter()
        try:
            progress = next(lr.iterator)
        except StopIteration:
            elapsed = time.perf_counter() - started
            self._finish(lr, elapsed)
            return False
        except Exception as exc:  # algoritma hatası çalışmayı düşürmemeli
            with self._lock:
                lr.status = "error"
                lr.error = f"Beklenmeyen hata: {exc}"
            return False
        elapsed = time.perf_counter() - started
        with self._lock:
            lr.elapsed_s += elapsed
            lr.last = progress
            lr.history.append(progress)
            lr.seq += 1
        return True

    def _finish(self, lr: _LabelRun, elapsed: float) -> None:
        with self._lock:
            lr.elapsed_s += elapsed
            last, history, total_elapsed = lr.last, list(lr.history), lr.elapsed_s
        if last is None:
            with self._lock:
                lr.status = "error"
                lr.error = "Algoritma hiç sonuç üretmedi"
            return
        cost = evaluate(self._problem, last.best_sequence)
        result = AlgorithmResult(
            best_sequence=list(last.best_sequence),
            best_cost=cost.total,
            violations=cost.violations,
            iterations=last.iteration,
            evaluations=last.evaluations,
            elapsed_s=round(total_elapsed, 6),
            breakdown=step_costs(cost),
            history=[
                HistoryPoint(
                    iteration=p.iteration,
                    best_cost=p.best_cost,
                    current_cost=p.current_cost,
                    violations=p.violations,
                    evaluations=p.evaluations,
                )
                for p in history
            ],
        )
        with self._lock:
            lr.result = result
            lr.status = "done"

    # --- görünümler -------------------------------------------------------------------------

    def view(self) -> RunView:
        with self._lock:
            return RunView(
                status=self._status,
                labels=tuple(
                    LabelView(
                        label=lr.label,
                        algorithm=lr.algorithm,
                        status=lr.status,
                        seq=lr.seq,
                        progress=lr.last,
                        elapsed_s=lr.elapsed_s,
                        result=lr.result,
                        error=lr.error,
                    )
                    for lr in self._labels
                ),
            )

    def state(self) -> RunState:
        with self._lock:
            labels = [
                LabelState(
                    label=lr.label,
                    algorithm=lr.algorithm,
                    params=lr.params,
                    status=lr.status,
                    iteration=lr.last.iteration if lr.last else None,
                    best_cost=lr.last.best_cost if lr.last else None,
                    current_cost=lr.last.current_cost if lr.last else None,
                    violations=lr.last.violations if lr.last else None,
                    best_sequence=list(lr.last.best_sequence) if lr.last else None,
                    evaluations=lr.last.evaluations if lr.last else 0,
                    elapsed_s=round(lr.elapsed_s, 6),
                    result=lr.result,
                    error=lr.error,
                )
                for lr in self._labels
            ]
            return RunState(
                run_id=self.id,
                status=self._status,
                seed=self.seed,
                settings=self.settings,
                labels=labels,
                error=self._error,
            )


class JobManager:
    """Çalışmaların kaydı. Uygulama başına bir tane (`app.state.jobs`); global durum yok."""

    def __init__(self, model: Model) -> None:
        self.model = model
        self._runs: OrderedDict[str, Run] = OrderedDict()
        self._lock = threading.Lock()

    def create(self, request: RunRequest) -> Run:
        problem = build_problem(self.model, request)
        run = Run(uuid.uuid4().hex, request, problem)
        with self._lock:
            active = sum(1 for r in self._runs.values() if r.active)
            if active >= MAX_ACTIVE_RUNS:
                raise TooManyRunsError(
                    f"Aynı anda en fazla {MAX_ACTIVE_RUNS} çalışma olabilir; birinin bitmesini "
                    "bekleyin veya durdurun."
                )
            self._runs[run.id] = run
            self._evict()
        run.start()
        return run

    def get(self, run_id: str) -> Run | None:
        with self._lock:
            return self._runs.get(run_id)

    def shutdown(self, timeout: float = 2.0) -> None:
        with self._lock:
            runs = list(self._runs.values())
        for run in runs:
            run.cancel()
        for run in runs:
            run.join(timeout)

    def _evict(self) -> None:
        """En eski bitmiş çalışmaları siler (kilit altında çağrılır)."""
        while len(self._runs) > MAX_KEPT_RUNS:
            for run_id, run in self._runs.items():
                if not run.active:
                    del self._runs[run_id]
                    break
            else:
                return
