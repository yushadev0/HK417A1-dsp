from __future__ import annotations

import copy
from typing import Any

import pytest

from dsp.core.model import Model, load_model, parse_model


@pytest.fixture(scope="session")
def model() -> Model:
    return load_model()


def toy_data(
    parts: list[dict[str, Any]],
    *,
    tool_change: float = 0.0,
    orientation_change: float = 0.0,
    branch_switch: float = 0.0,
) -> dict[str, Any]:
    """Testler için küçük, elle hesaplanabilir bir model verisi."""
    full_parts = []
    for p in parts:
        part = {
            "branch": None,
            "after": [],
            "time": {"disassembly": 1.0, "assembly": 1.0},
            "tool": "el",
            "orientation": "yan",
            "direction": [1, 0, 0],
            "distance": 0.1,
        }
        part.update(copy.deepcopy(p))
        part.setdefault("name", part["id"])
        full_parts.append(part)
    return {
        "meta": {"name": "toy", "assumption": "test"},
        "branches": {"A": "a", "B": "b"},
        "tools": ["el", "pim_itici", "yok"],
        "orientations": ["yan", "ters", "dik"],
        "penalties": {
            "tool_change": tool_change,
            "orientation_change": orientation_change,
            "branch_switch": branch_switch,
        },
        "parts": full_parts,
    }


def toy_model(parts: list[dict[str, Any]], **penalties: float) -> Model:
    return parse_model(toy_data(parts, **penalties))
