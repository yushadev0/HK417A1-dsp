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
