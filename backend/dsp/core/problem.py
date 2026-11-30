"""Bir optimizasyon problemi: model + mod + kısıt ayarları, tek nesnede."""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any, Literal, get_args

from dsp.core.graph import PrecedenceGraph
from dsp.core.model import Model, Part, apply_overrides, load_model

Mode = Literal["disassembly", "assembly", "disassembly+assembly"]
Constraints = Literal["precedence", "none"]
Phase = Literal["disassembly", "assembly"]

MODES: tuple[str, ...] = get_args(Mode)
CONSTRAINTS: tuple[str, ...] = get_args(Constraints)

_PHASES: dict[str, tuple[Phase, ...]] = {
    "disassembly": ("disassembly",),
    "assembly": ("assembly",),
    "disassembly+assembly": ("disassembly", "assembly"),
}


@dataclass(frozen=True, eq=False, slots=True)
class Problem:
    """Algoritmaların çözdüğü problem.

    Karar değişkeni her zaman **sökme sırasıdır**. Takma sırası onun tersidir ve takma
    grafına (ters kenarlar) göre değerlendirilir.
    """

    model: Model
    parts: tuple[Part, ...]
    graph: PrecedenceGraph
    assembly_graph: PrecedenceGraph
    mode: Mode
    constraints: Constraints
    violation_penalty: float
    include_body: bool

    @classmethod
    def build(
        cls,
        model: Model | None = None,
        *,
        mode: Mode = "disassembly+assembly",
        constraints: Constraints = "precedence",
        violation_penalty: float = 0.0,
        include_body: bool = False,
        cost_overrides: Mapping[str, Any] | None = None,
    ) -> Problem:
        if mode not in MODES:
            raise ValueError(f"Bilinmeyen mod '{mode}'. Geçerli modlar: {', '.join(MODES)}")
        if constraints not in CONSTRAINTS:
            raise ValueError(
                f"Bilinmeyen kısıt ayarı '{constraints}'. Geçerli: {', '.join(CONSTRAINTS)}"
            )
        if (
            isinstance(violation_penalty, bool)
            or not math.isfinite(violation_penalty)
            or violation_penalty < 0
        ):
            raise ValueError("violation_penalty sonlu ve negatif olmayan bir sayı olmalı")
        if include_body and constraints != "none":
            raise ValueError(
                "include_body yalnızca kısıtsız deney modunda (constraints='none') kullanılabilir"
            )

        model = apply_overrides(model if model is not None else load_model(), cost_overrides)
        graph = PrecedenceGraph.from_model(model, include_body=include_body)
        parts = tuple(model.part(node) for node in graph.nodes)
        return cls(
            model=model,
            parts=parts,
            graph=graph,
            assembly_graph=graph.reversed(),
            mode=mode,
            constraints=constraints,
            violation_penalty=float(violation_penalty),
            include_body=include_body,
        )

    @property
    def part_ids(self) -> tuple[str, ...]:
        return self.graph.nodes

    @property
    def phases(self) -> tuple[Phase, ...]:
        return _PHASES[self.mode]
