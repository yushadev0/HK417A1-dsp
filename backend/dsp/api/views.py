"""API yanıtlarını üreten saf fonksiyonlar (API ve CLI ortak kullanır).

CLI, çevrimdışı "kayıt oynatma" için bu yanıtların kopyalarını yazar; aynı fonksiyonlardan
üretildikleri için API ile birebir aynı biçimdedir.
"""

from __future__ import annotations

from dsp.algorithms import ALGORITHMS
from dsp.api.schemas import (
    AlgorithmInfo,
    HingeOut,
    ModelOut,
    ParamSchema,
    PartOut,
    PathSegmentOut,
    Penalties,
)
from dsp.core.graph import PrecedenceGraph
from dsp.core.model import Model


def model_out(model: Model) -> ModelOut:
    graph = PrecedenceGraph.from_model(model)
    return ModelOut(
        name=model.name,
        assumption=model.assumption,
        assumption_en=model.assumption_en,
        branches=dict(model.branches),
        branches_en=dict(model.branches_en or model.branches),
        tools=list(model.tools),
        orientations=list(model.orientations),
        penalties=Penalties(
            tool_change=model.penalties.tool_change,
            orientation_change=model.penalties.orientation_change,
            branch_switch=model.penalties.branch_switch,
        ),
        parts=[
            PartOut(
                id=p.id,
                name=p.name,
                name_en=p.name_en or p.name,
                branch=p.branch,
                after=list(p.after),
                disassembly_time=p.disassembly_time,
                assembly_time=p.assembly_time,
                tool=p.tool,
                orientation=p.orientation,
                path=[
                    PathSegmentOut(direction=seg.direction, distance=seg.distance) for seg in p.path
                ],
                body=p.body,
            )
            for p in model.parts
        ],
        hinges=[
            HingeOut(
                node=h.node,
                name=h.name,
                name_en=h.name_en or h.name,
                opens_with=h.opens_with,
                axis=h.axis,
                angle=h.angle,
                detaches_with=h.detaches_with,
                detach_path=[
                    PathSegmentOut(direction=seg.direction, distance=seg.distance)
                    for seg in h.detach_path
                ],
            )
            for h in model.hinges
        ],
        edges=[(before, p.id) for p in model.parts for before in p.after],
        valid_sequence_count=graph.count_topological_orders(),
    )


def algorithms_out() -> list[AlgorithmInfo]:
    return [
        AlgorithmInfo(
            name=spec.name,
            label=spec.label,
            label_en=spec.label_en or spec.label,
            description=spec.description,
            description_en=spec.description_en or spec.description,
            params=[
                ParamSchema(
                    name=p.name,
                    label=p.label,
                    label_en=p.label_en or p.label,
                    kind=p.kind,
                    default=p.default,
                    minimum=p.minimum,
                    maximum=p.maximum,
                    choices=list(p.choices) if p.choices is not None else None,
                    advanced=p.advanced,
                    description=p.description,
                    description_en=p.description_en or p.description,
                    presentation=p.presentation,
                )
                for p in spec.params
            ],
        )
        for spec in ALGORITHMS.values()
    ]
