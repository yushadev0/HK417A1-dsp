"""Brute-force: tüm geçerli (topolojik) sıraları dener; kesin optimumu verir.

Diğer algoritmalar bu optimuma göre ölçülür. Geçerli sıra sayısı eşiği aşarsa veya mod
kısıtsızsa çalışmayı açık bir mesajla reddeder; sessizce uzun süre çalışmaz.
"""

from __future__ import annotations

import math
from collections.abc import Iterator

from dsp.algorithms.base import (
    AlgorithmError,
    AlgorithmSpec,
    Params,
    ParamSpec,
    Progress,
    make_rng,
    resolve_params,
)
from dsp.core.cost import evaluate
from dsp.core.problem import Problem

NAME = "brute"

PARAMS = (
    ParamSpec(
        "max_sequences",
        "En fazla sıra",
        "int",
        1_000_000,
        minimum=1,
        maximum=50_000_000,
        advanced=True,
        description="Geçerli sıra sayısı bunu aşarsa çalışma reddedilir.",
        label_en="Maximum sequences",
        description_en="The run is rejected if the number of valid sequences exceeds this.",
    ),
    ParamSpec(
        "report_every",
        "Raporlama aralığı",
        "int",
        5_000,
        minimum=1,
        advanced=True,
        description="Kaç sırada bir ilerleme bildirilir (iyileşmeler her zaman bildirilir).",
        label_en="Report interval",
        description_en="Progress is reported every this many sequences (improvements always are).",
    ),
)


def run(problem: Problem, params: Params, seed: int) -> Iterator[Progress]:
    """Kesin optimumu arar. Deterministiktir; `seed` yalnızca doğrulanır."""
    make_rng(seed)
    p = resolve_params(params, PARAMS, NAME)

    if problem.constraints == "none":
        n = len(problem.part_ids)
        raise AlgorithmError(
            f"Brute-force kısıtsız modda çalışmaz: {n} parça için {n}! ≈ "
            f"{_human(math.factorial(n))} sıra var. Kısıtlı modu kullanın."
        )

    total = problem.graph.count_topological_orders()
    if total > p["max_sequences"]:
        raise AlgorithmError(
            f"Brute-force reddedildi: {_thousands(total)} geçerli sıra var, eşik "
            f"{_thousands(p['max_sequences'])}. GA veya ACO kullanın."
        )
    return _search(problem, p["report_every"])


def _search(problem: Problem, report_every: int) -> Iterator[Progress]:
    best_cost = math.inf
    best_order: tuple[str, ...] = ()
    best_violations = 0
    iteration = 0
    last_reported = 0

    for order in problem.graph.iter_topological_orders():
        iteration += 1
        result = evaluate(problem, order, breakdown=False)
        # Eşit maliyette ilk bulunan tutulur: sonuç deterministik.
        improved = result.total < best_cost
        if improved:
            best_cost, best_order, best_violations = result.total, order, result.violations
        if improved or iteration % report_every == 0:
            last_reported = iteration
            yield Progress(iteration, best_order, best_cost, best_violations, best_cost, iteration)

    if last_reported != iteration:
        yield Progress(iteration, best_order, best_cost, best_violations, best_cost, iteration)


def _thousands(n: int) -> str:
    return f"{n:,}".replace(",", ".")


def _human(n: int) -> str:
    for size, word in ((10**12, "trilyon"), (10**9, "milyar"), (10**6, "milyon")):
        if n >= size:
            return f"{n / size:.1f}".replace(".", ",") + f" {word}"
    return _thousands(n)


SPEC = AlgorithmSpec(
    name=NAME,
    label="Brute-force",
    description="Tüm geçerli sıraları dener; kesin optimum. Diğerleri buna göre ölçülür.",
    label_en="Brute force",
    description_en="Tries every valid sequence; the exact optimum. Others are measured against it.",
    params=PARAMS,
    run=run,
)
