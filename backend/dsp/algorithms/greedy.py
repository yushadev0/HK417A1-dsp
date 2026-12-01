"""Açgözlü (greedy): her adımda en ucuz yapılabilir işlemi seçer. Taban çizgi.

Kısıtlı modda yalnızca öncülleri sökülmüş parçalar arasından, kısıtsız modda kalan tüm
parçalar arasından seçer. Bir adımın maliyeti, öneğe eklendiğinde sökme fazına kattığı
süredir (`evaluate(..., partial=True)`); eşitlikte YAML sırası önce gelir. Deterministiktir.
"""

from __future__ import annotations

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

NAME = "greedy"
AUTO_START = "otomatik"

PARAMS = (
    ParamSpec(
        "start",
        "Başlangıç kuralı",
        "str",
        AUTO_START,
        description=(
            "'otomatik': ilk adım da en ucuz işlemdir. Bir parça kimliği verilirse sıra o "
            "parçayla başlar (kısıtlı modda yalnızca başta yapılabilecek bir parça olabilir)."
        ),
        label_en="Start rule",
        description_en=(
            "'otomatik' (automatic): the first step is the cheapest one too. With a part id the "
            "sequence starts with that part (in constrained mode it must be removable first)."
        ),
    ),
)


def run(problem: Problem, params: Params, seed: int) -> Iterator[Progress]:
    make_rng(seed)
    start = resolve_params(params, PARAMS, NAME)["start"]
    if start != AUTO_START:
        if start not in problem.part_ids:
            raise AlgorithmError(f"greedy.start: bilinmeyen parça '{start}'")
        if problem.constraints == "precedence" and start not in problem.graph.available(()):
            first = ", ".join(problem.graph.available(()))
            raise AlgorithmError(
                f"greedy.start: '{start}' ilk adım olamaz; kısıtlı modda başta yalnızca "
                f"şunlar yapılabilir: {first}"
            )
    return _construct(problem, start)


def _construct(problem: Problem, start: str) -> Iterator[Progress]:
    order: list[str] = [] if start == AUTO_START else [start]
    while len(order) < len(problem.part_ids):
        candidates = (
            problem.graph.available(order)
            if problem.constraints == "precedence"
            else tuple(p for p in problem.part_ids if p not in order)
        )
        best = min(
            candidates,
            key=lambda c: evaluate(problem, [*order, c], breakdown=False, partial=True).total,
        )
        order.append(best)

    result = evaluate(problem, order, breakdown=False)
    yield Progress(1, tuple(order), result.total, result.violations, result.total, evaluations=1)


SPEC = AlgorithmSpec(
    name=NAME,
    label="Açgözlü",
    description="Her adımda en ucuz yapılabilir işlemi seçer; taban çizgi.",
    label_en="Greedy",
    description_en="Picks the cheapest feasible step every time; the baseline.",
    params=PARAMS,
    run=run,
)
