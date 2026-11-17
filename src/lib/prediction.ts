/**
 * Prediction service contract (Python model API, not part of this frontend).
 *
 * POST {VITE_API_BASE_URL}/predict
 * Request JSON:
 *   {
 *     "original_smiles": string,
 *     "canonical_smiles": string,
 *     "selected_tasks": ("HIA" | "HOB50")[],
 *     "descriptors": { [rdkitKey: string]: number }
 *   }
 * Response JSON (200):
 *   {
 *     "model_version"?: string,
 *     "results": {
 *       "HIA"?:   TaskResult,
 *       "HOB50"?: TaskResult
 *     }
 *   }
 * TaskResult:
 *   {
 *     "label": string,                 // required, e.g. "HIA+" / "HIA-"
 *     "probability"?: number,          // 0..1, probability of positive class
 *     "confidence"?: number,           // 0..1, only if the model reports it
 *     "explanation"?: string,
 *     "key_features"?: (string | { name: string; value?: number|string; contribution?: number })[],
 *     "interpretation"?: string,
 *     "local_explanation"?: LocalExplanation,   // see src/lib/explainability.ts
 *     "global_explanation"?: GlobalExplanation  // see src/lib/explainability.ts
 *   }
 * key_features are shown as-is and are never treated as SHAP values.
 * Every selected task must be present in `results` or the response is rejected.
 */

import { parseGlobalExplanation, parseLocalExplanation, type GlobalExplanation, type LocalExplanation } from "./explainability";

export type TaskId = "HIA" | "HOB50";

export const TASKS: { id: TaskId; name: string; definition: string }[] = [
  { id: "HIA", name: "Human Intestinal Absorption", definition: "Whether the molecule is likely absorbed through the human intestinal wall." },
  { id: "HOB50", name: "Human Oral Bioavailability (50% cutoff)", definition: "Classification of whether oral bioavailability is at or above 50%." },
];

export interface KeyFeature {
  name: string;
  value?: number | string | undefined;
  contribution?: number | undefined;
}

export interface TaskResult {
  label: string;
  probability?: number | undefined;
  confidence?: number | undefined;
  explanation?: string | undefined;
  keyFeatures?: KeyFeature[] | undefined;
  interpretation?: string | undefined;
  localExplanation?: LocalExplanation | undefined;
  globalExplanation?: GlobalExplanation | undefined;
}

export interface PredictionResponse {
  modelVersion?: string | undefined;
  results: Partial<Record<TaskId, TaskResult>>;
}

export interface PredictionRequest {
  original_smiles: string;
  canonical_smiles: string;
  selected_tasks: TaskId[];
  descriptors: Record<string, number>;
}

export class PredictionError extends Error {
  constructor(
    message: string,
    public kind: "not_configured" | "network" | "http" | "malformed",
  ) {
    super(message);
  }
}

export function getApiBaseUrl(): string | null {
  const v = (import.meta.env["VITE_API_BASE_URL"] as string | undefined)?.trim();
  return v ? v.replace(/\/+$/, "") : null;
}

const num01 = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1 ? v : undefined);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);

interface RawTask { label?: unknown; probability?: unknown; confidence?: unknown; explanation?: unknown; interpretation?: unknown; key_features?: unknown; local_explanation?: unknown; global_explanation?: unknown }
interface RawFeature { name?: unknown; value?: unknown; contribution?: unknown }

function parseTask(raw: unknown): TaskResult | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as RawTask;
  const label = str(r.label);
  if (!label) return null;
  let keyFeatures: KeyFeature[] | undefined;
  if (Array.isArray(r.key_features)) {
    keyFeatures = r.key_features
      .map((f): KeyFeature | null => {
        if (typeof f === "string") return { name: f };
        if (f && typeof f === "object" && typeof (f as KeyFeature).name === "string") {
          const o = f as RawFeature;
          return {
            name: o.name as string,
            value: typeof o.value === "number" || typeof o.value === "string" ? o.value : undefined,
            contribution: typeof o.contribution === "number" ? o.contribution : undefined,
          };
        }
        return null;
      })
      .filter((x): x is KeyFeature => !!x);
    if (!keyFeatures.length) keyFeatures = undefined;
  }
  return {
    label,
    probability: num01(r.probability),
    confidence: num01(r.confidence),
    explanation: str(r.explanation),
    interpretation: str(r.interpretation),
    keyFeatures,
    localExplanation: parseLocalExplanation(r.local_explanation),
    globalExplanation: parseGlobalExplanation(r.global_explanation),
  };
}

/** Strictly validate a backend response. Throws on anything missing. */
export function parsePredictionResponse(json: unknown, tasks: TaskId[]): PredictionResponse {
  if (!json || typeof json !== "object") throw new PredictionError("Response was not a JSON object.", "malformed");
  const j = json as { results?: unknown; model_version?: unknown };
  if (!j.results || typeof j.results !== "object") throw new PredictionError("Response is missing a `results` object.", "malformed");
  const out: PredictionResponse = { modelVersion: str(j.model_version), results: {} };
  for (const t of tasks) {
    const parsed = parseTask((j.results as Record<string, unknown>)[t]);
    if (!parsed) throw new PredictionError(`Response has no valid result for ${t} (a string \`label\` is required).`, "malformed");
    out.results[t] = parsed;
  }
  return out;
}

export async function requestPrediction(body: PredictionRequest, signal?: AbortSignal): Promise<PredictionResponse> {
  const base = getApiBaseUrl();
  if (!base) throw new PredictionError("Prediction service not connected.", "not_configured");
  let res: Response;
  try {
    res = await fetch(`${base}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      signal: signal ?? null,
    });
  } catch {
    throw new PredictionError("Could not reach the prediction service. Check that it is running and reachable.", "network");
  }
  if (!res.ok) {
    let detail = "";
    try {
      detail = (await res.text()).slice(0, 300);
    } catch {
      /* ignore */
    }
    throw new PredictionError(`Prediction service returned ${res.status} ${res.statusText}${detail ? `: ${detail}` : ""}`, "http");
  }
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new PredictionError("Prediction service returned a response that is not valid JSON.", "malformed");
  }
  return parsePredictionResponse(json, body.selected_tasks);
}
