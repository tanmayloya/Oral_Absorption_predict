// Molecule name -> SMILES lookup via the PubChem PUG REST API.
// Source: https://pubchem.ncbi.nlm.nih.gov/docs/pug-rest
// The API is free, needs no key, and is rate-limited (~5 requests/second).

const PUG_BASE = "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound";
export const MAX_CANDIDATES = 5;
export const MAX_SYNONYMS = 4;
export const REQUEST_TIMEOUT_MS = 15000;

export type SmilesKind = "isomeric" | "smiles" | "canonical" | "connectivity";

export interface CompoundCandidate {
  cid: number;
  /** preferred display name (PubChem Title) */
  title: string | null;
  iupacName: string | null;
  /** best available SMILES (stereo-preserving first) */
  smiles: string;
  /** which PubChem field the SMILES came from */
  smilesKind: SmilesKind;
  formula: string | null;
  synonyms: string[];
}

export class NameSearchError extends Error {
  constructor(
    message: string,
    readonly kind: "network" | "server" | "parse" | "timeout",
  ) {
    super(message);
    this.name = "NameSearchError";
  }
}

export function pubchemCompoundUrl(cid: number): string {
  return `https://pubchem.ncbi.nlm.nih.gov/compound/${cid}`;
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

/** Extract CID list from the PUG REST /cids/JSON response. */
export function parseCidResponse(json: unknown): number[] {
  const cids = (json as { IdentifierList?: { CID?: unknown } })?.IdentifierList?.CID;
  if (!Array.isArray(cids)) return [];
  return cids.filter((c): c is number => typeof c === "number" && Number.isInteger(c) && c > 0);
}

/** Map a PUG REST /property/JSON response to display-ready candidates.
 *  Current PubChem replies use "SMILES" and "ConnectivitySMILES"; legacy
 *  "IsomericSMILES"/"CanonicalSMILES" are still accepted. Fields are tried in the order
 *  IsomericSMILES, SMILES, CanonicalSMILES, ConnectivitySMILES. smilesKind records only
 *  which field the string came from; a generic "SMILES" value is labelled "smiles",
 *  never "isomeric", and RDKit validation downstream decides whether it parses. */
export function parsePropertyResponse(json: unknown): CompoundCandidate[] {
  const props = (json as { PropertyTable?: { Properties?: unknown } } | null)?.PropertyTable?.Properties;
  if (!Array.isArray(props)) return [];
  const out: CompoundCandidate[] = [];
  for (const p of props) {
    if (!p || typeof p !== "object") continue;
    const row = p as Record<string, unknown>;
    const cid = row["CID"];
    if (typeof cid !== "number" || !Number.isInteger(cid) || cid <= 0) continue;
    const field = SMILES_FIELDS.find((f) => str(row[f.key]));
    if (!field) continue; // unusable downstream
    out.push({
      cid,
      title: str(row["Title"]),
      iupacName: str(row["IUPACName"]),
      smiles: str(row[field.key])!.trim(),
      smilesKind: field.kind,
      formula: str(row["MolecularFormula"]),
      synonyms: [],
    });
  }
  return out;
}

const SMILES_FIELDS: { key: string; kind: SmilesKind }[] = [
  { key: "IsomericSMILES", kind: "isomeric" },
  { key: "SMILES", kind: "smiles" },
  { key: "CanonicalSMILES", kind: "canonical" },
  { key: "ConnectivitySMILES", kind: "connectivity" },
];

export function smilesKindLabel(kind: SmilesKind): string {
  return { isomeric: "Isomeric SMILES", smiles: "SMILES", canonical: "Canonical SMILES", connectivity: "Connectivity SMILES" }[kind];
}

/** Map a PUG REST /synonyms/JSON response to CID -> synonyms. */
export function parseSynonymResponse(json: unknown): Map<number, string[]> {
  const info = (json as { InformationList?: { Information?: unknown } })?.InformationList?.Information;
  const map = new Map<number, string[]>();
  if (!Array.isArray(info)) return map;
  for (const i of info) {
    const row = i as { CID?: unknown; Synonym?: unknown } as Record<string, unknown> & { CID?: unknown; Synonym?: unknown };
    if (typeof row["CID"] !== "number" || !Array.isArray(row.Synonym)) continue;
    map.set(row["CID"], row.Synonym.filter((s): s is string => typeof s === "string" && !!s.trim()));
  }
  return map;
}

async function fetchJson(url: string, fetchImpl: typeof fetch): Promise<unknown | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetchImpl(url, { signal: ctrl.signal, headers: { Accept: "application/json" } });
  } catch {
    clearTimeout(timer);
    if (ctrl.signal.aborted) {
      throw new NameSearchError("PubChem did not respond in time. Try again in a moment.", "timeout");
    }
    throw new NameSearchError(
      "Could not reach the PubChem compound database. Check your internet connection and try again.",
      "network",
    );
  }
  clearTimeout(timer);
  if (res.status === 404) return null; // PUG REST uses 404 for "no match"
  if (!res.ok) {
    throw new NameSearchError(`PubChem returned an error (HTTP ${res.status}). Try again in a moment.`, "server");
  }
  try {
    return await res.json();
  } catch {
    throw new NameSearchError("PubChem sent a reply that could not be read. Try again.", "parse");
  }
}

/**
 * Resolve a molecule name to candidate compounds.
 * Returns [] when PubChem has no compound for the name.
 * Throws NameSearchError on network, timeout, server, or parse failures.
 */
export async function searchCompoundByName(name: string, fetchImpl: typeof fetch = fetch): Promise<CompoundCandidate[]> {
  const query = name.trim();
  if (!query) return [];
  const cidJson = await fetchJson(`${PUG_BASE}/name/${encodeURIComponent(query)}/cids/JSON`, fetchImpl);
  if (cidJson !== null && !(cidJson as { IdentifierList?: unknown })?.IdentifierList) {
    throw new NameSearchError("PubChem sent an unexpected reply. Try again.", "parse");
  }
  const cids = cidJson ? parseCidResponse(cidJson) : [];
  if (cids.length === 0) return [];
  const top = cids.slice(0, MAX_CANDIDATES);
  const propJson = await fetchJson(
    `${PUG_BASE}/cid/${top.join(",")}/property/Title,IUPACName,SMILES,ConnectivitySMILES,IsomericSMILES,CanonicalSMILES,MolecularFormula/JSON`,
    fetchImpl,
  );
  const candidates = parsePropertyResponse(propJson);
  if (candidates.length === 0) {
    throw new NameSearchError("PubChem found the name but returned no usable structure. Try another name.", "parse");
  }
  // Synonyms are optional context; a failure here must not hide real candidates.
  try {
    const synJson = await fetchJson(`${PUG_BASE}/cid/${top.join(",")}/synonyms/JSON`, fetchImpl);
    const syn = parseSynonymResponse(synJson);
    for (const c of candidates) {
      c.synonyms = (syn.get(c.cid) ?? []).filter((s) => s !== c.title).slice(0, MAX_SYNONYMS);
    }
  } catch {
    /* keep candidates without synonyms */
  }
  return candidates;
}
