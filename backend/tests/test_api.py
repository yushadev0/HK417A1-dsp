from __future__ import annotations

import asyncio
import itertools
import time

import pytest
from fastapi.testclient import TestClient
from pydantic import TypeAdapter

from dsp.algorithms import ALGORITHMS
from dsp.algorithms.base import AlgorithmSpec, Progress
from dsp.api import jobs as jobs_module
from dsp.api.main import create_app
from dsp.api.schemas import StreamMessage
from dsp.api.stream import INTERVAL_S, pump
from dsp.core.problem import Problem

STREAM = TypeAdapter(StreamMessage)
SMALL_GA = {"population": 20, "generations": 15}
SMALL_RUN = {
    "algorithms": [
        {"name": "greedy"},
        {"name": "ga", "label": "ga_elitizmsiz", "params": {**SMALL_GA, "elite_count": 0}},
        {"name": "ga", "label": "ga_elitizmli", "params": SMALL_GA},
        {"name": "aco", "params": {"ants": 8, "iterations": 10}},
    ],
    "seed": 42,
}


@pytest.fixture
def client():
    with TestClient(create_app()) as c:
        yield c


def start(client, body):
    response = client.post("/runs", json=body)
    assert response.status_code == 202, response.text
    return response.json()


def collect(client, run_id):
    """Akışı sonuna kadar okur; her mesajı şemaya göre doğrular."""
    messages = []
    with client.websocket_connect(f"/runs/{run_id}/stream") as ws:
        while True:
            try:
                raw = ws.receive_json()
            except Exception:  # bağlantı sunucu tarafından kapatıldı
                break
            STREAM.validate_python(raw)
            messages.append(raw)
    return messages


def wait_finished(client, run_id, timeout=30.0):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        state = client.get(f"/runs/{run_id}").json()
        if state["status"] != "running":
            return state
        time.sleep(0.05)
    raise AssertionError("çalışma zamanında bitmedi")


# --- okuma uçları ----------------------------------------------------------------------


def test_health(client):
    assert client.get("/health").json() == {"status": "ok", "version": "0.1.0"}


def test_model(client, model):
    data = client.get("/model").json()
    assert [p["id"] for p in data["parts"]] == list(model.ids)
    assert data["valid_sequence_count"] == 138_600
    assert "resmi" in data["assumption"]
    assert ["sarjor", "arka_pim"] in data["edges"]
    govde = next(p for p in data["parts"] if p["id"] == "govde")
    assert govde["body"] is True


def test_algorithms_schema(client):
    data = {a["name"]: a for a in client.get("/algorithms").json()}
    assert set(data) == set(ALGORITHMS)
    ga_params = {p["name"]: p for p in data["ga"]["params"]}
    assert ga_params["elite_count"]["default"] == 3
    assert ga_params["population"]["presentation"] == 20  # sunum bütçesi şemadan gelir
    assert (ga_params["elite_count"]["minimum"], ga_params["elite_count"]["maximum"]) == (0, 10)
    assert all(p["label"] for a in data.values() for p in a["params"])


def test_openapi_includes_stream_messages(client):
    schema = client.get("/openapi.json").json()
    names = set(schema["components"]["schemas"])
    assert {"StreamMessage", "ProgressMessage", "DoneMessage", "ErrorMessage"} <= names
    assert {"/runs", "/runs/{run_id}", "/evaluate", "/model", "/algorithms"} <= set(schema["paths"])


# --- çalışma yaşam döngüsü ----------------------------------------------------------------


def test_run_streams_progress_and_done_for_every_label(client):
    created = start(client, SMALL_RUN)
    assert created["labels"] == ["greedy", "ga_elitizmsiz", "ga_elitizmli", "aco"]
    messages = collect(client, created["run_id"])

    assert {m["type"] for m in messages} <= {"progress", "done"}
    done = {m["label"]: m for m in messages if m["type"] == "done"}
    assert set(done) == set(created["labels"])
    for label, message in done.items():
        # Her etiket için done son mesajdır.
        last = [m for m in messages if m["label"] == label][-1]
        assert last is message
        result = message["result"]
        assert result["violations"] == 0
        assert result["evaluations"] >= 1
        assert len(result["breakdown"]) == 26
        assert result["history"][-1]["best_cost"] == result["best_cost"]
    assert all("label" in m for m in messages if m["type"] == "progress")


def test_api_matches_direct_run_for_same_seed(client, model):
    """Tekrarlanabilirlik: API ve doğrudan çağrı aynı seed'le aynı sonucu verir."""
    created = start(client, SMALL_RUN)
    state = wait_finished(client, created["run_id"])
    problem = Problem.build(model)
    for item, label_state in zip(SMALL_RUN["algorithms"], state["labels"], strict=True):
        direct = list(ALGORITHMS[item["name"]].run(problem, item.get("params", {}), 42))[-1]
        assert label_state["result"]["best_sequence"] == list(direct.best_sequence)
        assert label_state["result"]["best_cost"] == direct.best_cost
        history = label_state["result"]["history"]
        assert len(history) == direct.iteration + (1 if item["name"] == "ga" else 0)


def test_run_state_after_finish(client):
    created = start(client, SMALL_RUN)
    state = wait_finished(client, created["run_id"])
    assert state["status"] == "done"
    assert state["seed"] == 42
    assert state["settings"]["constraints"] == "precedence"
    assert all(lbl["status"] == "done" and lbl["result"] for lbl in state["labels"])
    ga = next(lbl for lbl in state["labels"] if lbl["label"] == "ga_elitizmsiz")
    assert ga["params"]["elite_count"] == 0


def test_late_subscriber_gets_done_messages(client):
    created = start(client, SMALL_RUN)
    wait_finished(client, created["run_id"])
    messages = collect(client, created["run_id"])
    assert sorted(m["label"] for m in messages if m["type"] == "done") == sorted(created["labels"])


def test_cancel(client):
    body = {"algorithms": [{"name": "ga", "params": {"generations": 10_000}}], "seed": 1}
    created = start(client, body)
    state = client.delete(f"/runs/{created['run_id']}").json()
    assert state["status"] == "cancelled"
    assert state["labels"][0]["status"] == "cancelled"
    messages = collect(client, created["run_id"])
    assert messages[-1]["type"] == "error"
    assert messages[-1]["code"] == "cancelled"


def test_unconstrained_run_reports_violations(client):
    body = {
        "algorithms": [{"name": "greedy"}],
        "constraints": "none",
        "violation_penalty": 0,
        "include_body": True,
    }
    state = wait_finished(client, start(client, body)["run_id"])
    result = state["labels"][0]["result"]
    assert "govde" in result["best_sequence"]
    assert result["violations"] > 0
    assert any(step["violated"] for step in result["breakdown"])


def test_cost_overrides_apply(client):
    body = {
        "algorithms": [{"name": "greedy"}],
        "mode": "disassembly",
        "cost_overrides": {"parts": {"sarjor": {"disassembly": 100.0}}},
    }
    result = wait_finished(client, start(client, body)["run_id"])["labels"][0]["result"]
    assert result["breakdown"][0]["part"] == "sarjor"
    assert result["breakdown"][0]["base_time"] == 100.0


def test_failing_algorithm_is_reported_not_crashing(client, monkeypatch):
    def exploding(problem, params, seed):
        def gen():
            yield Progress(1, problem.part_ids, 1.0, 0, 1.0)
            raise RuntimeError("bilerek")

        return gen()

    spec = AlgorithmSpec("patlak", "Patlak", "test", (), exploding)
    monkeypatch.setitem(ALGORITHMS, "patlak", spec)
    created = start(client, {"algorithms": [{"name": "patlak"}, {"name": "greedy"}]})
    messages = collect(client, created["run_id"])
    errors = [m for m in messages if m["type"] == "error"]
    assert errors and errors[0]["label"] == "patlak" and "bilerek" in errors[0]["message"]
    assert any(m["type"] == "done" and m["label"] == "greedy" for m in messages)
    assert client.get(f"/runs/{created['run_id']}").json()["status"] == "error"


def test_too_many_runs(client, monkeypatch):
    monkeypatch.setattr(jobs_module, "MAX_ACTIVE_RUNS", 1)
    first = start(client, {"algorithms": [{"name": "ga", "params": {"generations": 10_000}}]})
    try:
        response = client.post("/runs", json={"algorithms": [{"name": "greedy"}]})
        assert response.status_code == 429
        assert "en fazla" in response.json()["detail"]
    finally:
        client.delete(f"/runs/{first['run_id']}")


# --- hatalı istekler ----------------------------------------------------------------------


@pytest.mark.parametrize(
    ("body", "message"),
    [
        ({"algorithms": [{"name": "tavlama"}]}, "Bilinmeyen algoritma"),
        ({"algorithms": [{"name": "ga"}, {"name": "ga"}]}, "benzersiz"),
        ({"algorithms": [{"name": "ga", "params": {"elite_count": 99}}]}, "aralığında"),
        ({"algorithms": [{"name": "brute"}], "constraints": "none"}, "kısıtsız"),
        ({"algorithms": [{"name": "greedy"}], "include_body": True}, "include_body"),
        (
            {"algorithms": [{"name": "greedy"}], "cost_overrides": {"parts": {"x": {}}}},
            "bilinmeyen parça",
        ),
    ],
)
def test_invalid_runs_rejected_with_message(client, body, message):
    response = client.post("/runs", json=body)
    assert response.status_code == 422
    assert message in response.json()["detail"]


@pytest.mark.parametrize(
    "body",
    [
        {"algorithms": []},
        {"algorithms": [{"name": "greedy"}], "mode": "yarim"},
        {"algorithms": [{"name": "greedy"}], "violation_penalty": -1},
        {"algorithms": [{"name": "greedy"}], "seed": -5},
        {"algorithms": [{"name": "greedy"}], "fazla_alan": 1},
    ],
)
def test_schema_validation(client, body):
    assert client.post("/runs", json=body).status_code == 422


def test_unknown_run(client):
    assert client.get("/runs/yok").status_code == 404
    assert client.delete("/runs/yok").status_code == 404
    messages = collect(client, "yok")
    assert messages == [
        {"type": "error", "label": None, "code": "not_found", "message": "Çalışma bulunamadı: yok"}
    ]


# --- değerlendirme ------------------------------------------------------------------------


def test_evaluate(client, model):
    problem = Problem.build(model)
    order = list(next(problem.graph.iter_topological_orders()))
    data = client.post("/evaluate", json={"sequence": order}).json()
    assert data["valid"] is True
    assert len(data["steps"]) == 26
    assert data["total"] == pytest.approx(sum(s["total"] for s in data["steps"]))

    swapped = [order[1], order[0], *order[2:]]
    free = {"sequence": swapped, "constraints": "none", "violation_penalty": 10}
    data = client.post("/evaluate", json=free).json()
    assert data["valid"] is False
    assert data["violations"] >= 1


def test_evaluate_rejects_bad_sequence(client):
    response = client.post("/evaluate", json={"sequence": ["sarjor"]})
    assert response.status_code == 422
    assert "eksik" in response.json()["detail"]


# --- akış hız sınırı ----------------------------------------------------------------------


def test_pump_respects_rate_limit_and_coalesces(model):
    manager = jobs_module.JobManager(model)
    request = jobs_module.RunRequest.model_validate(SMALL_RUN)
    run = manager.create(request)
    run.join(timeout=30)

    stamps: list[float] = []
    messages: list[dict] = []

    async def send(message):
        stamps.append(time.perf_counter())
        messages.append(message)

    asyncio.run(pump(run, send))
    gaps = [b - a for a, b in itertools.pairwise(stamps)]
    assert min(gaps) >= INTERVAL_S * 0.9  # saniyede ~20 mesajdan fazla değil
    # Bitmiş çalışmaya bağlanan, birleştirilmiş tek done mesajı alır (ilerleme seli değil).
    assert [m["type"] for m in messages] == ["done"] * len(SMALL_RUN["algorithms"])


def test_english_texts_are_defined(client):
    """İki dilli arayüz: kullanıcıya görünen her metnin ayrı bir İngilizcesi olmalı."""
    model = client.get("/model").json()
    for item in [*model["parts"], *model["hinges"]]:
        assert item["name_en"] and item["name_en"] != item["name"], item[
            "id" if "id" in item else "node"
        ]
    assert set(model["branches_en"]) == set(model["branches"])
    assert model["assumption_en"] != model["assumption"]
    for algo in client.get("/algorithms").json():
        assert algo["label_en"] and algo["description_en"] != algo["description"], algo["name"]
        for p in algo["params"]:
            assert p["label_en"] != p["label"] or p["label"].isascii(), (algo["name"], p["name"])
            if p["description"]:
                assert p["description_en"] != p["description"], (algo["name"], p["name"])
