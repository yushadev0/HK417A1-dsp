"""Optimizasyon algoritmaları. Hepsi `run(problem, params, seed) -> Iterator[Progress]`."""

from __future__ import annotations

from dsp.algorithms import aco, brute, ga, greedy
from dsp.algorithms.base import AlgorithmError, AlgorithmSpec, ParamSpec, Progress

ALGORITHMS: dict[str, AlgorithmSpec] = {
    spec.name: spec for spec in (brute.SPEC, greedy.SPEC, ga.SPEC, aco.SPEC)
}

__all__ = ["ALGORITHMS", "AlgorithmError", "AlgorithmSpec", "ParamSpec", "Progress"]
