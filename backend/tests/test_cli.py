from __future__ import annotations

import json

from dsp.cli import RESULT_FORMAT, main
from dsp.core.graph import PrecedenceGraph


def test_info(capsys):
    assert main(["info"]) == 0
    out = capsys.readouterr().out
    assert "138.600" in out
    assert "resmi" in out  # varsayım notu görünür


def test_run_brute_writes_json(tmp_path, capsys, model):
    out_file = tmp_path / "sonuc" / "brute.json"
    code = main(["run", "--algo", "brute", "--mode", "disassembly", "--out", str(out_file)])
    assert code == 0

    data = json.loads(out_file.read_text(encoding="utf-8"))
    assert data["format"] == RESULT_FORMAT
    assert data["algorithm"] == data["label"] == "brute"
    assert data["violations"] == 0
    assert PrecedenceGraph.from_model(model).is_valid(data["best_sequence"])
    assert len(data["breakdown"]) == 13
    assert sum(s["total"] for s in data["breakdown"]) == data["best_cost"]
    assert data["history"][-1]["best_cost"] == data["best_cost"]
    assert "resmi" in data["assumption"]

    stdout = capsys.readouterr().out
    assert "en iyi maliyet" in stdout
    assert " sn" in stdout


def test_run_refusal_exits_with_error(capsys):
    assert main(["run", "--algo", "brute", "--constraints", "none"]) == 2
    assert "kısıtsız" in capsys.readouterr().err


def test_bad_param_format(capsys):
    assert main(["run", "--algo", "brute", "--param", "max_sequences"]) == 2
    assert "AD=DEĞER" in capsys.readouterr().err


def test_compare_lists_all_algorithms_with_gap(capsys):
    assert main(["compare", "--seed", "42"]) == 0
    out = capsys.readouterr().out
    for label in ("brute", "greedy", "ga_elitizmsiz", "ga_elitizmli", "aco"):
        assert label in out
    assert "%0,0" in out  # brute'un kendisiyle farkı


def test_compare_unconstrained_reports_brute_refusal(capsys):
    args = ["compare", "--constraints", "none", "--violation-penalty", "50"]
    assert main(args) == 0
    assert "kısıtsız modda çalışmaz" in capsys.readouterr().out


def test_run_ga_with_label(tmp_path):
    out_file = tmp_path / "ga.json"
    args = ["run", "--algo", "ga", "--label", "ga_elitizmsiz", "--param", "elite_count=0"]
    assert main([*args, "--param", "generations=20", "--out", str(out_file), "--quiet"]) == 0
    data = json.loads(out_file.read_text(encoding="utf-8"))
    assert data["label"] == "ga_elitizmsiz"
    assert data["params"] == {"elite_count": 0, "generations": 20}
    assert len(data["history"]) == 21  # 0. nesil + 20 nesil
    assert {"current_cost", "best_cost"} <= set(data["history"][0])


def test_export_writes_model_and_algorithms(tmp_path):
    assert main(["export", "--out-dir", str(tmp_path)]) == 0
    model = json.loads((tmp_path / "model.json").read_text(encoding="utf-8"))
    algorithms = json.loads((tmp_path / "algorithms.json").read_text(encoding="utf-8"))
    assert model["name"] == "HK417A1"
    assert "resmi" in model["assumption"]
    assert {a["name"] for a in algorithms} == {"brute", "greedy", "ga", "aco"}


def test_scenario_writes_run_state_and_index(tmp_path):
    from dsp.api.schemas import Scenario, ScenarioIndex

    args = ["scenario", "deney", "--title", "Kısıtsız deney", "--constraints", "none"]
    assert main([*args, "--violation-penalty", "5", "--out-dir", str(tmp_path)]) == 0
    scenario = Scenario.model_validate_json((tmp_path / "deney.json").read_text(encoding="utf-8"))
    assert scenario.state.status == "done"
    assert scenario.state.settings.constraints == "none"
    labels = [lbl.label for lbl in scenario.state.labels]
    assert "brute" not in labels  # kısıtsız modda brute-force atlanır
    assert all(lbl.result and lbl.result.history for lbl in scenario.state.labels)

    assert main(["scenario", "ikinci", "--title", "İkinci", "--out-dir", str(tmp_path)]) == 0
    assert main([*args, "--out-dir", str(tmp_path)]) == 0  # yeniden yazma sırayı bozmaz
    index = ScenarioIndex.model_validate_json((tmp_path / "index.json").read_text("utf-8"))
    assert [e.id for e in index.scenarios] == ["deney", "ikinci"]


def test_scenario_rejects_bad_id(tmp_path):
    assert main(["scenario", "Kötü Ad", "--title", "x", "--out-dir", str(tmp_path)]) == 2


def test_budget_lineup_params():
    from dsp.cli import lineup_params

    small = lineup_params("ga", {"elite_count": 0}, "sunum")
    assert small["population"] < 60 and small["generations"] < 200
    assert small["elite_count"] == 0  # dizilimdeki sabit değer korunur
    assert lineup_params("ga", {"elite_count": 3}, "varsayilan") == {"elite_count": 3}
    assert lineup_params("brute", {}, "sunum") == {}


def test_compare_shows_evaluations(capsys):
    assert main(["compare", "--budget", "sunum"]) == 0
    out = capsys.readouterr().out
    assert "Denenen" in out
    assert "138.600" in out  # brute-force tüm geçerli sıraları dener
