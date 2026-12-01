/**
 * REST istemcisi ve çevrimdışı kopyalar. Bileşenler bunu doğrudan çağırmaz; queries.ts'teki
 * TanStack Query kancaları kullanılır.
 */
import type {
  AlgorithmInfo,
  ModelOut,
  RunCreated,
  RunRequest,
  RunState,
  Scenario,
  ScenarioIndex,
} from "./types";
import { translate } from "../i18n";

export const API_URL: string =
  (import.meta.env.VITE_API_URL as string | undefined) ?? "http://127.0.0.1:8000";
const SCENARIO_BASE = `${import.meta.env.BASE_URL}scenarios`;
export const MODEL_URL = `${import.meta.env.BASE_URL}models/hk417a1.glb`;
export const DRACO_URL = `${import.meta.env.BASE_URL}draco/`;

const HEALTH_TIMEOUT_MS = 1500;

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new ApiError(0, translate("error.network"));
  }
  if (!response.ok) {
    // 429: aynı anda çalışabilecek iş sınırı (herkese açık sunucuda olası); dile göre anlatılır.
    // Diğer hatalarda backend'in mesajı gösterilir (Türkçe; arayüz bu istekleri zaten engeller).
    let message =
      response.status === 429
        ? translate("error.busy")
        : translate("error.request", { status: response.status });
    if (response.status !== 429) {
      try {
        const body = (await response.json()) as { detail?: unknown };
        if (typeof body.detail === "string") message = body.detail;
      } catch {
        /* gövde JSON değil */
      }
    }
    throw new ApiError(response.status, message);
  }
  return (await response.json()) as T;
}

/** Backend ayakta mı? Kısa zaman aşımıyla; ulaşılamazsa false (hata fırlatmaz). */
export async function checkHealth(): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);
  try {
    const response = await fetch(`${API_URL}/health`, { signal: controller.signal });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export type Source = "live" | "replay";

export function fetchModel(source: Source): Promise<ModelOut> {
  return request(source === "live" ? `${API_URL}/model` : `${SCENARIO_BASE}/model.json`);
}

export function fetchAlgorithms(source: Source): Promise<AlgorithmInfo[]> {
  return request(source === "live" ? `${API_URL}/algorithms` : `${SCENARIO_BASE}/algorithms.json`);
}

export function fetchScenarioIndex(): Promise<ScenarioIndex> {
  return request(`${SCENARIO_BASE}/index.json`);
}

export function fetchScenario(file: string): Promise<Scenario> {
  return request(`${SCENARIO_BASE}/${file}`);
}

export function startRun(body: RunRequest): Promise<RunCreated> {
  return request(`${API_URL}/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function cancelRun(runId: string): Promise<RunState> {
  return request(`${API_URL}/runs/${runId}`, { method: "DELETE" });
}

/** API adresi göreli de olabilir (yayında `/hk417a1/api`); ws/wss sayfanın adresinden türetilir. */
export function streamUrl(runId: string): string {
  const url = new URL(`${API_URL}/runs/${runId}/stream`, window.location.href);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

/** GLB gerçekten var mı? (Vite, eksik dosya için index.html dönebilir.) */
export async function checkModelFile(): Promise<boolean> {
  try {
    const response = await fetch(MODEL_URL, { method: "HEAD" });
    const type = response.headers.get("content-type") ?? "";
    return response.ok && !type.includes("text/html");
  } catch {
    return false;
  }
}
