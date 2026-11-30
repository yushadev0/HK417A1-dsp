"""`data/hk417a1.yaml` dosyasını yükler ve doğrular.

Parça listesi, öncelikler ve maliyet parametreleri yalnızca YAML'dan gelir; burada hiçbir
parça kimliği elle yazılmaz.
"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any

import yaml

DEFAULT_MODEL_PATH = Path(__file__).resolve().parents[2] / "data" / "hk417a1.yaml"

_ID_PATTERN = re.compile(r"^[a-z][a-z0-9_]*$")
_UNIT_TOLERANCE = 1e-3


class ModelError(ValueError):
    """YAML modeli şemaya veya kurallara uymuyor."""


@dataclass(frozen=True, slots=True)
class Part:
    id: str
    name: str
    branch: str | None
    after: tuple[str, ...]
    disassembly_time: float
    assembly_time: float
    tool: str
    orientation: str
    direction: tuple[float, float, float]
    distance: float
    body: bool = False


@dataclass(frozen=True, slots=True)
class Penalties:
    tool_change: float
    orientation_change: float
    branch_switch: float


@dataclass(frozen=True, slots=True)
class Model:
    name: str
    assumption: str
    branches: Mapping[str, str]
    tools: tuple[str, ...]
    orientations: tuple[str, ...]
    penalties: Penalties
    parts: tuple[Part, ...]

    def part(self, part_id: str) -> Part:
        for part in self.parts:
            if part.id == part_id:
                return part
        raise KeyError(part_id)

    @property
    def ids(self) -> tuple[str, ...]:
        return tuple(p.id for p in self.parts)


def load_model(path: Path | str = DEFAULT_MODEL_PATH) -> Model:
    """YAML dosyasını okuyup doğrulanmış bir `Model` döner."""
    with Path(path).open(encoding="utf-8") as f:
        data = yaml.safe_load(f)
    return parse_model(data)


def parse_model(data: Any) -> Model:  # noqa: ANN401 - ham YAML verisi
    """Ham YAML verisini doğrular ve `Model`e çevirir."""
    root = _mapping(data, "kök")
    meta = _mapping(root.get("meta", {}), "meta")
    branches = _mapping(root.get("branches", {}), "branches")
    tools = tuple(_str_list(root.get("tools"), "tools"))
    orientations = tuple(_str_list(root.get("orientations"), "orientations"))

    pen = _mapping(root.get("penalties"), "penalties")
    penalties = Penalties(
        tool_change=_non_negative(pen.get("tool_change"), "penalties.tool_change"),
        orientation_change=_non_negative(
            pen.get("orientation_change"), "penalties.orientation_change"
        ),
        branch_switch=_non_negative(pen.get("branch_switch"), "penalties.branch_switch"),
    )

    raw_parts = root.get("parts")
    if not isinstance(raw_parts, list) or not raw_parts:
        raise ModelError("'parts' boş olmayan bir liste olmalı")

    parts = tuple(
        _parse_part(raw, i, set(branches), set(tools), set(orientations))
        for i, raw in enumerate(raw_parts)
    )

    ids = [p.id for p in parts]
    duplicates = sorted({i for i in ids if ids.count(i) > 1})
    if duplicates:
        raise ModelError(f"Tekrarlanan parça kimlikleri: {duplicates}")
    known = set(ids)
    for p in parts:
        unknown = [a for a in p.after if a not in known]
        if unknown:
            raise ModelError(f"'{p.id}' bilinmeyen parçalara bağlı: {unknown}")
        if p.id in p.after:
            raise ModelError(f"'{p.id}' kendisine bağlı olamaz")
    bodies = [p.id for p in parts if p.body]
    if len(bodies) > 1:
        raise ModelError(f"En fazla bir gövde parçası olabilir: {bodies}")
    for p in parts:
        if not p.body and any(a in bodies for a in p.after):
            raise ModelError(f"'{p.id}' gövdeye bağlı olamaz; gövde her zaman en son çıkar")

    return Model(
        name=str(meta.get("name", "")),
        assumption=str(meta.get("assumption", "")).strip(),
        branches={str(k): str(v) for k, v in branches.items()},
        tools=tools,
        orientations=orientations,
        penalties=penalties,
        parts=parts,
    )


def apply_overrides(model: Model, overrides: Mapping[str, Any] | None) -> Model:
    """Maliyet parametrelerini geçici olarak değiştirir (YAML dosyasına dokunmaz).

    Biçim::

        {"penalties": {"tool_change": 1.0},
         "parts": {"sarjor": {"disassembly": 2.5, "assembly": 3.0}}}
    """
    if not overrides:
        return model
    unknown_keys = set(overrides) - {"penalties", "parts"}
    if unknown_keys:
        raise ModelError(f"Bilinmeyen cost_overrides anahtarları: {sorted(unknown_keys)}")

    penalties = model.penalties
    pen_over = _mapping(overrides.get("penalties", {}), "cost_overrides.penalties")
    for key, value in pen_over.items():
        if key not in Penalties.__dataclass_fields__:
            raise ModelError(f"Bilinmeyen ceza parametresi: '{key}'")
        penalties = replace(
            penalties, **{key: _non_negative(value, f"cost_overrides.penalties.{key}")}
        )

    parts_over = _mapping(overrides.get("parts", {}), "cost_overrides.parts")
    by_id = {p.id: p for p in model.parts}
    for part_id, fields in parts_over.items():
        if part_id not in by_id:
            raise ModelError(f"cost_overrides: bilinmeyen parça '{part_id}'")
        fields_map = _mapping(fields, f"cost_overrides.parts.{part_id}")
        changes: dict[str, float] = {}
        for key, value in fields_map.items():
            if key not in ("disassembly", "assembly"):
                raise ModelError(f"cost_overrides.parts.{part_id}: bilinmeyen alan '{key}'")
            changes[f"{key}_time"] = _non_negative(value, f"cost_overrides.parts.{part_id}.{key}")
        by_id[part_id] = replace(by_id[part_id], **changes)

    return replace(model, penalties=penalties, parts=tuple(by_id[p.id] for p in model.parts))


# --- yardımcılar -------------------------------------------------------------------------


def _parse_part(
    raw: Any,  # noqa: ANN401
    index: int,
    branches: set[str],
    tools: set[str],
    orientations: set[str],
) -> Part:
    where = f"parts[{index}]"
    d = _mapping(raw, where)
    part_id = d.get("id")
    if not isinstance(part_id, str) or not _ID_PATTERN.match(part_id):
        raise ModelError(f"{where}: kimlik snake_case ve ASCII olmalı, gelen: {part_id!r}")
    where = f"parça '{part_id}'"

    branch = d.get("branch")
    if branch is not None and branch not in branches:
        raise ModelError(f"{where}: bilinmeyen dal {branch!r}")
    tool = d.get("tool")
    if tool not in tools:
        raise ModelError(f"{where}: bilinmeyen alet {tool!r}")
    orientation = d.get("orientation")
    if orientation not in orientations:
        raise ModelError(f"{where}: bilinmeyen yön {orientation!r}")

    time = _mapping(d.get("time"), f"{where}.time")
    direction = d.get("direction")
    if (
        not isinstance(direction, list)
        or len(direction) != 3
        or not all(isinstance(x, int | float) for x in direction)
    ):
        raise ModelError(f"{where}: direction üç sayıdan oluşan bir liste olmalı")
    if abs(math.hypot(*direction) - 1.0) > _UNIT_TOLERANCE:
        raise ModelError(f"{where}: direction birim vektör olmalı, gelen: {direction}")

    return Part(
        id=part_id,
        name=str(d.get("name", part_id)),
        branch=branch,
        after=tuple(_str_list(d.get("after", []), f"{where}.after")),
        disassembly_time=_non_negative(time.get("disassembly"), f"{where}.time.disassembly"),
        assembly_time=_non_negative(time.get("assembly"), f"{where}.time.assembly"),
        tool=str(tool),
        orientation=str(orientation),
        direction=(float(direction[0]), float(direction[1]), float(direction[2])),
        distance=_non_negative(d.get("distance"), f"{where}.distance"),
        body=bool(d.get("body", False)),
    )


def _mapping(value: Any, where: str) -> Mapping[str, Any]:  # noqa: ANN401
    if not isinstance(value, Mapping):
        raise ModelError(f"{where} bir sözlük olmalı")
    return value


def _str_list(value: Any, where: str) -> list[str]:  # noqa: ANN401
    if not isinstance(value, list) or not all(isinstance(x, str) for x in value):
        raise ModelError(f"{where} bir metin listesi olmalı")
    return list(value)


def _non_negative(value: Any, where: str) -> float:  # noqa: ANN401
    if isinstance(value, bool) or not isinstance(value, int | float):
        raise ModelError(f"{where} bir sayı olmalı, gelen: {value!r}")
    if not math.isfinite(value) or value < 0:
        raise ModelError(f"{where} sonlu ve negatif olmayan bir sayı olmalı, gelen: {value}")
    return float(value)
