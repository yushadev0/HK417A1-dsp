"""Optimizasyon algoritmaları. Hepsi `run(problem, params, seed) -> Iterator[Progress]`."""

from __future__ import annotations

from dsp.algorithms import brute
from dsp.algorithms.base import Algorithm, AlgorithmError, Progress

ALGORITHMS: dict[str, Algorithm] = {
    brute.NAME: brute.run,
}

__all__ = ["ALGORITHMS", "Algorithm", "AlgorithmError", "Progress"]
