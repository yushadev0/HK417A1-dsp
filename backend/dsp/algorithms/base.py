"""Tüm algoritmaların uyduğu ortak arayüz.

Her algoritma `run(problem, params, seed) -> Iterator[Progress]` biçimindedir. Parametreler
`run` çağrısında hemen doğrulanır (hatalı istek, ilk `next()`'e kadar beklemez); ardından
dönen yineleyici her iterasyonda o ana kadarki en iyi sırayı verir.
"""

from __future__ import annotations

from collections.abc import Iterator, Mapping
from dataclasses import dataclass
from typing import Any, Protocol

from dsp.core.problem import Problem

Params = Mapping[str, Any]


class AlgorithmError(ValueError):
    """Algoritma bu problemi veya parametreleri kabul etmiyor. Mesaj kullanıcıya gösterilir."""


@dataclass(frozen=True, slots=True)
class Progress:
    """Bir iterasyon sonundaki durum: o ana kadarki en iyi sıra."""

    iteration: int
    best_sequence: tuple[str, ...]
    best_cost: float
    violations: int


class Algorithm(Protocol):
    def __call__(self, problem: Problem, params: Params, seed: int) -> Iterator[Progress]: ...


def check_known_params(params: Params, known: set[str], algorithm: str) -> None:
    unknown = sorted(set(params) - known)
    if unknown:
        allowed = ", ".join(sorted(known)) or "yok"
        raise AlgorithmError(f"{algorithm}: bilinmeyen parametre {unknown}. Geçerli: {allowed}")


def int_param(
    params: Params,
    name: str,
    default: int,
    *,
    minimum: int,
    maximum: int | None = None,
) -> int:
    value = params.get(name, default)
    if isinstance(value, bool) or not isinstance(value, int):
        raise AlgorithmError(f"'{name}' bir tam sayı olmalı, gelen: {value!r}")
    if value < minimum or (maximum is not None and value > maximum):
        upper = f"–{maximum}" if maximum is not None else " ve üzeri"
        raise AlgorithmError(f"'{name}' {minimum}{upper} aralığında olmalı, gelen: {value}")
    return value
