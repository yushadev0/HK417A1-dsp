"""Algoritmaların paylaştığı sıra operatörleri.

İki aile vardır:
- Öncelik korumalı (kısıtlı mod): geçerli girdiden yalnızca geçerli çıktı üretir.
- Standart permütasyon (kısıtsız mod): OX çaprazlama, swap/insert mutasyonu.

Tüm rastgelelik dışarıdan verilen `numpy.random.Generator` ile.
"""

from __future__ import annotations

from collections.abc import Sequence

import numpy as np

from dsp.core.graph import PrecedenceGraph

Order = tuple[str, ...]


# --- başlangıç ---------------------------------------------------------------------------


def random_valid_order(graph: PrecedenceGraph, rng: np.random.Generator) -> Order:
    """Her adımda o an yapılabilir adımlardan eşit olasılıkla seçerek geçerli bir sıra kurar."""
    order: list[str] = []
    while len(order) < len(graph):
        candidates = graph.available(order)
        order.append(candidates[int(rng.integers(len(candidates)))])
    return tuple(order)


def random_permutation(nodes: Sequence[str], rng: np.random.Generator) -> Order:
    return tuple(nodes[int(i)] for i in rng.permutation(len(nodes)))


# --- öncelik korumalı operatörler ----------------------------------------------------------


def precedence_preserving_crossover(
    parent1: Order, parent2: Order, rng: np.random.Generator
) -> Order:
    """PPX: her konum için rastgele bir ebeveyn seçilir ve o ebeveynde henüz kullanılmamış
    ilk parça alınır. İki ebeveyn de geçerliyse çocuk da geçerlidir.
    """
    mask = rng.integers(0, 2, size=len(parent1))
    used: set[str] = set()
    pointers = [0, 0]
    parents = (parent1, parent2)
    child: list[str] = []
    for choice in mask:
        src = int(choice)
        parent = parents[src]
        while parent[pointers[src]] in used:
            pointers[src] += 1
        gene = parent[pointers[src]]
        used.add(gene)
        child.append(gene)
    return tuple(child)


def precedence_preserving_insert(
    order: Order, graph: PrecedenceGraph, rng: np.random.Generator
) -> Order:
    """Rastgele bir parçayı çıkarır ve öncelik penceresi içinde rastgele bir yere yerleştirir:
    son öncülünden sonra, ilk ardılından önce. Geçerli girdiden geçerli çıktı üretir.
    """
    pos = int(rng.integers(len(order)))
    gene = order[pos]
    rest = list(order[:pos] + order[pos + 1 :])
    preds = set(graph.predecessors(gene))
    succs = set(graph.successors(gene))
    lo = max((i + 1 for i, g in enumerate(rest) if g in preds), default=0)
    hi = min((i for i, g in enumerate(rest) if g in succs), default=len(rest))
    rest.insert(int(rng.integers(lo, hi + 1)), gene)
    return tuple(rest)


def precedence_preserving_block_move(
    order: Order, graph: PrecedenceGraph, rng: np.random.Generator
) -> Order:
    """Rastgele bir ardışık blok çıkarılır ve bir bütün olarak öncelik penceresi içinde başka bir
    yere taşınır: bloğun dışarıdaki tüm öncüllerinden sonra, dışarıdaki tüm ardıllarından önce.
    Bir dalı tek hamlede öne/arkaya almayı sağlar. Geçerli girdiden geçerli çıktı üretir.
    """
    n = len(order)
    start, end = sorted(int(x) for x in rng.choice(n + 1, size=2, replace=False))
    block = order[start:end]
    inside = set(block)
    rest = list(order[:start] + order[end:])
    preds = {p for g in block for p in graph.predecessors(g)} - inside
    succs = {s for g in block for s in graph.successors(g)} - inside
    lo = max((i + 1 for i, g in enumerate(rest) if g in preds), default=0)
    hi = min((i for i, g in enumerate(rest) if g in succs), default=len(rest))
    at = int(rng.integers(lo, hi + 1))
    return (*rest[:at], *block, *rest[at:])


# --- standart permütasyon operatörleri (kısıtsız mod) ------------------------------------


def order_crossover(parent1: Order, parent2: Order, rng: np.random.Generator) -> Order:
    """OX: parent1'den rastgele bir dilim korunur, kalan yerler parent2'nin sırasıyla dolar."""
    n = len(parent1)
    a, b = sorted(int(x) for x in rng.choice(n + 1, size=2, replace=False))
    segment = parent1[a:b]
    kept = set(segment)
    filler = [g for g in parent2 if g not in kept]
    return tuple(filler[:a]) + segment + tuple(filler[a:])


def swap_mutation(order: Order, rng: np.random.Generator) -> Order:
    i, j = (int(x) for x in rng.choice(len(order), size=2, replace=False))
    out = list(order)
    out[i], out[j] = out[j], out[i]
    return tuple(out)


def insert_mutation(order: Order, rng: np.random.Generator) -> Order:
    pos = int(rng.integers(len(order)))
    rest = list(order[:pos] + order[pos + 1 :])
    rest.insert(int(rng.integers(len(rest) + 1)), order[pos])
    return tuple(rest)
