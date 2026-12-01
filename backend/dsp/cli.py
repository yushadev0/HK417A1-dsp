"""Komut satırı: sunum öncesi hazır sonuç üretmek ve modeli incelemek için.

Örnekler::

    uv run python -m dsp.cli info
    uv run python -m dsp.cli run --algo brute
    uv run python -m dsp.cli run --algo brute --mode disassembly --out ../sonuc.json
    uv run python -m dsp.cli run --algo ga --label ga_elitizmsiz --param elite_count=0
    uv run python -m dsp.cli compare --seed 42
    uv run python -m dsp.cli watch <run_id>        # API'de çalışan bir işi canlı izle
    uv run python -m dsp.cli export                 # çevrimdışı model/algoritma kopyası
    uv run python -m dsp.cli scenario varsayilan --title "Tüm algoritmalar" \
        --title-en "All algorithms"
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import time
from collections.abc import Sequence
from dataclasses import asdict
from pathlib import Path
from typing import Any

from dsp.algorithms import ALGORITHMS, AlgorithmError, Progress
from dsp.core.cost import CostResult, evaluate
from dsp.core.model import DEFAULT_MODEL_PATH, ModelError, load_model
from dsp.core.problem import CONSTRAINTS, MODES, Problem

RESULT_FORMAT = "hk417a1-dsp/result@1"
BUDGETS = ("sunum", "varsayilan")
SCENARIO_DIR = Path(__file__).resolve().parents[2] / "frontend" / "public" / "scenarios"
_SCENARIO_ID = re.compile(r"^[a-z0-9][a-z0-9_-]*$")

# Karşılaştırmada koşturulan dizilim: (etiket, algoritma, parametreler). GA'nın iki sürümü
# aynı seed ve aynı popülasyon/nesil sayısıyla çalışır; fark yalnızca elite_count.
COMPARE_LINEUP: tuple[tuple[str, str, dict[str, Any]], ...] = (
    ("brute", "brute", {}),
    ("greedy", "greedy", {}),
    ("ga_elitizmsiz", "ga", {"elite_count": 0}),
    ("ga_elitizmli", "ga", {"elite_count": 3}),
    ("aco", "aco", {}),
)

_PHASE_LABEL = {"disassembly": "Sökme", "assembly": "Takma"}


def main(argv: Sequence[str] | None = None) -> int:
    _utf8_stdout()
    args = _parser().parse_args(argv)
    try:
        if args.command == "info":
            return _info(args)
        if args.command == "compare":
            return _compare(args)
        if args.command == "watch":
            return _watch(args)
        if args.command == "export":
            return _export(args)
        if args.command == "scenario":
            return _scenario(args)
        return _run(args)
    except (AlgorithmError, ModelError, ValueError) as exc:
        print(f"Hata: {exc}", file=sys.stderr)
        return 2


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="dsp", description="HK417A1 sökme/takma optimizasyonu")
    sub = parser.add_subparsers(dest="command", required=True)

    info = sub.add_parser("info", help="Modeli ve geçerli sıra sayısını gösterir")
    info.add_argument("--model", type=Path, default=DEFAULT_MODEL_PATH, help="YAML model yolu")

    run = sub.add_parser("run", help="Bir algoritmayı çalıştırır")
    run.add_argument("--algo", required=True, choices=sorted(ALGORITHMS), help="Algoritma")
    run.add_argument("--label", help="Sonuç etiketi (varsayılan: algoritma adı)")
    _add_problem_args(run)
    run.add_argument(
        "--param",
        action="append",
        default=[],
        metavar="AD=DEĞER",
        help="Algoritma parametresi (tekrarlanabilir), ör. --param max_sequences=200000",
    )
    run.add_argument("--out", type=Path, help="Sonucu bu JSON dosyasına yaz")
    run.add_argument("--quiet", action="store_true", help="Yalnızca özet yaz")

    compare = sub.add_parser(
        "compare", help="Tüm algoritmaları aynı seed ile koşturup optimuma göre karşılaştırır"
    )
    _add_problem_args(compare)
    _add_budget_arg(compare)

    watch = sub.add_parser("watch", help="API'de çalışan bir işin akışını canlı izler")
    watch.add_argument("run_id", help="POST /runs yanıtındaki run_id")
    watch.add_argument(
        "--url", default="ws://127.0.0.1:8000", help="Backend adresi (varsayılan yerel 8000)"
    )

    export = sub.add_parser(
        "export", help="Çevrimdışı mod için /model ve /algorithms kopyalarını yazar"
    )
    export.add_argument("--model", type=Path, default=DEFAULT_MODEL_PATH, help="YAML model yolu")
    export.add_argument("--out-dir", type=Path, default=SCENARIO_DIR)

    scenario = sub.add_parser(
        "scenario", help="Tüm algoritmaları koşturup hazır senaryo dosyası yazar"
    )
    scenario.add_argument("id", help="Senaryo kimliği (dosya adı), ör. varsayilan")
    scenario.add_argument("--title", required=True, help="Arayüzde görünen başlık")
    scenario.add_argument("--description", default="")
    scenario.add_argument("--title-en", default="", help="İngilizce başlık")
    scenario.add_argument("--description-en", default="", help="İngilizce açıklama")
    _add_problem_args(scenario)
    _add_budget_arg(scenario)
    scenario.add_argument("--out-dir", type=Path, default=SCENARIO_DIR)
    return parser


def _add_problem_args(p: argparse.ArgumentParser) -> None:
    p.add_argument("--seed", type=int, default=42, help="Rastgelelik tohumu (varsayılan 42)")
    p.add_argument("--mode", choices=MODES, default="disassembly+assembly")
    p.add_argument("--constraints", choices=CONSTRAINTS, default="precedence")
    p.add_argument("--violation-penalty", type=float, default=0.0)
    p.add_argument("--include-body", action="store_true")
    p.add_argument("--model", type=Path, default=DEFAULT_MODEL_PATH, help="YAML model yolu")


def _add_budget_arg(p: argparse.ArgumentParser) -> None:
    p.add_argument(
        "--budget",
        choices=BUDGETS,
        default="sunum",
        help="sunum: parametre şemasındaki küçük sunum değerleri; varsayilan: tam bütçe",
    )


def lineup_params(algo: str, params: dict[str, Any], budget: str) -> dict[str, Any]:
    """Karşılaştırma dizilimindeki bir koşunun parametreleri (bütçeye göre)."""
    if budget != "sunum":
        return dict(params)
    spec = ALGORITHMS[algo]
    small = {p.name: p.presentation for p in spec.params if p.presentation is not None}
    return {**small, **params}


def _build_problem(args: argparse.Namespace) -> Problem:
    return Problem.build(
        load_model(args.model),
        mode=args.mode,
        constraints=args.constraints,
        violation_penalty=args.violation_penalty,
        include_body=args.include_body,
    )


def _info(args: argparse.Namespace) -> int:
    model = load_model(args.model)
    problem = Problem.build(model)
    print(f"Model: {model.name}  ({len(problem.part_ids)} sökme işlemi)")
    print(f"Varsayım: {model.assumption}\n")
    for part in problem.parts:
        after = ", ".join(part.after) or "—"
        print(f"  {part.id:<16} {part.branch or '—':<2}  önce: {after}")
    count = problem.graph.count_topological_orders()
    print(f"\nGeçerli sıra sayısı: {_thousands(count)}")
    return 0


def _run(args: argparse.Namespace) -> int:
    problem = _build_problem(args)
    params = dict(_parse_param(p) for p in args.param)
    label = args.label or args.algo

    started = time.perf_counter()
    history: list[Progress] = list(ALGORITHMS[args.algo].run(problem, params, args.seed))
    elapsed = time.perf_counter() - started
    if not history:
        raise AlgorithmError("Algoritma hiç sonuç üretmedi")

    final = history[-1]
    result = evaluate(problem, final.best_sequence)
    payload = _result_payload(args, label, params, problem, final, result, history, elapsed)

    if not args.quiet:
        _print_breakdown(problem, result)
    print(
        f"\n{label}: en iyi maliyet {_seconds(result.total)}, ihlal {result.violations}, "
        f"{_thousands(final.iteration)} iterasyon, {_seconds(elapsed, 2)} hesaplama"
    )
    print("Sıra: " + " → ".join(final.best_sequence))

    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        print(f"Yazıldı: {args.out}")
    return 0


def _result_payload(
    args: argparse.Namespace,
    label: str,
    params: dict[str, Any],
    problem: Problem,
    final: Progress,
    result: CostResult,
    history: list[Progress],
    elapsed: float,
) -> dict[str, Any]:
    return {
        "format": RESULT_FORMAT,
        "algorithm": args.algo,
        "label": label,
        "seed": args.seed,
        "params": params,
        "mode": problem.mode,
        "constraints": problem.constraints,
        "violation_penalty": problem.violation_penalty,
        "include_body": problem.include_body,
        "assumption": problem.model.assumption,
        "best_sequence": list(final.best_sequence),
        "best_cost": result.total,
        "violations": result.violations,
        "iterations": final.iteration,
        "evaluations": final.evaluations,
        "elapsed_s": round(elapsed, 4),
        "breakdown": [{**asdict(step), "total": step.total} for step in result.steps],
        "history": [
            {
                "iteration": p.iteration,
                "best_cost": p.best_cost,
                "violations": p.violations,
                "current_cost": p.current_cost,
                "evaluations": p.evaluations,
            }
            for p in history
        ],
    }


def _compare(args: argparse.Namespace) -> int:
    problem = _build_problem(args)
    rows: list[tuple[str, Progress | None, float, str]] = []
    for label, algo, params in COMPARE_LINEUP:
        started = time.perf_counter()
        try:
            run_params = lineup_params(algo, params, args.budget)
            final = list(ALGORITHMS[algo].run(problem, run_params, args.seed))[-1]
        except AlgorithmError as exc:
            rows.append((label, None, 0.0, str(exc)))
            continue
        rows.append((label, final, time.perf_counter() - started, ""))

    optimum = next((r[1].best_cost for r in rows if r[0] == "brute" and r[1] is not None), None)
    print(
        f"Seed {args.seed}, bütçe {args.budget}, mod {problem.mode}, kısıt {problem.constraints}"
        + (
            f", ihlal cezası {_seconds(problem.violation_penalty)}"
            if problem.constraints == "none"
            else ""
        )
    )
    print(f"{'Algoritma':<15} {'En iyi':>10} {'İhlal':>6} {'Fark':>8} {'Denenen':>9} {'Süre':>9}")
    for label, final, elapsed, note in rows:
        if final is None:
            print(f"{label:<15} {'—':>10} {'—':>6} {'—':>8} {'—':>9} {'—':>9}  ({note})")
            continue
        gap = "—" if optimum is None else _percent(final.best_cost / optimum - 1)
        print(
            f"{label:<15} {_seconds(final.best_cost):>10} {final.violations:>6} {gap:>8} "
            f"{_thousands(final.evaluations):>9} {_seconds(elapsed, 2):>9}"
        )
    return 0


def _watch(args: argparse.Namespace) -> int:
    from websockets.exceptions import WebSocketException
    from websockets.sync.client import connect

    url = f"{args.url.rstrip('/')}/runs/{args.run_id}/stream"
    exit_code = 0
    try:
        with connect(url) as ws:
            for raw in ws:
                message = json.loads(raw)
                kind = message["type"]
                if kind == "progress":
                    print(
                        f"[{message['label']}] iterasyon {_thousands(message['iteration'])}: "
                        f"en iyi {_seconds(message['best_cost'])}, "
                        f"bu iterasyon {_seconds(message['current_cost'])}, "
                        f"ihlal {message['violations']}"
                    )
                elif kind == "done":
                    result = message["result"]
                    print(
                        f"[{message['label']}] BİTTİ: {_seconds(result['best_cost'])}, ihlal "
                        f"{result['violations']}, {_thousands(result['iterations'])} iterasyon, "
                        f"{_thousands(result['evaluations'])} sıra denendi, "
                        f"{_seconds(result['elapsed_s'], 2)} hesaplama"
                    )
                else:
                    label = f"[{message['label']}] " if message.get("label") else ""
                    print(f"{label}HATA ({message['code']}): {message['message']}")
                    exit_code = 1
    except (OSError, WebSocketException) as exc:
        print(f"Hata: {url} adresine bağlanılamadı ({exc})", file=sys.stderr)
        return 2
    return exit_code


def _export(args: argparse.Namespace) -> int:
    from dsp.api.views import algorithms_out, model_out

    model = load_model(args.model)
    out_dir: Path = args.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)
    _write_json(out_dir / "model.json", model_out(model).model_dump(mode="json"))
    _write_json(out_dir / "algorithms.json", [a.model_dump(mode="json") for a in algorithms_out()])
    print(f"Yazıldı: {out_dir / 'model.json'}, {out_dir / 'algorithms.json'}")
    return 0


def _scenario(args: argparse.Namespace) -> int:
    from dsp.api.jobs import Run, build_problem
    from dsp.api.schemas import (
        AlgorithmRun,
        RunRequest,
        Scenario,
        ScenarioIndex,
        ScenarioIndexEntry,
    )

    if not _SCENARIO_ID.match(args.id):
        raise ValueError("Senaryo kimliği küçük harf, rakam, '-' ve '_' içermeli")
    lineup = [
        AlgorithmRun(name=algo, label=label, params=lineup_params(algo, params, args.budget))
        for label, algo, params in COMPARE_LINEUP
        if not (algo == "brute" and args.constraints == "none")
    ]
    request = RunRequest(
        algorithms=lineup,
        seed=args.seed,
        mode=args.mode,
        constraints=args.constraints,
        violation_penalty=args.violation_penalty,
        include_body=args.include_body,
    )
    run = Run(args.id, request, build_problem(load_model(args.model), request))
    run.start()
    run.join()
    state = run.state()
    if state.status != "done":
        raise AlgorithmError(f"Senaryo tamamlanamadı: {state.error or state.status}")

    out_dir: Path = args.out_dir
    out_dir.mkdir(parents=True, exist_ok=True)
    texts = {
        "title": args.title,
        "description": args.description,
        "title_en": args.title_en,
        "description_en": args.description_en,
    }
    scenario = Scenario(id=args.id, **texts, state=state)
    _write_json(out_dir / f"{args.id}.json", scenario.model_dump(mode="json"))

    index_path = out_dir / "index.json"
    index = (
        ScenarioIndex.model_validate_json(index_path.read_text(encoding="utf-8"))
        if index_path.exists()
        else ScenarioIndex(scenarios=[])
    )
    entry = ScenarioIndexEntry(id=args.id, **texts, file=f"{args.id}.json")
    others = [e for e in index.scenarios if e.id != args.id]
    position = next((i for i, e in enumerate(index.scenarios) if e.id == args.id), len(others))
    others.insert(position, entry)
    _write_json(index_path, ScenarioIndex(scenarios=others).model_dump(mode="json"))

    for label in state.labels:
        result = label.result
        assert result is not None
        print(f"  {label.label:<15} {_seconds(result.best_cost):>10}  ihlal {result.violations}")
    print(f"Yazıldı: {out_dir / (args.id + '.json')}")
    return 0


def _write_json(path: Path, data: object) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def _percent(ratio: float) -> str:
    return "%" + f"{ratio * 100:.1f}".replace(".", ",")


def _print_breakdown(problem: Problem, result: CostResult) -> None:
    names = {p.id: p.name for p in problem.parts}
    print(f"{'#':>3}  {'Faz':<6} {'Parça':<22} {'Süre':>9} {'Ceza':>9} {'Toplam':>9}")
    for i, step in enumerate(result.steps, start=1):
        penalty = step.total - step.base_time
        mark = "  ✗ ihlal" if step.violated else ""
        print(
            f"{i:>3}  {_PHASE_LABEL[step.phase]:<6} {names[step.part]:<22} "
            f"{_seconds(step.base_time):>9} {_seconds(penalty):>9} {_seconds(step.total):>9}{mark}"
        )


def _parse_param(raw: str) -> tuple[str, Any]:
    key, sep, value = raw.partition("=")
    if not sep or not key:
        raise ValueError(f"Parametre AD=DEĞER biçiminde olmalı: {raw!r}")
    for cast in (int, float):
        try:
            return key, cast(value)
        except ValueError:
            continue
    return key, value


def _seconds(value: float, decimals: int = 1) -> str:
    return f"{value:.{decimals}f}".replace(".", ",") + " sn"


def _thousands(n: int) -> str:
    return f"{n:,}".replace(",", ".")


def _utf8_stdout() -> None:
    for stream in (sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)
        if reconfigure is not None:
            reconfigure(encoding="utf-8")


if __name__ == "__main__":
    raise SystemExit(main())
