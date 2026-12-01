"""Genetik algoritma. Elitizmli ve elitizmsiz sürüm AYNI koddur; tek fark `elite_count`.

- `elite_count = 0` (elitizmsiz): her nesil tamamen yeni çocuklardan oluşur; en iyi birey
  kaybolabilir.
- `elite_count > 0` (elitizmli): her nesilde en iyi `elite_count` birey değişmeden aktarılır.

Kısıtlı modda başlangıç popülasyonu, çaprazlama (PPX) ve mutasyon (öncelik penceresinde
tek parça insert veya blok taşıma, eşit olasılıkla) yalnızca geçerli sıra üretir. Kısıtsız
modda standart permütasyon operatörleri (OX, swap/insert) kullanılır ve ihlaller maliyete
`violation_penalty` ile yansır.
"""

from __future__ import annotations

from collections.abc import Callable, Iterator
from typing import Any

import numpy as np

from dsp.algorithms import operators as ops
from dsp.algorithms.base import (
    AlgorithmError,
    AlgorithmSpec,
    Params,
    ParamSpec,
    Progress,
    make_rng,
    resolve_params,
)
from dsp.core.cost import CostResult, evaluate
from dsp.core.problem import Problem

NAME = "ga"

PARAMS = (
    ParamSpec(
        "population",
        "Popülasyon",
        "int",
        60,
        minimum=4,
        maximum=1000,
        presentation=20,
        label_en="Population",
    ),
    ParamSpec(
        "generations",
        "Nesil sayısı",
        "int",
        200,
        minimum=1,
        maximum=10_000,
        presentation=30,
        label_en="Generations",
    ),
    ParamSpec(
        "elite_count",
        "Elit birey sayısı",
        "int",
        3,
        minimum=0,
        maximum=10,
        description="Her nesilde değişmeden aktarılan en iyi birey sayısı. 0 = elitizmsiz.",
        label_en="Elite count",
        description_en="Best individuals carried over unchanged each generation. 0 = no elitism.",
    ),
    ParamSpec(
        "crossover_rate",
        "Çaprazlama oranı",
        "float",
        0.9,
        minimum=0.0,
        maximum=1.0,
        label_en="Crossover rate",
    ),
    ParamSpec(
        "mutation_rate",
        "Mutasyon oranı",
        "float",
        0.2,
        minimum=0.0,
        maximum=1.0,
        label_en="Mutation rate",
    ),
    ParamSpec(
        "tournament_size",
        "Turnuva boyutu",
        "int",
        3,
        minimum=2,
        maximum=10,
        advanced=True,
        description="Ebeveyn seçiminde karşılaştırılan rastgele birey sayısı.",
        label_en="Tournament size",
        description_en="Number of random individuals compared when selecting a parent.",
    ),
)

Order = ops.Order


def run(problem: Problem, params: Params, seed: int) -> Iterator[Progress]:
    rng = make_rng(seed)
    p = resolve_params(params, PARAMS, NAME)
    if p["elite_count"] >= p["population"]:
        raise AlgorithmError("ga: elite_count, popülasyondan küçük olmalı")
    return _evolve(problem, p, rng)


def _evolve(problem: Problem, p: dict[str, Any], rng: np.random.Generator) -> Iterator[Progress]:
    constrained = problem.constraints == "precedence"
    graph = problem.graph
    # Aynı sıra tekrar değerlendirilmez; önbellek boyutu = değerlendirilen farklı sıra sayısı.
    cache: dict[Order, CostResult] = {}

    def cost_of(order: Order) -> CostResult:
        result = cache.get(order)
        if result is None:
            result = cache[order] = evaluate(problem, order, breakdown=False)
        return result

    if constrained:
        population = [ops.random_valid_order(graph, rng) for _ in range(p["population"])]
    else:
        population = [ops.random_permutation(problem.part_ids, rng) for _ in range(p["population"])]

    crossover, mutate = _operators(problem, constrained)

    best: Order | None = None
    best_result: CostResult | None = None

    for generation in range(p["generations"] + 1):
        if generation > 0:
            population = _next_generation(population, cost_of, crossover, mutate, p, rng)

        # Kararlı sıralama: eşit maliyette popülasyondaki sıra korunur (deterministik).
        population.sort(key=lambda o: cost_of(o).total)
        leader = population[0]
        leader_result = cost_of(leader)
        if best_result is None or leader_result.total < best_result.total:
            best, best_result = leader, leader_result

        assert best is not None
        yield Progress(
            iteration=generation,
            best_sequence=best,
            best_cost=best_result.total,
            violations=best_result.violations,
            current_cost=leader_result.total,
            evaluations=len(cache),
        )


def _next_generation(
    population: list[Order],
    cost_of: Callable[[Order], CostResult],
    crossover: Callable[[Order, Order, np.random.Generator], Order],
    mutate: Callable[[Order, np.random.Generator], Order],
    p: dict[str, Any],
    rng: np.random.Generator,
) -> list[Order]:
    """`population` maliyete göre sıralı gelir. Elitler + çocuklar döner."""
    size = len(population)
    nxt = list(population[: p["elite_count"]])
    while len(nxt) < size:
        parent1 = _tournament(population, cost_of, p["tournament_size"], rng)
        parent2 = _tournament(population, cost_of, p["tournament_size"], rng)
        child = crossover(parent1, parent2, rng) if rng.random() < p["crossover_rate"] else parent1
        if rng.random() < p["mutation_rate"]:
            child = mutate(child, rng)
        nxt.append(child)
    return nxt


def _tournament(
    population: list[Order],
    cost_of: Callable[[Order], CostResult],
    size: int,
    rng: np.random.Generator,
) -> Order:
    picks = rng.integers(len(population), size=size)
    # Popülasyon sıralı olduğundan en küçük indeks en iyi bireydir.
    return population[int(picks.min())]


def _operators(
    problem: Problem, constrained: bool
) -> tuple[
    Callable[[Order, Order, np.random.Generator], Order],
    Callable[[Order, np.random.Generator], Order],
]:
    if constrained:
        graph = problem.graph

        def mutate_valid(order: Order, rng: np.random.Generator) -> Order:
            if len(order) < 2:
                return order
            if rng.random() < 0.5:
                return ops.precedence_preserving_insert(order, graph, rng)
            return ops.precedence_preserving_block_move(order, graph, rng)

        return ops.precedence_preserving_crossover, mutate_valid

    def mutate_free(order: Order, rng: np.random.Generator) -> Order:
        if len(order) < 2:
            return order
        if rng.random() < 0.5:
            return ops.swap_mutation(order, rng)
        return ops.insert_mutation(order, rng)

    return ops.order_crossover, mutate_free


SPEC = AlgorithmSpec(
    name=NAME,
    label="Genetik algoritma",
    description=(
        "Popülasyon tabanlı arama. elite_count = 0 elitizmsiz, > 0 elitizmli sürümdür; "
        "adil karşılaştırma için ikisini aynı seed ile çalıştırın."
    ),
    label_en="Genetic algorithm",
    description_en=(
        "Population-based search. elite_count = 0 is the non-elitist version, > 0 the elitist "
        "one; run both with the same seed for a fair comparison."
    ),
    params=PARAMS,
    run=run,
)
