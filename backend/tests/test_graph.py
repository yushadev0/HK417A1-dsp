from __future__ import annotations

import itertools
import math

import networkx as nx
import pytest

from dsp.core.graph import GraphError, PrecedenceGraph

# Yönergedeki ağaç yapısı için kapalı form: 11! / (alt ağaç boyutlarının çarpımı).
EXPECTED_VALID_ORDERS = math.factorial(11) // (2 * 6 * 2 * 2 * 3 * 2)  # 138 600


@pytest.fixture(scope="module")
def graph(model):
    return PrecedenceGraph.from_model(model)


def test_graph_is_acyclic(graph):
    assert nx.is_directed_acyclic_graph(graph.to_networkx())


def test_body_excluded_by_default(graph, model):
    assert "govde" not in graph.nodes
    assert len(graph) == 13
    assert "govde" in PrecedenceGraph.from_model(model, include_body=True).nodes


def test_cycle_detected():
    with pytest.raises(GraphError, match="döngü"):
        PrecedenceGraph(["a", "b", "c"], [("a", "b"), ("b", "c"), ("c", "a")])


def test_unknown_edge_rejected():
    with pytest.raises(GraphError):
        PrecedenceGraph(["a"], [("a", "x")])


def test_assembly_graph_is_exact_reverse(graph):
    assembly = graph.reversed()
    assert assembly.nodes == graph.nodes
    assert {(b, a) for a, b in graph.edges} == set(assembly.edges)
    assert assembly.reversed().edges == graph.edges


def test_reverse_of_valid_disassembly_is_valid_assembly(graph):
    assembly = graph.reversed()
    for order in itertools.islice(graph.iter_topological_orders(), 500):
        assert assembly.is_valid(order[::-1])


def test_count_topological_orders(graph):
    assert graph.count_topological_orders() == EXPECTED_VALID_ORDERS


def test_enumeration_matches_count_and_is_unique(graph):
    orders = list(graph.iter_topological_orders())
    assert len(orders) == EXPECTED_VALID_ORDERS
    assert len(set(orders)) == len(orders)
    assert all(graph.is_valid(o) for o in orders[::997])


def test_enumeration_is_deterministic(graph):
    first = list(itertools.islice(graph.iter_topological_orders(), 50))
    second = list(itertools.islice(graph.iter_topological_orders(), 50))
    assert first == second


def test_small_graph_matches_brute_permutations():
    g = PrecedenceGraph(["a", "b", "c", "d"], [("a", "b"), ("a", "c"), ("c", "d")])
    expected = [p for p in itertools.permutations(g.nodes) if g.is_valid(p)]
    assert sorted(g.iter_topological_orders()) == sorted(expected)
    assert g.count_topological_orders() == len(expected) == 3


def test_violations():
    g = PrecedenceGraph(["a", "b", "c"], [("a", "b"), ("a", "c")])
    assert g.count_violations(["a", "b", "c"]) == 0
    assert g.violated_steps(["b", "c", "a"]) == (True, True, False)
    assert g.count_violations(["b", "a", "c"]) == 1
    assert not g.is_valid(["b", "a", "c"])


def test_magazine_must_come_first(graph):
    order = next(graph.iter_topological_orders())
    assert order[0] == "sarjor"
    swapped = (order[1], order[0], *order[2:])
    assert graph.count_violations(swapped) == 1


@pytest.mark.parametrize("bad", [["a", "b"], ["a", "b", "b"], ["a", "b", "x"], []])
def test_non_permutation_rejected(bad):
    g = PrecedenceGraph(["a", "b", "c"], [])
    with pytest.raises(ValueError, match="tam olarak bir kez"):
        g.count_violations(bad)
    assert not g.is_valid(bad)
