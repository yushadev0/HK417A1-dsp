"""API şemaları (Pydantic v2). Frontend tipleri bunlardan üretilir (`pnpm gen:api`).

Elle TS tipi yazılmaz: bir alan değişirse burada değişir ve tipler yeniden üretilir.
"""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field

ModeT = Literal["disassembly", "assembly", "disassembly+assembly"]
ConstraintsT = Literal["precedence", "none"]
PhaseT = Literal["disassembly", "assembly"]
ParamValue = int | float | str
RunStatusT = Literal["running", "done", "cancelled", "error"]
LabelStatusT = Literal["pending", "running", "done", "cancelled", "error"]


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


# --- genel --------------------------------------------------------------------------------


class Health(_Model):
    status: Literal["ok"] = "ok"
    version: str


class ErrorDetail(_Model):
    detail: str


# --- model ---------------------------------------------------------------------------------


class Penalties(_Model):
    tool_change: float
    orientation_change: float
    branch_switch: float


class PathSegmentOut(_Model):
    direction: tuple[float, float, float] = Field(
        description="Birim yön (+X ileri, +Y yukarı, +Z sağ)"
    )
    distance: float = Field(description="Metre")


class PartOut(_Model):
    id: str
    name: str
    name_en: str
    branch: str | None
    after: list[str]
    disassembly_time: float
    assembly_time: float
    tool: str
    orientation: str
    path: list[PathSegmentOut] = Field(
        description="Sökme yolu: sırayla uygulanan doğrusal hareketler (yerel eksenlerde)"
    )
    body: bool


class HingeOut(_Model):
    node: str = Field(description="GLB node adı (parça değil); pivot node'un orijinidir")
    name: str
    name_en: str
    opens_with: str = Field(description="Bu parça söküldükçe açılır, takıldıkça kapanır")
    axis: tuple[float, float, float] = Field(description="Dönme ekseni (ebeveyn eksenlerinde)")
    angle: float = Field(description="Tam açık konumda dönme açısı, derece")
    detaches_with: str | None = Field(
        description="Bu parça söküldükçe kısım düzleşip detach_path boyunca ayrılır"
    )
    detach_path: list[PathSegmentOut] = Field(
        description="Ayrılma yolu (ebeveyn eksenlerinde); detaches_with yoksa boş"
    )


class ModelOut(_Model):
    name: str
    assumption: str
    assumption_en: str
    branches: dict[str, str]
    branches_en: dict[str, str]
    tools: list[str]
    orientations: list[str]
    penalties: Penalties
    parts: list[PartOut]
    hinges: list[HingeOut] = Field(
        description="Gösterim için menteşeler; sıra ve maliyete etkisi yoktur"
    )
    edges: list[tuple[str, str]] = Field(
        description="Sökme grafı kenarları: (önce, sonra). Takma grafı bunların tersidir."
    )
    valid_sequence_count: int = Field(description="Kısıtlı modda geçerli sökme sırası sayısı")


# --- algoritmalar --------------------------------------------------------------------------


class ParamSchema(_Model):
    name: str
    label: str
    label_en: str
    kind: Literal["int", "float", "str"]
    default: ParamValue
    minimum: float | None = None
    maximum: float | None = None
    choices: list[str] | None = None
    advanced: bool = False
    description: str = ""
    description_en: str = ""
    presentation: ParamValue | None = Field(
        default=None, description="Sunum bütçesinde kullanılan değer (yoksa varsayılan)"
    )


class AlgorithmInfo(_Model):
    name: str
    label: str
    label_en: str
    description: str
    description_en: str
    params: list[ParamSchema]


# --- problem ayarları ----------------------------------------------------------------------


class CostOverrides(_Model):
    penalties: dict[str, float] = Field(default_factory=dict)
    parts: dict[str, dict[str, float]] = Field(
        default_factory=dict, description="parça kimliği → {disassembly, assembly} süreleri"
    )


class ProblemSettings(_Model):
    mode: ModeT = "disassembly+assembly"
    constraints: ConstraintsT = "precedence"
    violation_penalty: Annotated[float, Field(ge=0, allow_inf_nan=False)] = 0.0
    include_body: bool = False
    cost_overrides: CostOverrides = Field(default_factory=CostOverrides)


# --- değerlendirme -------------------------------------------------------------------------


class StepCostOut(_Model):
    phase: PhaseT
    part: str
    base_time: float
    tool_penalty: float
    orientation_penalty: float
    branch_penalty: float
    violation_penalty: float
    violated: bool
    total: float


class EvaluateRequest(ProblemSettings):
    sequence: list[str] = Field(description="Sökme sırası (parça kimlikleri)")


class EvaluateResponse(_Model):
    total: float
    violations: int
    valid: bool
    steps: list[StepCostOut]


# --- çalışmalar ----------------------------------------------------------------------------


class AlgorithmRun(_Model):
    name: str = Field(description="Algoritma: brute, greedy, ga, aco")
    label: str | None = Field(
        default=None,
        min_length=1,
        max_length=64,
        description="Akışta bu koşuyu ayıran etiket (ör. ga_elitizmli). Boşsa algoritma adı.",
    )
    params: dict[str, ParamValue] = Field(default_factory=dict)


class RunRequest(ProblemSettings):
    algorithms: list[AlgorithmRun] = Field(min_length=1, max_length=8)
    seed: Annotated[int, Field(ge=0, le=2**32 - 1)] = 42

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "examples": [
                {
                    "algorithms": [
                        {"name": "brute", "label": "brute"},
                        {"name": "greedy", "label": "greedy"},
                        {"name": "ga", "label": "ga_elitizmsiz", "params": {"elite_count": 0}},
                        {"name": "ga", "label": "ga_elitizmli", "params": {"elite_count": 3}},
                        {"name": "aco", "label": "aco"},
                    ],
                    "mode": "disassembly+assembly",
                    "constraints": "precedence",
                    "violation_penalty": 0,
                    "include_body": False,
                    "cost_overrides": {},
                    "seed": 42,
                }
            ]
        },
    )


class RunCreated(_Model):
    run_id: str
    labels: list[str]
    stream_url: str


class HistoryPoint(_Model):
    iteration: int
    best_cost: float
    current_cost: float
    violations: int
    evaluations: int = 0


class AlgorithmResult(_Model):
    best_sequence: list[str]
    best_cost: float
    violations: int
    iterations: int
    evaluations: int = Field(description="Maliyeti hesaplanan tam sıra sayısı")
    elapsed_s: float
    breakdown: list[StepCostOut]
    history: list[HistoryPoint]


class LabelState(_Model):
    label: str
    algorithm: str
    params: dict[str, ParamValue]
    status: LabelStatusT
    iteration: int | None = None
    best_cost: float | None = None
    current_cost: float | None = None
    violations: int | None = None
    best_sequence: list[str] | None = None
    evaluations: int = 0
    elapsed_s: float = 0.0
    result: AlgorithmResult | None = None
    error: str | None = None


class RunState(_Model):
    run_id: str
    status: RunStatusT
    seed: int
    settings: ProblemSettings
    labels: list[LabelState]
    error: str | None = None


# --- çevrimdışı senaryolar (kayıt oynatma) ------------------------------------------------


class Scenario(_Model):
    """`frontend/public/scenarios/<id>.json`: önceden koşturulmuş bir çalışma."""

    format: Literal["hk417a1-dsp/scenario@1"] = "hk417a1-dsp/scenario@1"
    id: str
    title: str
    description: str = ""
    title_en: str = ""
    description_en: str = ""
    state: RunState


class ScenarioIndexEntry(_Model):
    id: str
    title: str
    description: str = ""
    title_en: str = ""
    description_en: str = ""
    file: str


class ScenarioIndex(_Model):
    """`frontend/public/scenarios/index.json`."""

    scenarios: list[ScenarioIndexEntry]


# --- akış mesajları (WebSocket) ------------------------------------------------------------


class ProgressMessage(_Model):
    type: Literal["progress"] = "progress"
    label: str
    algorithm: str
    iteration: int
    best_cost: float
    current_cost: float
    violations: int
    best_sequence: list[str]
    evaluations: int = 0
    elapsed_s: float


class DoneMessage(_Model):
    type: Literal["done"] = "done"
    label: str
    algorithm: str
    result: AlgorithmResult


class ErrorMessage(_Model):
    type: Literal["error"] = "error"
    label: str | None = Field(default=None, description="Boşsa tüm çalışmayla ilgilidir")
    code: Literal["invalid", "not_found", "cancelled", "failed"] = "failed"
    message: str


StreamMessage = Annotated[ProgressMessage | DoneMessage | ErrorMessage, Field(discriminator="type")]


def dump(message: BaseModel) -> dict[str, Any]:
    return message.model_dump(mode="json")
