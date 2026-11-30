from __future__ import annotations

import re

import pytest

from dsp.core.model import ModelError, apply_overrides, parse_model
from tests.conftest import toy_data

EXPECTED_PRECEDENCE = {
    "sarjor": (),
    "arka_pim": ("sarjor",),
    "tampon": ("arka_pim",),
    "tampon_yayi": ("tampon",),
    "kapak_tasiyici": ("arka_pim",),
    "kurma_kolu": ("kapak_tasiyici",),
    "igne_pimi": ("kapak_tasiyici",),
    "igne": ("igne_pimi",),
    "kam_pimi": ("kapak_tasiyici",),
    "kapak": ("kam_pimi",),
    "on_pim": ("arka_pim",),
    "el_kundagi": ("on_pim",),
    "piston": ("el_kundagi",),
}


def test_yaml_matches_guideline_table(model):
    """YAML, proje yönergesindeki 13 parçalık öncelik tablosuyla birebir aynı olmalı."""
    non_body = {p.id: p.after for p in model.parts if not p.body}
    assert non_body == EXPECTED_PRECEDENCE


def test_branches(model):
    branches = {p.id: p.branch for p in model.parts if not p.body}
    assert {k for k, v in branches.items() if v == "A"} == {"tampon", "tampon_yayi"}
    assert {k for k, v in branches.items() if v == "C"} == {"el_kundagi", "piston"}
    assert {k for k, v in branches.items() if v is None} == {"sarjor", "arka_pim", "on_pim"}


def test_ids_are_ascii_snake_case(model):
    for part in model.parts:
        assert re.fullmatch(r"[a-z][a-z0-9_]*", part.id), part.id


def test_single_body_part_depends_on_all_leaves(model):
    bodies = [p for p in model.parts if p.body]
    assert [b.id for b in bodies] == ["govde"]
    assert set(bodies[0].after) == {"tampon_yayi", "kurma_kolu", "igne", "kapak", "piston"}


def test_assumption_note_present(model):
    assert "resmi" in model.assumption


def test_path_directions_are_unit_vectors(model):
    for part in model.parts:
        assert part.path, part.id
        for seg in part.path:
            x, y, z = seg.direction
            assert abs((x * x + y * y + z * z) ** 0.5 - 1) < 1e-6
            assert seg.distance > 0


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"id": "Şarjör"}, "snake_case"),
        ({"id": "b", "after": ["yok_boyle"]}, "bilinmeyen parçalara"),
        ({"id": "b", "after": ["b"]}, "kendisine"),
        ({"id": "b", "tool": "tornavida"}, "alet"),
        ({"id": "b", "orientation": "yatay"}, "yön"),
        ({"id": "b", "branch": "Z"}, "dal"),
        ({"id": "b", "path": [{"direction": [1, 1, 0], "distance": 0.1}]}, "birim"),
        ({"id": "b", "path": []}, "path"),
        ({"id": "b", "path": [{"direction": [1, 0, 0], "distance": 0}]}, "sıfırdan"),
        ({"id": "b", "time": {"disassembly": -1, "assembly": 1}}, "negatif"),
        ({"id": "a"}, "Tekrarlanan"),
    ],
)
def test_invalid_parts_rejected(change, message):
    data = toy_data([{"id": "a"}, change])
    with pytest.raises(ModelError, match=message):
        parse_model(data)


def test_parts_cannot_depend_on_body():
    data = toy_data([{"id": "g", "body": True}, {"id": "a", "after": ["g"]}])
    with pytest.raises(ModelError, match="gövde"):
        parse_model(data)


def test_cost_overrides(model):
    changed = apply_overrides(
        model,
        {"penalties": {"tool_change": 9.0}, "parts": {"sarjor": {"disassembly": 7.5}}},
    )
    assert changed.penalties.tool_change == 9.0
    assert changed.part("sarjor").disassembly_time == 7.5
    assert changed.part("sarjor").assembly_time == model.part("sarjor").assembly_time
    # Orijinal model değişmez.
    assert model.part("sarjor").disassembly_time != 7.5


@pytest.mark.parametrize(
    "overrides",
    [
        {"foo": {}},
        {"penalties": {"bilinmeyen": 1}},
        {"parts": {"yok_boyle": {"disassembly": 1}}},
        {"parts": {"sarjor": {"tool": "el"}}},
        {"parts": {"sarjor": {"disassembly": -2}}},
    ],
)
def test_invalid_overrides_rejected(model, overrides):
    with pytest.raises(ModelError):
        apply_overrides(model, overrides)


def test_upper_receiver_hinge(model):
    assert [h.node for h in model.hinges] == ["ust_govde"]
    hinge = model.hinges[0]
    assert hinge.opens_with == "arka_pim"
    assert 0 < hinge.angle <= 90
    assert hinge.detaches_with == "on_pim"
    assert hinge.detach_path


@pytest.mark.parametrize(
    ("hinge", "message"),
    [
        ({"node": "a", "opens_with": "a", "axis": [0, 0, 1], "angle": 30}, "parça kimliğiyle"),
        ({"node": "kapak", "opens_with": "yok", "axis": [0, 0, 1], "angle": 30}, "opens_with"),
        ({"node": "kapak", "opens_with": "a", "axis": [0, 1, 1], "angle": 30}, "birim"),
        ({"node": "kapak", "opens_with": "a", "axis": [0, 0, 1], "angle": 0}, "angle"),
        (
            {
                "node": "kapak",
                "opens_with": "a",
                "axis": [0, 0, 1],
                "angle": 30,
                "detaches_with": "a",
                "detach_path": [{"direction": [0, 1, 0], "distance": 0.1}],
            },
            "sonra sökülmeli",
        ),
        (
            {
                "node": "kapak",
                "opens_with": "a",
                "axis": [0, 0, 1],
                "angle": 30,
                "detaches_with": "b",
            },
            "detach_path",
        ),
        (
            {
                "node": "kapak",
                "opens_with": "a",
                "axis": [0, 0, 1],
                "angle": 30,
                "detach_path": [{"direction": [0, 1, 0], "distance": 0.1}],
            },
            "yalnızca detaches_with",
        ),
    ],
)
def test_invalid_hinges_rejected(hinge, message):
    data = toy_data([{"id": "a"}, {"id": "b", "after": ["a"]}])
    data["hinges"] = [hinge]
    with pytest.raises(ModelError, match=message):
        parse_model(data)
