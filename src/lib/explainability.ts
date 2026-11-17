/**
 * Explainability contract (optional fields returned by the prediction service per task).
 * All fields are optional. Malformed sections are dropped (never repaired or invented);
 * they never cause the whole prediction response to be rejected.
 *
 * results.<TASK>.local_explanation  — explains THIS molecule's prediction:
 *   {
 *     "method": string,                    // required, e.g. "shap", "kernel_shap", "integrated_gradients"
 *     "explained_output"?: string,         // what the attributions explain, e.g. "log-odds of HIA+"
 *     "base_value"?: number,               // expected model output (finite)
 *     "features"?: [{
 *        "name": string,                   // required
 *        "modality"?: "mordred" | "transformer" | string,
 *        "value"?: number | string,        // raw feature value for this molecule
 *        "attribution": number             // required, signed, finite
 *     }],
 *     "modality_shares"?: {                // only if the backend actually computes it
 *        "method": string,                 // required, how the shares were computed
 *        "mordred": number,                // 0..1
 *        "transformer": number             // 0..1, mordred + transformer must equal 1 (±0.01)
 *     },
 *     "atom_attributions"?: {
 *        "canonical_smiles": string,       // must equal the canonical_smiles sent in the request
 *        "method": string,
 *        "atoms": [{ "atom_index": number, "attribution": number }]
 *        // atom_index = 0-based heavy-atom index in the order atoms appear when
 *        // RDKit parses canonical_smiles (no explicit hydrogens).
 *     }
 *   }
 *
 * results.<TASK>.global_explanation — aggregate model behaviour over a reference dataset,
 * NOT an explanation of the submitted molecule:
 *   {
 *     "method": string,                    // required, e.g. "shap"
 *     "importance_metric"?: string,        // e.g. "mean_abs_shap"
 *     "dataset_name"?: string,
 *     "dataset_version"?: string,
 *     "sample_count"?: number,             // positive integer
 *     "model_version"?: string,
 *     "features": [{ "name": string, "modality"?: string, "importance": number }]  // importance finite, >= 0
 *   }
 */

export interface LocalFeature {
  name: string;
  modality?: string | undefined;
  value?: number | string | undefined;
  attribution: number;
}
export interface ModalityShares {
  method: string;
  mordred: number;
  transformer: number;
}
export interface AtomAttributions {
  canonicalSmiles: string;
  method: string;
  atoms: { atomIndex: number; attribution: number }[];
}
export interface LocalExplanation {
  method: string;
  explainedOutput?: string | undefined;
  baseValue?: number | undefined;
  features?: LocalFeature[] | undefined;
  modalityShares?: ModalityShares | undefined;
  atomAttributions?: AtomAttributions | undefined;
}
export interface GlobalFeature {
  name: string;
  modality?: string | undefined;
  importance: number;
}
export interface GlobalExplanation {
  method: string;
  importanceMetric?: string | undefined;
  datasetName?: string | undefined;
  datasetVersion?: string | undefined;
  sampleCount?: number | undefined;
  modelVersion?: string | undefined;
  features: GlobalFeature[];
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const fin = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const share = (v: unknown) => {
  const n = fin(v);
  return n !== undefined && n >= 0 && n <= 1 ? n : undefined;
};

/** True only when the backend explicitly names a SHAP-family method. */
export function isShapMethod(method: string | undefined): boolean {
  return !!method && /shap/i.test(method);
}

function parseLocalFeatures(v: unknown): LocalFeature[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: LocalFeature[] = [];
  for (const f of v) {
    const o = obj(f);
    if (!o) continue;
    const name = str(o["name"]);
    const attribution = fin(o["attribution"]);
    if (!name || attribution === undefined) continue;
    const raw = o["value"];
    out.push({
      name,
      modality: str(o["modality"]),
      value: fin(raw) ?? (typeof raw === "string" && raw.trim() ? raw : undefined),
      attribution,
    });
  }
  return out.length ? out : undefined;
}

function parseModalityShares(v: unknown): ModalityShares | undefined {
  const o = obj(v);
  if (!o) return undefined;
  const method = str(o["method"]);
  const mordred = share(o["mordred"]);
  const transformer = share(o["transformer"]);
  if (!method || mordred === undefined || transformer === undefined) return undefined;
  if (Math.abs(mordred + transformer - 1) > 0.01) return undefined;
  return { method, mordred, transformer };
}

function parseAtomAttributions(v: unknown): AtomAttributions | undefined {
  const o = obj(v);
  if (!o) return undefined;
  const canonicalSmiles = str(o["canonical_smiles"]);
  const method = str(o["method"]);
  if (!canonicalSmiles || !method || !Array.isArray(o["atoms"])) return undefined;
  const seen = new Set<number>();
  const atoms: AtomAttributions["atoms"] = [];
  for (const a of o["atoms"] as unknown[]) {
    const r = obj(a);
    const idx = r ? r["atom_index"] : undefined;
    const attr = r ? fin(r["attribution"]) : undefined;
    // Any bad index invalidates the whole map: partial atom maps could mislead.
    if (typeof idx !== "number" || !Number.isInteger(idx) || idx < 0 || seen.has(idx) || attr === undefined) return undefined;
    seen.add(idx);
    atoms.push({ atomIndex: idx, attribution: attr });
  }
  return atoms.length ? { canonicalSmiles, method, atoms } : undefined;
}

export function parseLocalExplanation(v: unknown): LocalExplanation | undefined {
  const o = obj(v);
  if (!o) return undefined;
  const method = str(o["method"]);
  if (!method) return undefined;
  const le: LocalExplanation = {
    method,
    explainedOutput: str(o["explained_output"]),
    baseValue: fin(o["base_value"]),
    features: parseLocalFeatures(o["features"]),
    modalityShares: parseModalityShares(o["modality_shares"]),
    atomAttributions: parseAtomAttributions(o["atom_attributions"]),
  };
  return le.features || le.modalityShares || le.atomAttributions ? le : undefined;
}

export function parseGlobalExplanation(v: unknown): GlobalExplanation | undefined {
  const o = obj(v);
  if (!o) return undefined;
  const method = str(o["method"]);
  if (!method || !Array.isArray(o["features"])) return undefined;
  const features: GlobalFeature[] = [];
  for (const f of o["features"] as unknown[]) {
    const r = obj(f);
    const name = r ? str(r["name"]) : undefined;
    const importance = r ? fin(r["importance"]) : undefined;
    if (!r || !name || importance === undefined || importance < 0) continue;
    features.push({ name, modality: str(r["modality"]), importance });
  }
  if (!features.length) return undefined;
  const sc = o["sample_count"];
  return {
    method,
    importanceMetric: str(o["importance_metric"]),
    datasetName: str(o["dataset_name"]),
    datasetVersion: str(o["dataset_version"]),
    sampleCount: typeof sc === "number" && Number.isInteger(sc) && sc > 0 ? sc : undefined,
    modelVersion: str(o["model_version"]),
    features: features.sort((a, b) => b.importance - a.importance),
  };
}

/** Atom map is usable only if it targets the exact SMILES shown and every index exists. */
export function atomMapUsable(a: AtomAttributions, canonicalSmiles: string, numAtoms: number): boolean {
  return a.canonicalSmiles === canonicalSmiles && a.atoms.every((x) => x.atomIndex < numAtoms);
}
