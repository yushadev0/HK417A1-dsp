"""Karınca kolonisi optimizasyonu (ACO): feromon tabanlı yapıcı arama.

Her karınca sırayı baştan kurar: bir sonraki parça, (önceki → aday) geçişindeki feromon
(τ^α) ve sezgisel değerin (η^β) çarpımıyla orantılı olasılıkla seçilir.

- Sezgisel değer η = 1 / adım maliyeti. Adım maliyeti `evaluate(..., partial=True)` ile iki
  parçalık önekten okunur (ihlal cezası hariç); algoritma kendi maliyet hesabını yazmaz.
- Kısıtlı modda adaylar yalnızca o an yapılabilir parçalardır (her zaman geçerli sıra);
  kısıtsız modda kalan tüm parçalar adaydır.
- Güncelleme: buharlaşma, ardından her karınca maliyetiyle ters orantılı feromon bırakır;
  o ana kadarki en iyi sıra ek olarak bir kez daha bırakır. Feromon alt sınırla kırpılır
  (aramanın tamamen tıkanmaması için).
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import numpy as np

from dsp.algorithms.base import (
    AlgorithmSpec,
    Params,
    ParamSpec,
    Progress,
    make_rng,
    resolve_params,
)
from dsp.core.cost import CostResult, evaluate
from dsp.core.problem import Problem

NAME = "aco"

PARAMS = (
    ParamSpec(
        "ants",
        "Karınca sayısı",
        "int",
        30,
        minimum=1,
        maximum=500,
        presentation=5,
        label_en="Ants",
    ),
    ParamSpec(
        "iterations",
        "İterasyon sayısı",
        "int",
        150,
        minimum=1,
        maximum=10_000,
        presentation=10,
        label_en="Iterations",
    ),
    ParamSpec(
        "alpha",
        "Feromon ağırlığı (α)",
        "float",
        1.0,
        minimum=0.0,
        maximum=5.0,
        description="Seçimde feromonun etkisi.",
        label_en="Pheromone weight (α)",
        description_en="Influence of pheromone on the choice.",
    ),
    ParamSpec(
        "beta",
        "Sezgisel ağırlık (β)",
        "float",
        2.0,
        minimum=0.0,
        maximum=10.0,
        description="Seçimde adım maliyetinin (ucuz adımı tercih) etkisi.",
        label_en="Heuristic weight (β)",
        description_en="Influence of step cost on the choice (preferring cheap steps).",
    ),
    ParamSpec(
        "evaporation",
        "Buharlaşma oranı (ρ)",
        "float",
        0.1,
        minimum=0.01,
        maximum=1.0,
        description="Her iterasyonda feromonun buharlaşan oranı.",
        label_en="Evaporation rate (ρ)",
        description_en="Share of pheromone that evaporates each iteration.",
    ),
)

TAU_INITIAL = 1.0
TAU_MIN = 1e-3
_MIN_STEP_COST = 1e-3
_MIN_TOTAL_COST = 1e-9


def run(problem: Problem, params: Params, seed: int) -> Iterator[Progress]:
    rng = make_rng(seed)
    p = resolve_params(params, PARAMS, NAME)
    return _colony(problem, p, rng)


def _colony(problem: Problem, p: dict[str, Any], rng: np.random.Generator) -> Iterator[Progress]:
    nodes = problem.part_ids
    n = len(nodes)
    start = n  # feromon/sezgisel matrislerinde "henüz hiçbir şey sökülmedi" satırı
    index = {node: i for i, node in enumerate(nodes)}
    constrained = problem.constraints == "precedence"

    eta = _heuristic(problem)
    step_cache: dict[tuple[int, int, bool], float] = {}
    tau = np.full((n + 1, n), TAU_INITIAL)
    alpha, beta, rho = p["alpha"], p["beta"], p["evaporation"]

    best: tuple[str, ...] = ()
    best_result: CostResult | None = None
    reference: float | None = None  # bırakılan feromonu ölçeklemek için ilk iterasyonun en iyisi
    seen: set[tuple[str, ...]] = set()  # denenen farklı sıralar (GA ile aynı tanım)

    for iteration in range(1, p["iterations"] + 1):
        tau_alpha = tau**alpha
        weights = tau_alpha * eta**beta
        tours: list[tuple[tuple[str, ...], CostResult]] = []
        for _ in range(p["ants"]):
            order = _construct(
                problem, weights, tau_alpha, beta, index, start, constrained, step_cache, rng
            )
            tours.append((order, evaluate(problem, order, breakdown=False)))
            seen.add(order)

        leader, leader_result = min(tours, key=lambda t: t[1].total)
        if best_result is None or leader_result.total < best_result.total:
            best, best_result = leader, leader_result
        if reference is None:
            reference = max(leader_result.total, _MIN_TOTAL_COST)

        tau *= 1.0 - rho
        for order, result in tours:
            _deposit(
                tau,
                order,
                index,
                start,
                reference / max(result.total, _MIN_TOTAL_COST) / len(tours),
            )
        _deposit(tau, best, index, start, reference / max(best_result.total, _MIN_TOTAL_COST))
        np.maximum(tau, TAU_MIN, out=tau)

        yield Progress(
            iteration=iteration,
            best_sequence=best,
            best_cost=best_result.total,
            violations=best_result.violations,
            current_cost=leader_result.total,
            evaluations=len(seen),
        )


def _heuristic(problem: Problem) -> np.ndarray:
    """η[i, j] = 1 / (i'den sonra j'yi sökmenin maliyeti); son satır başlangıç adımıdır."""
    nodes = problem.part_ids
    n = len(nodes)
    eta = np.zeros((n + 1, n))
    for j, node in enumerate(nodes):
        eta[n, j] = 1.0 / _step_cost(problem, [node])
        for i, prev in enumerate(nodes):
            if i != j:
                eta[i, j] = 1.0 / _step_cost(problem, [prev, node])
    return eta


def _step_cost(problem: Problem, prefix: list[str], *, with_violation: bool = False) -> float:
    """Öneğin son adımının maliyeti (`evaluate` dökümünden)."""
    last = evaluate(problem, prefix, partial=True).steps[-1]
    cost = last.total if with_violation else last.total - last.violation_penalty
    return max(cost, _MIN_STEP_COST)


def _construct(
    problem: Problem,
    weights: np.ndarray,
    tau_alpha: np.ndarray,
    beta: float,
    index: dict[str, int],
    start: int,
    constrained: bool,
    step_cache: dict[tuple[int, int, bool], float],
    rng: np.random.Generator,
) -> tuple[str, ...]:
    nodes = problem.part_ids
    order: list[str] = []
    remaining = list(nodes)
    prev = start
    penalized = not constrained and problem.violation_penalty > 0
    while remaining:
        candidates = problem.graph.available(order) if constrained else tuple(remaining)
        cols = np.fromiter((index[c] for c in candidates), dtype=np.intp, count=len(candidates))
        if penalized:
            # İhlal cezası öneğe bağlıdır: adayın maliyeti gerçek önekle `evaluate`'ten okunur.
            # Adım maliyeti (önceki parça, aday, ihlal var mı) üçlüsüyle belirlendiği için
            # her üçlü bir kez ölçülür ve önbelleğe alınır.
            allowed = set(problem.graph.available(order))
            step = np.empty(len(candidates))
            for k, c in enumerate(candidates):
                key = (prev, index[c], c not in allowed)
                if key not in step_cache:
                    step_cache[key] = _step_cost(problem, [*order, c], with_violation=True)
                step[k] = step_cache[key]
            cumulative = np.cumsum(tau_alpha[prev, cols] * (1.0 / step) ** beta)
        else:
            cumulative = np.cumsum(weights[prev, cols])
        total = cumulative[-1]
        if total > 0 and np.isfinite(total):
            pick = int(np.searchsorted(cumulative, rng.random() * total, side="right"))
            pick = min(pick, len(candidates) - 1)
        else:
            pick = int(rng.integers(len(candidates)))
        chosen = candidates[pick]
        order.append(chosen)
        remaining.remove(chosen)
        prev = index[chosen]
    return tuple(order)


def _deposit(
    tau: np.ndarray, order: tuple[str, ...], index: dict[str, int], start: int, amount: float
) -> None:
    prev = start
    for node in order:
        j = index[node]
        tau[prev, j] += amount
        prev = j


SPEC = AlgorithmSpec(
    name=NAME,
    label="Karınca kolonisi",
    description="Feromon tabanlı yapıcı arama; karıncalar sırayı adım adım kurar.",
    label_en="Ant colony",
    description_en="Pheromone-based constructive search; ants build the sequence step by step.",
    params=PARAMS,
    run=run,
)
