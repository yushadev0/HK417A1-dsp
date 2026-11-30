from __future__ import annotations

import numpy as np
import pytest

from dsp.algorithms import operators as ops
from dsp.core.graph import PrecedenceGraph

TRIALS = 300


@pytest.fixture(scope="module")
def graph(model):
    return PrecedenceGraph.from_model(model)


def is_permutation(order, nodes):
    return len(order) == len(nodes) and set(order) == set(nodes)


def test_random_valid_order_is_valid_and_seeded(graph):
    rng = np.random.default_rng(0)
    orders = [ops.random_valid_order(graph, rng) for _ in range(TRIALS)]
    assert all(graph.is_valid(o) for o in orders)
    assert len(set(orders)) > TRIALS // 2  # gerçekten çeşitli
    again = np.random.default_rng(0)
    assert orders[:20] == [ops.random_valid_order(graph, again) for _ in range(20)]


def test_ppx_preserves_precedence(graph):
    rng = np.random.default_rng(1)
    for _ in range(TRIALS):
        p1 = ops.random_valid_order(graph, rng)
        p2 = ops.random_valid_order(graph, rng)
        child = ops.precedence_preserving_crossover(p1, p2, rng)
        assert graph.is_valid(child)


def test_ppx_of_identical_parents_is_identity(graph):
    rng = np.random.default_rng(2)
    p = ops.random_valid_order(graph, rng)
    assert ops.precedence_preserving_crossover(p, p, rng) == p


def test_precedence_insert_preserves_precedence_and_moves(graph):
    rng = np.random.default_rng(3)
    changed = 0
    for _ in range(TRIALS):
        order = ops.random_valid_order(graph, rng)
        mutated = ops.precedence_preserving_insert(order, graph, rng)
        assert graph.is_valid(mutated)
        changed += mutated != order
    assert changed > TRIALS // 4


def test_block_move_preserves_precedence_and_moves_blocks(graph):
    rng = np.random.default_rng(6)
    changed = 0
    for _ in range(TRIALS):
        order = ops.random_valid_order(graph, rng)
        moved = ops.precedence_preserving_block_move(order, graph, rng)
        assert graph.is_valid(moved)
        changed += moved != order
    assert changed > TRIALS // 4


def test_block_move_can_move_a_whole_branch():
    """B dalının tamamı (b1, b2), C'nin önüne tek hamlede taşınabilmeli."""
    g = PrecedenceGraph(["r", "b1", "b2", "c"], [("r", "b1"), ("b1", "b2"), ("r", "c")])
    order = ("r", "c", "b1", "b2")
    rng = np.random.default_rng(0)
    results = {ops.precedence_preserving_block_move(order, g, rng) for _ in range(300)}
    assert ("r", "b1", "b2", "c") in results
    assert all(g.is_valid(r) for r in results)


@pytest.mark.parametrize(
    "operator",
    [
        lambda o, r: ops.order_crossover(o, ops.random_permutation(o, r), r),
        ops.swap_mutation,
        ops.insert_mutation,
    ],
    ids=["ox", "swap", "insert"],
)
def test_permutation_operators_keep_permutation(graph, operator):
    rng = np.random.default_rng(4)
    for _ in range(TRIALS):
        order = ops.random_permutation(graph.nodes, rng)
        assert is_permutation(operator(order, rng), graph.nodes)


def test_ox_keeps_a_segment_of_first_parent():
    """OX tanımı: p1'den bir dilim yerinde kalır, kalan konumlar p2'nin sırasıyla dolar."""
    rng = np.random.default_rng(5)
    p1 = tuple("abcdefgh")
    p2 = tuple("hgfedcba")
    n = len(p1)

    def is_ox_child(child):
        for a in range(n + 1):
            for b in range(a, n + 1):
                segment = p1[a:b]
                filler = [g for g in p2 if g not in segment]
                if child == (*filler[:a], *segment, *filler[a:]):
                    return True
        return False

    for _ in range(50):
        assert is_ox_child(ops.order_crossover(p1, p2, rng))
