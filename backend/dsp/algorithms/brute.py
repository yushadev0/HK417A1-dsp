"""Brute-force: tüm geçerli (topolojik) sıraları dener; kesin optimumu verir.

Diğer algoritmalar bu optimuma göre ölçülür. Geçerli sıra sayısı eşiği aşarsa veya mod
kısıtsızsa çalışmayı açık bir mesajla reddeder; sessizce uzun süre çalışmaz.
"""

from __future__ import annotations

import math
from collections.abc import Iterator

from dsp.algorithms.base import (
    AlgorithmError,
    Params,
    Progress,
    check_known_params,
    int_param,
)
from dsp.core.cost import evaluate
from dsp.core.problem import Problem

NAME = "brute"
DEFAULT_MAX_SEQUENCES = 1_000_000
DEFAULT_REPORT_EVERY = 5_000


def run(problem: Problem, params: Params, seed: int) -> Iterator[Progress]:
    """Kesin optimumu arar. `seed` kullanılmaz (deterministik), arayüz için alınır."""
    del seed
    check_known_params(params, {"max_sequences", "report_every"}, NAME)
    max_sequences = int_param(params, "max_sequences", DEFAULT_MAX_SEQUENCES, minimum=1)
    report_every = int_param(params, "report_every", DEFAULT_REPORT_EVERY, minimum=1)

    if problem.constraints == "none":
        n = len(problem.part_ids)
        raise AlgorithmError(
            f"Brute-force kısıtsız modda çalışmaz: {n} parça için {n}! ≈ "
            f"{_human(math.factorial(n))} sıra var. Kısıtlı modu kullanın."
        )

    total = problem.graph.count_topological_orders()
    if total > max_sequences:
        raise AlgorithmError(
            f"Brute-force reddedildi: {_thousands(total)} geçerli sıra var, eşik "
            f"{_thousands(max_sequences)}. GA veya ACO kullanın."
        )
    return _search(problem, report_every)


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
            yield Progress(iteration, best_order, best_cost, best_violations)

    if last_reported != iteration:
        yield Progress(iteration, best_order, best_cost, best_violations)


def _thousands(n: int) -> str:
    return f"{n:,}".replace(",", ".")


def _human(n: int) -> str:
    for size, word in ((10**12, "trilyon"), (10**9, "milyar"), (10**6, "milyon")):
        if n >= size:
            return f"{n / size:.1f}".replace(".", ",") + f" {word}"
    return _thousands(n)
