"""Tüm algoritmaların uyduğu ortak arayüz.

Her algoritma `run(problem, params, seed) -> Iterator[Progress]` biçimindedir. Parametreler
`run` çağrısında hemen doğrulanır (hatalı istek, ilk `next()`'e kadar beklemez); ardından
dönen yineleyici her iterasyonda o ana kadarki en iyi sırayı verir.

Rastgelelik yalnızca `make_rng(seed)` ile üretilen yerel `numpy.random.Generator`'dan gelir.
"""

from __future__ import annotations

import math
from collections.abc import Iterator, Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Literal, Protocol

import numpy as np

from dsp.core.problem import Problem

Params = Mapping[str, Any]
ParamKind = Literal["int", "float", "str"]


class AlgorithmError(ValueError):
    """Algoritma bu problemi veya parametreleri kabul etmiyor. Mesaj kullanıcıya gösterilir."""


@dataclass(frozen=True, slots=True)
class Progress:
    """Bir iterasyon sonundaki durum.

    `best_*`: o ana kadar bulunan en iyi sıra. `current_cost`: yalnızca bu iterasyonda
    bulunan en iyi maliyet (elitizmsiz GA'da en iyiyi kaybetmek burada görünür).
    """

    iteration: int
    best_sequence: tuple[str, ...]
    best_cost: float
    violations: int
    current_cost: float
    #: O ana kadar denenen FARKLI tam sıra sayısı (aynı sıra iki kez sayılmaz).
    #: Brute-force'un geçerli sıra sayısıyla doğrudan karşılaştırılabilir.
    evaluations: int = 0


@dataclass(frozen=True, slots=True)
class ParamSpec:
    """Bir algoritma parametresinin şeması (API ve arayüz bundan üretilir)."""

    name: str
    label: str
    kind: ParamKind
    default: int | float | str
    minimum: float | None = None
    maximum: float | None = None
    choices: tuple[str, ...] | None = None
    advanced: bool = False
    description: str = ""
    #: "Sunum" bütçesinde kullanılacak değer (yoksa varsayılan). Bkz. README › Hesaplama bütçesi.
    presentation: int | float | str | None = None
    #: İngilizce arayüz metinleri (boşsa Türkçesi kullanılır).
    label_en: str = ""
    description_en: str = ""


class RunFn(Protocol):
    def __call__(self, problem: Problem, params: Params, seed: int) -> Iterator[Progress]: ...


@dataclass(frozen=True, slots=True)
class AlgorithmSpec:
    name: str
    label: str
    description: str
    params: tuple[ParamSpec, ...]
    run: RunFn
    #: İngilizce arayüz metinleri (boşsa Türkçesi kullanılır).
    label_en: str = ""
    description_en: str = ""


def make_rng(seed: int) -> np.random.Generator:
    """Çalıştırmaya özel, seed'den türetilmiş tek rastgelelik kaynağı."""
    if isinstance(seed, bool) or not isinstance(seed, int) or seed < 0:
        raise AlgorithmError(f"seed negatif olmayan bir tam sayı olmalı, gelen: {seed!r}")
    return np.random.default_rng(seed)


def resolve_params(params: Params, specs: Sequence[ParamSpec], algorithm: str) -> dict[str, Any]:
    """Gelen parametreleri şemaya göre doğrular, eksikleri varsayılanla doldurur."""
    known = {s.name for s in specs}
    unknown = sorted(set(params) - known)
    if unknown:
        allowed = ", ".join(sorted(known)) or "yok"
        raise AlgorithmError(f"{algorithm}: bilinmeyen parametre {unknown}. Geçerli: {allowed}")

    resolved: dict[str, Any] = {}
    for spec in specs:
        value = params.get(spec.name, spec.default)
        resolved[spec.name] = _check_value(spec, value, algorithm)
    return resolved


def _check_value(spec: ParamSpec, value: Any, algorithm: str) -> int | float | str:  # noqa: ANN401
    where = f"{algorithm}.{spec.name}"
    if spec.kind == "str":
        if not isinstance(value, str):
            raise AlgorithmError(f"'{where}' bir metin olmalı, gelen: {value!r}")
        if spec.choices is not None and value not in spec.choices:
            raise AlgorithmError(
                f"'{where}' şunlardan biri olmalı: {', '.join(spec.choices)}; gelen: {value!r}"
            )
        return value

    if isinstance(value, bool) or not isinstance(value, int | float):
        raise AlgorithmError(f"'{where}' bir sayı olmalı, gelen: {value!r}")
    if spec.kind == "int":
        if isinstance(value, float) and not value.is_integer():
            raise AlgorithmError(f"'{where}' bir tam sayı olmalı, gelen: {value!r}")
        value = int(value)
    else:
        value = float(value)
        if not math.isfinite(value):
            raise AlgorithmError(f"'{where}' sonlu bir sayı olmalı")

    too_small = spec.minimum is not None and value < spec.minimum
    too_large = spec.maximum is not None and value > spec.maximum
    if too_small or too_large:
        low = "-∞" if spec.minimum is None else _num(spec.minimum)
        high = "∞" if spec.maximum is None else _num(spec.maximum)
        raise AlgorithmError(f"'{where}' {low}–{high} aralığında olmalı, gelen: {_num(value)}")
    return value


def _num(x: float) -> str:
    return str(int(x)) if float(x).is_integer() else str(x)
