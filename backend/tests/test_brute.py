from __future__ import annotations

import itertools

import pytest

from dsp.algorithms import ALGORITHMS, AlgorithmError
from dsp.algorithms.brute import run
from dsp.core.cost import evaluate
from dsp.core.problem import Problem
from tests.conftest import toy_model

TOY_PARTS = [
    {"id": "a", "tool": "pim_itici", "orientation": "yan"},
    {"id": "b", "after": ["a"], "branch": "A", "tool": "el", "orientation": "ters"},
    {"id": "c", "after": ["a"], "branch": "B", "tool": "pim_itici", "orientation": "yan"},
    {"id": "d", "after": ["b"], "branch": "A", "tool": "el", "orientation": "dik"},
    {"id": "e", "after": ["c"], "branch": "B", "tool": "el", "orientation": "ters"},
    {"id": "f", "after": ["a"], "tool": "pim_itici", "orientation": "yan"},
]


@pytest.fixture(scope="module")
def real_problem(model):
    return Problem.build(model)


@pytest.fixture(scope="module")
def real_history(real_problem):
    return list(run(real_problem, {}, seed=0))


def exhaustive_optimum(problem: Problem) -> float:
    """Bağımsız kontrol: tüm permütasyonları dene, geçerli olanların en ucuzunu bul."""
    return min(
        evaluate(problem, p).total
        for p in itertools.permutations(problem.part_ids)
        if problem.graph.is_valid(p)
    )


@pytest.mark.parametrize("mode", ["disassembly", "assembly", "disassembly+assembly"])
def test_matches_exhaustive_search_on_toy(mode):
    problem = Problem.build(
        toy_model(TOY_PARTS, tool_change=2.0, orientation_change=3.0, branch_switch=1.5),
        mode=mode,
    )
    final = list(run(problem, {}, seed=0))[-1]
    assert final.best_cost == pytest.approx(exhaustive_optimum(problem))
    assert problem.graph.is_valid(final.best_sequence)
    assert evaluate(problem, final.best_sequence).total == final.best_cost


def test_real_model_result_is_valid_and_consistent(real_problem, real_history):
    final = real_history[-1]
    assert real_problem.graph.is_valid(final.best_sequence)
    assert final.violations == 0
    assert final.iteration == real_problem.graph.count_topological_orders()
    assert evaluate(real_problem, final.best_sequence).total == final.best_cost


def test_real_model_nothing_beats_optimum(real_problem, real_history):
    best = real_history[-1].best_cost
    for order in itertools.islice(real_problem.graph.iter_topological_orders(), 0, None, 1009):
        assert evaluate(real_problem, order, breakdown=False).total >= best


def test_progress_is_monotonic(real_history):
    costs = [p.best_cost for p in real_history]
    iterations = [p.iteration for p in real_history]
    assert costs == sorted(costs, reverse=True)
    assert iterations == sorted(iterations)
    assert len(set(iterations)) == len(iterations)


def test_deterministic(model):
    problem = Problem.build(model, mode="disassembly")
    params = {"report_every": 20_000}
    assert list(run(problem, params, seed=1)) == list(run(problem, params, seed=99))


def test_ties_keep_first_order():
    parts = [{"id": x} for x in "abc"]
    problem = Problem.build(toy_model(parts), mode="disassembly")  # tüm sıralar eşit maliyetli
    final = list(run(problem, {}, seed=0))[-1]
    assert final.best_sequence == next(problem.graph.iter_topological_orders())


def test_refuses_unconstrained_mode_eagerly(model):
    problem = Problem.build(model, constraints="none")
    with pytest.raises(AlgorithmError, match="kısıtsız"):
        run(problem, {}, seed=0)  # next() çağrılmadan reddedilmeli


def test_refuses_above_threshold(model):
    with pytest.raises(AlgorithmError, match=r"138.600"):
        run(Problem.build(model), {"max_sequences": 1000}, seed=0)


@pytest.mark.parametrize(
    "params",
    [{"bilinmeyen": 1}, {"max_sequences": 0}, {"report_every": "çok"}, {"report_every": True}],
)
def test_rejects_bad_params(model, params):
    with pytest.raises(AlgorithmError):
        run(Problem.build(model), params, seed=0)


def test_registered():
    assert ALGORITHMS["brute"].run is run
