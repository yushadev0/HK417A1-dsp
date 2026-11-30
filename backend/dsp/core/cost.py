"""Maliyet fonksiyonu. Tüm algoritmalar maliyeti YALNIZCA `evaluate` ile hesaplar.

Toplam süre = Σ temel süre + Σ alet cezası + Σ yön cezası + Σ dal geçiş cezası
             + ihlal sayısı × violation_penalty

Kurallar:
- Alet cezası: elde tutulan alet değişirse. `yok` aleti gerektirmeyen adımlar eldeki aleti
  değiştirmez ve ceza doğurmaz.
- Yön cezası: silahın tutuş yönü bir önceki adımdan farklıysa.
- Dal cezası: bir dal parçası (A/B/C), en son çalışılan daldan farklı bir daldaysa. Ortak
  parçalar (dalı olmayanlar) dalı değiştirmez ve cezasızdır; ama araya ortak parça girmesi
  dal değişimini gizlemez (A → ortak → C cezalıdır).
- İhlal: bir adım, öncelik grafında kendisinden önce gelmesi gereken parçalardan biri henüz
  sökülmemiş/takılmamışken yapılmışsa. Her faz kendi grafına göre sayılır.
- `disassembly+assembly` modunda takma sırası sökme sırasının tersidir. Her faz temiz başlar:
  fazlar arası geçişte ceza yoktur.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

from dsp.core.problem import Phase, Problem

NO_TOOL = "yok"


@dataclass(frozen=True, slots=True)
class StepCost:
    """Tek bir adımın maliyet dökümü."""

    phase: Phase
    part: str
    base_time: float
    tool_penalty: float
    orientation_penalty: float
    branch_penalty: float
    violation_penalty: float
    violated: bool

    @property
    def total(self) -> float:
        return (
            self.base_time
            + self.tool_penalty
            + self.orientation_penalty
            + self.branch_penalty
            + self.violation_penalty
        )


@dataclass(frozen=True, slots=True)
class CostResult:
    """Bir sıranın değerlendirme sonucu."""

    total: float
    violations: int
    steps: tuple[StepCost, ...]

    @property
    def valid(self) -> bool:
        return self.violations == 0


def evaluate(
    problem: Problem,
    sequence: Sequence[str],
    *,
    breakdown: bool = True,
    partial: bool = False,
) -> CostResult:
    """Bir sökme sırasının toplam maliyetini ve ihlal sayısını hesaplar.

    `sequence`, problemdeki tüm parçaların bir permütasyonu olmalıdır; değilse `ValueError`.
    `breakdown=False` ise adım dökümü üretilmez (yalnızca hız için; toplam aynıdır).

    `partial=True`: `sequence` yarım bir sökme sırası (önek) olabilir. Yalnızca sökme fazı,
    öneğin kendisi üzerinden değerlendirilir (takma fazı sıra tamamlanmadan bilinemez).
    Sırayı adım adım kuran algoritmalar (açgözlü, ACO) bir sonraki adımın maliyetini
    böyle ölçer; tam sıranın gerçek maliyeti her zaman `partial=False` ile alınır.
    """
    order = tuple(sequence)
    problem.graph.check_permutation(order, partial=partial)
    phases = ("disassembly",) if partial else problem.phases

    penalties = problem.model.penalties
    by_id = {p.id: p for p in problem.parts}
    steps: list[StepCost] = []
    total = 0.0
    violations = 0

    for phase in phases:
        if phase == "disassembly":
            phase_order = order
            flags = problem.graph.violated_steps(phase_order, partial=partial)
        else:
            phase_order = order[::-1]
            flags = problem.assembly_graph.violated_steps(phase_order)

        held_tool: str | None = None
        prev_orientation: str | None = None
        prev_branch: str | None = None
        for part_id, violated in zip(phase_order, flags, strict=True):
            part = by_id[part_id]
            base = part.disassembly_time if phase == "disassembly" else part.assembly_time

            tool_pen = 0.0
            if part.tool != NO_TOOL:
                if held_tool is not None and held_tool != part.tool:
                    tool_pen = penalties.tool_change
                held_tool = part.tool

            orient_pen = 0.0
            if prev_orientation is not None and prev_orientation != part.orientation:
                orient_pen = penalties.orientation_change
            prev_orientation = part.orientation

            branch_pen = 0.0
            if part.branch is not None:
                if prev_branch is not None and prev_branch != part.branch:
                    branch_pen = penalties.branch_switch
                prev_branch = part.branch  # son çalışılan dal; ortak parçalar değiştirmez

            viol_pen = problem.violation_penalty if violated else 0.0
            violations += violated
            step_total = base + tool_pen + orient_pen + branch_pen + viol_pen
            total += step_total
            if breakdown:
                steps.append(
                    StepCost(
                        phase=phase,
                        part=part_id,
                        base_time=base,
                        tool_penalty=tool_pen,
                        orientation_penalty=orient_pen,
                        branch_penalty=branch_pen,
                        violation_penalty=viol_pen,
                        violated=violated,
                    )
                )

    return CostResult(total=round(total, 9), violations=violations, steps=tuple(steps))
