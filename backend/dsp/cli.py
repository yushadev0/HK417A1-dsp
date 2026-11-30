"""Komut satırı: sunum öncesi hazır sonuç üretmek ve modeli incelemek için.

Örnekler::

    uv run python -m dsp.cli info
    uv run python -m dsp.cli run --algo brute
    uv run python -m dsp.cli run --algo brute --mode disassembly --out ../sonuc.json
"""

from __future__ import annotations

import argparse
import json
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

RESULT_FORMAT = "mpt76-dsp/result@1"

_PHASE_LABEL = {"disassembly": "Sökme", "assembly": "Takma"}


def main(argv: Sequence[str] | None = None) -> int:
    _utf8_stdout()
    args = _parser().parse_args(argv)
    try:
        if args.command == "info":
            return _info(args)
        return _run(args)
    except (AlgorithmError, ModelError, ValueError) as exc:
        print(f"Hata: {exc}", file=sys.stderr)
        return 2


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="dsp", description="MPT-76 sökme/takma optimizasyonu")
    sub = parser.add_subparsers(dest="command", required=True)

    info = sub.add_parser("info", help="Modeli ve geçerli sıra sayısını gösterir")
    info.add_argument("--model", type=Path, default=DEFAULT_MODEL_PATH, help="YAML model yolu")

    run = sub.add_parser("run", help="Bir algoritmayı çalıştırır")
    run.add_argument("--algo", required=True, choices=sorted(ALGORITHMS), help="Algoritma")
    run.add_argument("--label", help="Sonuç etiketi (varsayılan: algoritma adı)")
    run.add_argument("--seed", type=int, default=42, help="Rastgelelik tohumu (varsayılan 42)")
    run.add_argument("--mode", choices=MODES, default="disassembly+assembly")
    run.add_argument("--constraints", choices=CONSTRAINTS, default="precedence")
    run.add_argument("--violation-penalty", type=float, default=0.0)
    run.add_argument("--include-body", action="store_true")
    run.add_argument(
        "--param",
        action="append",
        default=[],
        metavar="AD=DEĞER",
        help="Algoritma parametresi (tekrarlanabilir), ör. --param max_sequences=200000",
    )
    run.add_argument("--model", type=Path, default=DEFAULT_MODEL_PATH, help="YAML model yolu")
    run.add_argument("--out", type=Path, help="Sonucu bu JSON dosyasına yaz")
    run.add_argument("--quiet", action="store_true", help="Yalnızca özet yaz")
    return parser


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
    model = load_model(args.model)
    problem = Problem.build(
        model,
        mode=args.mode,
        constraints=args.constraints,
        violation_penalty=args.violation_penalty,
        include_body=args.include_body,
    )
    params = dict(_parse_param(p) for p in args.param)
    label = args.label or args.algo

    started = time.perf_counter()
    history: list[Progress] = list(ALGORITHMS[args.algo](problem, params, args.seed))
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
        "elapsed_s": round(elapsed, 4),
        "breakdown": [{**asdict(step), "total": step.total} for step in result.steps],
        "history": [
            {"iteration": p.iteration, "best_cost": p.best_cost, "violations": p.violations}
            for p in history
        ],
    }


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
