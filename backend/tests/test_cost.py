from __future__ import annotations

import itertools

import pytest

from dsp.core.cost import evaluate
from dsp.core.problem import Problem
from tests.conftest import toy_model

# Cezalar farklı basamaklarda: toplamdan hangi cezanın eklendiği okunabilsin.
PEN = {"tool_change": 10.0, "orientation_change": 100.0, "branch_switch": 1000.0}

TOY_PARTS = [
    {
        "id": "a",
        "branch": "A",
        "time": {"disassembly": 1, "assembly": 2},
        "tool": "el",
        "orientation": "yan",
    },
    {
        "id": "b",
        "branch": "B",
        "after": ["a"],
        "time": {"disassembly": 3, "assembly": 4},
        "tool": "pim_itici",
        "orientation": "ters",
    },
    {
        "id": "c",
        "branch": "A",
        "after": ["a"],
        "time": {"disassembly": 5, "assembly": 6},
        "tool": "el",
        "orientation": "yan",
    },
]


def toy_problem(parts=TOY_PARTS, **kwargs) -> Problem:
    return Problem.build(toy_model(parts, **PEN), **kwargs)


@pytest.mark.parametrize(
    ("mode", "sequence", "expected"),
    [
        # a→b: alet+yön+dal, b→c: alet+yön+dal → 9 + 2×1110
        ("disassembly", ["a", "b", "c"], 2229.0),
        # a→c: ceza yok, c→b: 1110 → 9 + 1110
        ("disassembly", ["a", "c", "b"], 1119.0),
        # takma: b, c, a → 4+6+2 + (b→c 1110) + (c→a 0)
        ("assembly", ["a", "c", "b"], 1122.0),
        ("disassembly+assembly", ["a", "c", "b"], 1119.0 + 1122.0),
    ],
)
def test_hand_computed_totals(mode, sequence, expected):
    result = evaluate(toy_problem(mode=mode), sequence)
    assert result.total == pytest.approx(expected)
    assert result.violations == 0
    assert result.valid


def test_breakdown_sums_to_total_and_phases_are_ordered():
    result = evaluate(toy_problem(mode="disassembly+assembly"), ["a", "c", "b"])
    assert sum(s.total for s in result.steps) == pytest.approx(result.total)
    assert [(s.phase, s.part) for s in result.steps] == [
        ("disassembly", "a"),
        ("disassembly", "c"),
        ("disassembly", "b"),
        ("assembly", "b"),
        ("assembly", "c"),
        ("assembly", "a"),
    ]
    # Fazlar temiz başlar: takmanın ilk adımında ceza yok.
    first_assembly = result.steps[3]
    assert first_assembly.total == first_assembly.base_time == 4.0


def test_each_penalty_component():
    step = evaluate(toy_problem(mode="disassembly"), ["a", "b", "c"]).steps[1]
    assert step.part == "b"
    assert (step.base_time, step.tool_penalty, step.orientation_penalty, step.branch_penalty) == (
        3.0,
        10.0,
        100.0,
        1000.0,
    )


def test_branch_penalty_remembers_last_branch():
    parts = [
        {"id": "a", "branch": "A"},
        {"id": "a2", "branch": "A"},
        {"id": "ortak", "branch": None},
        {"id": "b", "branch": "B"},
    ]
    p = toy_problem(parts, mode="disassembly")
    # Ortak parçaya geçiş cezasız; aynı dala dönüş cezasız.
    assert evaluate(p, ["a", "ortak", "a2", "b"]).total == pytest.approx(4.0 + 1000.0)
    # Araya ortak parça girmesi A→B geçişini gizlemez.
    via_shared = evaluate(p, ["a", "a2", "ortak", "b"])
    assert via_shared.total == pytest.approx(4.0 + 1000.0)
    assert [s.branch_penalty for s in via_shared.steps] == [0.0, 0.0, 0.0, 1000.0]
    # Ortak parçayla başlamak dal geçişi sayılmaz.
    assert evaluate(p, ["ortak", "a", "a2", "b"]).total == pytest.approx(4.0 + 1000.0)
    # A → B → A iki geçiştir.
    assert evaluate(p, ["a", "b", "a2", "ortak"]).total == pytest.approx(4.0 + 2000.0)


def test_no_tool_step_keeps_held_tool():
    parts = [
        {"id": "a", "tool": "el"},
        {"id": "y", "tool": "yok"},
        {"id": "b", "tool": "pim_itici"},
        {"id": "c", "tool": "el"},
    ]
    p = toy_problem(parts, mode="disassembly")
    # el → yok (ceza yok) → pim_itici (eldeki el'den değişim: ceza) → el (ceza)
    assert evaluate(p, ["a", "y", "b", "c"]).total == pytest.approx(4 + 2 * 10)
    # el → yok → el: hiç alet değişimi yok
    assert evaluate(p, ["a", "y", "c", "b"]).total == pytest.approx(4 + 10)


def test_violations_counted_per_phase_with_penalty():
    p = toy_problem(constraints="none", violation_penalty=50.0, mode="disassembly")
    result = evaluate(p, ["b", "a", "c"])
    assert result.violations == 1
    assert [s.violated for s in result.steps] == [True, False, False]
    assert result.steps[0].violation_penalty == 50.0
    assert not result.valid

    # Takma fazı (c, a, b) ters grafa göre: a, b takılmadan takılıyor → 1 ihlal daha.
    p_both = toy_problem(constraints="none", violation_penalty=50.0)
    both = evaluate(p_both, ["b", "a", "c"])
    assert both.violations == 2
    assert sum(s.violation_penalty for s in both.steps) == 100.0


def test_zero_violation_penalty_is_free_but_still_counted():
    p = toy_problem(constraints="none", violation_penalty=0.0, mode="disassembly")
    free = evaluate(p, ["b", "a", "c"])
    assert free.violations == 1
    assert all(s.violation_penalty == 0 for s in free.steps)


def test_breakdown_flag_does_not_change_total(model):
    problem = Problem.build(model)
    for order in itertools.islice(problem.graph.iter_topological_orders(), 0, 5000, 250):
        full = evaluate(problem, order)
        fast = evaluate(problem, order, breakdown=False)
        assert fast.total == full.total
        assert fast.violations == full.violations == 0
        assert fast.steps == ()


def test_real_model_lower_bound(model):
    """Toplam, temel sürelerin toplamından az olamaz."""
    problem = Problem.build(model)
    base = sum(p.disassembly_time + p.assembly_time for p in problem.parts)
    order = next(problem.graph.iter_topological_orders())
    result = evaluate(problem, order)
    assert result.total >= base
    assert len(result.steps) == 2 * len(problem.parts)


def test_include_body_adds_body_step(model):
    problem = Problem.build(model, constraints="none", include_body=True, mode="disassembly")
    assert "govde" in problem.part_ids
    body_first = ["govde", *(i for i in problem.part_ids if i != "govde")]
    assert evaluate(problem, body_first).steps[0].violated


def test_rejects_non_permutation():
    with pytest.raises(ValueError):
        evaluate(toy_problem(), ["a", "b"])
    with pytest.raises(ValueError):
        evaluate(toy_problem(), ["a", "b", "b"])


def test_overrides_change_cost(model):
    order = next(Problem.build(model).graph.iter_topological_orders())
    base = evaluate(Problem.build(model), order).total
    changed = Problem.build(model, cost_overrides={"parts": {"sarjor": {"disassembly": 13.0}}})
    delta = 13.0 - model.part("sarjor").disassembly_time
    assert evaluate(changed, order).total == pytest.approx(base + delta)


@pytest.mark.parametrize(
    "kwargs",
    [
        {"mode": "sadece_sokme"},
        {"constraints": "gevsek"},
        {"violation_penalty": -1.0},
        {"violation_penalty": float("nan")},
        {"include_body": True},  # kısıtlı modda anlamsız
    ],
)
def test_problem_build_rejects_bad_settings(model, kwargs):
    with pytest.raises(ValueError):
        Problem.build(model, **kwargs)


def test_partial_prefix_matches_full_disassembly_prefix(model):
    problem = Problem.build(model)
    order = next(problem.graph.iter_topological_orders())
    full = evaluate(problem, order)
    for k in (1, 4, 9, len(order)):
        prefix = evaluate(problem, order[:k], partial=True)
        assert prefix.steps == full.steps[:k]
        assert prefix.total == pytest.approx(sum(s.total for s in full.steps[:k]))


def test_partial_counts_prefix_violations():
    p = toy_problem(constraints="none", violation_penalty=50.0)
    result = evaluate(p, ["b"], partial=True)
    assert result.violations == 1
    assert result.total == pytest.approx(3.0 + 50.0)


@pytest.mark.parametrize("bad", [["a", "a"], ["x"]])
def test_partial_rejects_duplicates_and_unknown(bad):
    with pytest.raises(ValueError):
        evaluate(toy_problem(), bad, partial=True)
