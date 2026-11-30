/** OpenAPI'den üretilen tiplere kısa adlar. Elle tip yazılmaz; kaynak: schema.d.ts. */
import type { components } from "./schema";

type S = components["schemas"];

export type ModelOut = S["ModelOut"];
export type PartOut = S["PartOut"];
export type HingeOut = S["HingeOut"];
export type AlgorithmInfo = S["AlgorithmInfo"];
export type ParamSchema = S["ParamSchema"];
export type RunRequest = S["RunRequest"];
export type RunCreated = S["RunCreated"];
export type RunState = S["RunState"];
export type LabelState = S["LabelState"];
export type ProblemSettings = S["ProblemSettings"];
export type AlgorithmResult = S["AlgorithmResult"];
export type HistoryPoint = S["HistoryPoint"];
export type StepCost = S["StepCostOut"];
export type StreamMessage = S["StreamMessage"];
export type ProgressMessage = S["ProgressMessage"];
export type DoneMessage = S["DoneMessage"];
export type ErrorMessage = S["ErrorMessage"];
export type Scenario = S["Scenario"];
export type ScenarioIndex = S["ScenarioIndex"];
export type ScenarioIndexEntry = S["ScenarioIndexEntry"];

export type Mode = ProblemSettings["mode"];
export type Constraints = ProblemSettings["constraints"];
export type ParamValue = number | string;
