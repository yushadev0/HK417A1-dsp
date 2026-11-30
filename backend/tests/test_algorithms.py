"""Açgözlü, GA ve ACO için ortak davranış testleri (yönergenin 2. aşama çıkış kriteri dahil)."""

from __future__ import annotations

import pytest

from dsp.algorithms import ALGORITHMS, AlgorithmError, aco, ga, greedy
from dsp.algorithms.base import resolve_params
from dsp.core import cost
from dsp.core.problem import Problem

HEURISTICS = [
    pytest.param("greedy", {}, id="greedy"),
    pytest.param("ga", {"elite_count": 0}, id="ga_elitizmsiz"),
    pytest.param("ga", {"elite_count": 3}, id="ga_elitizmli"),
    pytest.param("aco", {}, id="aco"),
]
# Testleri hızlı tutmak için küçültülmüş parametreler (davranış testleri; kalite testi ayrı).
SMALL = {
    "greedy": {},
    "ga": {"population": 20, "generations": 30},
    "aco": {"ants": 10, "iterations": 30},
}
MODULES = {"greedy": greedy, "ga": ga, "aco": aco}
QUALITY_SEEDS = [1, 2, 3, 42, 2026]


@pytest.fixture(scope="module")
def problem(model):
    return Problem.build(model)


@pytest.fixture(scope="module")
def optimum(problem):
    return list(ALGORITHMS["brute"].run(problem, {}, seed=0))[-1].best_cost


def small(name, params):
    return {**SMALL[name], **params}


@pytest.mark.parametrize(("name", "params"), HEURISTICS)
def test_only_valid_sequences_in_constrained_mode(monkeypatch, problem, name, params):
    """Algoritmanın değerlendirdiği HER tam sıra geçerli olmalı (yalnızca sonuç değil).

    Açgözlü sırayı önek önek kurduğu için onun her öneği de denetlenir. ACO'nun kısmi
    değerlendirmeleri yalnızca sezgisel tablo için iki parçalık geçiş ölçümüdür, sıra değildir.
    """
    seen = {"full": 0, "partial": 0}
    real_evaluate = cost.evaluate

    def spy(prob, sequence, *, breakdown=True, partial=False):
        if prob is problem:
            seq = list(sequence)
            if not partial:
                assert prob.graph.is_valid(seq), seq
                seen["full"] += 1
            elif name == "greedy":
                assert not any(prob.graph.violated_steps(seq, partial=True)), seq
                seen["partial"] += 1
        return real_evaluate(prob, sequence, breakdown=breakdown, partial=partial)

    monkeypatch.setattr(MODULES[name], "evaluate", spy)
    history = list(ALGORITHMS[name].run(problem, small(name, params), seed=7))
    assert seen["full"] > 0
    for progress in history:
        assert problem.graph.is_valid(progress.best_sequence)
        assert progress.violations == 0


@pytest.mark.parametrize(("name", "params"), HEURISTICS)
def test_same_seed_same_result(problem, name, params):
    p = small(name, params)
    assert list(ALGORITHMS[name].run(problem, p, seed=42)) == list(
        ALGORITHMS[name].run(problem, p, seed=42)
    )


@pytest.mark.parametrize("name", ["ga", "aco"])
def test_different_seeds_explore_differently(problem, name):
    p = small(name, {})
    runs = [[x.current_cost for x in ALGORITHMS[name].run(problem, p, seed=s)] for s in range(4)]
    assert len({tuple(r) for r in runs}) > 1


@pytest.mark.parametrize(("name", "params"), HEURISTICS)
def test_progress_shape(problem, name, params, optimum):
    history = list(ALGORITHMS[name].run(problem, small(name, params), seed=3))
    assert history
    best = [p.best_cost for p in history]
    assert best == sorted(best, reverse=True)  # en iyi hiç kötüleşmez
    assert all(p.current_cost >= p.best_cost for p in history)
    assert all(p.best_cost >= optimum for p in history)
    result = cost.evaluate(problem, history[-1].best_sequence)
    assert result.total == history[-1].best_cost


@pytest.mark.parametrize(("name", "params"), [p for p in HEURISTICS if p.id != "greedy"])
@pytest.mark.parametrize("seed", QUALITY_SEEDS)
def test_within_five_percent_of_optimum(problem, optimum, name, params, seed):
    """Yönerge, 2. aşama çıkışı: GA ve ACO varsayılan parametrelerle optimuma %5 içinde."""
    final = list(ALGORITHMS[name].run(problem, params, seed=seed))[-1]
    assert final.best_cost <= optimum * 1.05


def test_greedy_is_a_reasonable_baseline(problem, optimum):
    final = list(ALGORITHMS["greedy"].run(problem, {}, seed=0))[-1]
    assert optimum <= final.best_cost <= optimum * 1.25
    assert final.iteration == 1


def test_elitism_never_loses_the_leader(problem):
    history = list(ALGORITHMS["ga"].run(problem, small("ga", {"elite_count": 2}), seed=5))
    current = [p.current_cost for p in history]
    assert current == sorted(current, reverse=True)


def test_ga_variants_share_initial_population(problem):
    """Adil karşılaştırma: aynı seed ile iki sürüm aynı başlangıç popülasyonundan başlar."""
    without = next(iter(ALGORITHMS["ga"].run(problem, {"elite_count": 0}, seed=11)))
    with_elite = next(iter(ALGORITHMS["ga"].run(problem, {"elite_count": 3}, seed=11)))
    assert without == with_elite
    assert without.iteration == 0


# --- kısıtsız deney modu ----------------------------------------------------------------


@pytest.mark.parametrize(("name", "params"), HEURISTICS)
def test_unconstrained_mode_returns_permutations(model, name, params):
    free = Problem.build(model, constraints="none", violation_penalty=0.0)
    final = list(ALGORITHMS[name].run(free, small(name, params), seed=1))[-1]
    assert sorted(final.best_sequence) == sorted(free.part_ids)
    assert final.violations == cost.evaluate(free, final.best_sequence).violations


@pytest.mark.parametrize("name", ["greedy", "aco"])
def test_high_violation_penalty_drives_to_valid_orders(model, name):
    strict = Problem.build(model, constraints="none", violation_penalty=1000.0)
    final = list(ALGORITHMS[name].run(strict, SMALL[name], seed=1))[-1]
    assert final.violations == 0


def test_free_mode_is_cheaper_than_constrained(model, optimum):
    """Ceza 0 iken kuralları çiğnemek süreyi kısaltır: deney modunun anlatmak istediği şey."""
    free = Problem.build(model, constraints="none", violation_penalty=0.0)
    final = list(ALGORITHMS["ga"].run(free, {}, seed=1))[-1]
    assert final.best_cost < optimum
    assert final.violations > 0


def test_include_body(model):
    with_body = Problem.build(model, constraints="none", include_body=True)
    final = list(ALGORITHMS["aco"].run(with_body, SMALL["aco"], seed=1))[-1]
    assert "govde" in final.best_sequence


# --- parametreler -----------------------------------------------------------------------


def test_registry_and_defaults_are_valid():
    assert set(ALGORITHMS) == {"brute", "greedy", "ga", "aco"}
    for name, spec in ALGORITHMS.items():
        assert spec.name == name
        assert spec.label
        defaults = resolve_params({}, spec.params, name)
        assert defaults == {p.name: p.default for p in spec.params}


def test_guideline_defaults():
    ga_defaults = {p.name: p for p in ga.PARAMS}
    assert ga_defaults["elite_count"].default == 3
    assert (ga_defaults["elite_count"].minimum, ga_defaults["elite_count"].maximum) == (0, 10)


@pytest.mark.parametrize(
    ("name", "params", "message"),
    [
        ("ga", {"population": 2}, "aralığında"),
        ("ga", {"elite_count": 11}, "aralığında"),
        ("ga", {"population": 5, "elite_count": 5}, "popülasyondan küçük"),
        ("ga", {"mutation_rate": 1.5}, "aralığında"),
        ("ga", {"generations": 2.5}, "tam sayı"),
        ("ga", {"population": "çok"}, "sayı"),
        ("ga", {"bilinmeyen": 1}, "bilinmeyen parametre"),
        ("aco", {"evaporation": 0}, "aralığında"),
        ("aco", {"beta": float("inf")}, "sonlu"),
        ("greedy", {"start": "yok_boyle"}, "bilinmeyen parça"),
        ("greedy", {"start": "piston"}, "ilk adım olamaz"),
        ("greedy", {"start": 3}, "metin"),
    ],
)
def test_rejects_bad_params_eagerly(problem, name, params, message):
    with pytest.raises(AlgorithmError, match=message):
        ALGORITHMS[name].run(problem, params, seed=0)


@pytest.mark.parametrize("seed", [-1, 1.5, True])
def test_rejects_bad_seed(problem, seed):
    with pytest.raises(AlgorithmError, match="seed"):
        ALGORITHMS["ga"].run(problem, {}, seed=seed)


def test_greedy_start_part(model):
    free = Problem.build(model, constraints="none")
    final = list(ALGORITHMS["greedy"].run(free, {"start": "piston"}, seed=0))[-1]
    assert final.best_sequence[0] == "piston"
    constrained = Problem.build(model)
    first = list(ALGORITHMS["greedy"].run(constrained, {"start": "sarjor"}, seed=0))[-1]
    assert first.best_sequence[0] == "sarjor"


# --- değerlendirme sayısı ve sunum bütçesi ---------------------------------------------


def test_evaluation_counts(problem):
    brute_final = list(ALGORITHMS["brute"].run(problem, {}, seed=0))[-1]
    assert brute_final.evaluations == problem.graph.count_topological_orders()
    assert list(ALGORITHMS["greedy"].run(problem, {}, seed=0))[-1].evaluations == 1

    ga_params = {"population": 12, "generations": 10}
    ga_history = list(ALGORITHMS["ga"].run(problem, ga_params, seed=3))
    aco_params = {"ants": 6, "iterations": 8}
    aco_history = list(ALGORITHMS["aco"].run(problem, aco_params, seed=3))
    for history, upper in ((ga_history, 12 * 11), (aco_history, 6 * 8)):
        counts = [p.evaluations for p in history]
        assert counts == sorted(counts)  # hiç azalmaz
        assert 0 < counts[-1] <= upper  # farklı sıralar: bütçeyi aşamaz


def test_presentation_budget_is_smaller_and_valid():
    for name in ("ga", "aco"):
        spec = ALGORITHMS[name]
        small = {p.name: p.presentation for p in spec.params if p.presentation is not None}
        assert small, name
        resolved = resolve_params(small, spec.params, name)  # aralık içinde olmalı
        for p in spec.params:
            if p.presentation is not None:
                assert resolved[p.name] < p.default
