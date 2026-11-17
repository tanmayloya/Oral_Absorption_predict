import type { RDKitModule } from "@/lib/rdkit";

export const MAX_SMILES_LENGTH = 5000;

export const EXAMPLES = [
  { name: "Aspirin", smiles: "CC(=O)Oc1ccccc1C(=O)O" },
  { name: "Paracetamol", smiles: "CC(=O)Nc1ccc(O)cc1" },
  { name: "Ibuprofen", smiles: "CC(C)Cc1ccc(cc1)[C@@H](C)C(=O)O" },
  { name: "Caffeine", smiles: "Cn1c(=O)c2c(ncn2C)n(C)c1=O" },
] as const;

export interface Descriptor {
  key: string;
  label: string;
  value: number | string | null;
  unit?: string;
}

export interface MoleculeAnalysis {
  originalSmiles: string;
  canonicalSmiles: string;
  svg: string;
  formula: string | null;
  descriptors: Descriptor[];
  /** raw numeric descriptor map from RDKit, sent to the backend */
  rawDescriptors: Record<string, number>;
}

/** Look up the first key present (RDKit key names differ across builds). */
function pick(d: Record<string, number>, keys: string[]): number | null {
  for (const k of keys) if (typeof d[k] === "number" && Number.isFinite(d[k])) return d[k];
  return null;
}

/** Hill-notation formula from a V2000 molblock with explicit hydrogens. */
export function formulaFromMolblock(mb: string): string | null {
  const lines = mb.split("\n");
  const counts = lines[3];
  if (!counts) return null;
  const n = parseInt(counts.slice(0, 3), 10);
  if (!Number.isFinite(n)) return null;
  const tally: Record<string, number> = {};
  let charge = 0;
  for (let i = 0; i < n; i++) {
    const l = lines[4 + i];
    if (!l) return null;
    const sym = l.slice(31, 34).trim();
    if (!sym) return null;
    tally[sym] = (tally[sym] ?? 0) + 1;
  }
  for (const l of lines) {
    if (l.startsWith("M  CHG")) {
      const parts = l.trim().split(/\s+/).slice(3);
      for (let j = 1; j < parts.length; j += 2) charge += parseInt(parts[j] ?? "0", 10) || 0;
    }
  }
  const order = Object.keys(tally).sort((a, b) => {
    if (tally["C"]) {
      if (a === "C") return -1;
      if (b === "C") return 1;
      if (a === "H") return -1;
      if (b === "H") return 1;
    }
    return a.localeCompare(b);
  });
  let f = order.map((s) => s + ((tally[s] ?? 0) > 1 ? tally[s] : "")).join("");
  if (charge) f += (Math.abs(charge) > 1 ? Math.abs(charge) : "") + (charge > 0 ? "+" : "−");
  return f;
}

export function analyzeSmiles(rdkit: RDKitModule, input: string): MoleculeAnalysis {
  const smiles = input.trim();
  const mol = rdkit.get_mol(smiles);
  if (!mol) throw new Error("RDKit could not parse this SMILES string. Check atoms, brackets, ring closures and bond symbols.");
  try {
    if (!mol.is_valid() || mol.get_num_atoms() === 0) {
      throw new Error("RDKit parsed the input but the molecule is empty or invalid.");
    }
    const canonical = mol.get_smiles();
    const svg = mol.get_svg_with_highlights(
      JSON.stringify({ width: 420, height: 320, bondLineWidth: 1.5, clearBackground: false }),
    );
    let raw: Record<string, number> = {};
    try {
      raw = JSON.parse(mol.get_descriptors());
    } catch {
      raw = {};
    }
    let formula: string | null = null;
    try {
      formula = formulaFromMolblock(mol.add_hs());
    } catch {
      formula = null;
    }
    const descriptors: Descriptor[] = [
      { key: "formula", label: "Molecular formula", value: formula },
      { key: "mw", label: "Molecular weight", value: pick(raw, ["amw", "MolWt"]), unit: "g/mol" },
      { key: "exactmw", label: "Exact mass", value: pick(raw, ["exactmw", "ExactMolWt"]), unit: "Da" },
      { key: "logp", label: "LogP (Crippen)", value: pick(raw, ["CrippenClogP", "MolLogP"]) },
      { key: "tpsa", label: "TPSA", value: pick(raw, ["tpsa", "TPSA"]), unit: "Å²" },
      { key: "hbd", label: "H-bond donors", value: pick(raw, ["NumHBD", "lipinskiHBD"]) },
      { key: "hba", label: "H-bond acceptors", value: pick(raw, ["NumHBA", "lipinskiHBA"]) },
      { key: "rotb", label: "Rotatable bonds", value: pick(raw, ["NumRotatableBonds"]) },
      { key: "heavy", label: "Heavy atoms", value: pick(raw, ["NumHeavyAtoms"]) },
      { key: "rings", label: "Aromatic rings", value: pick(raw, ["NumAromaticRings"]) },
      { key: "fsp3", label: "Fraction Csp3", value: pick(raw, ["FractionCSP3"]) },
    ];
    return { originalSmiles: smiles, canonicalSmiles: canonical, svg, formula, descriptors, rawDescriptors: raw };
  } finally {
    mol.delete();
  }
}

export function formatDescriptor(d: Descriptor): string {
  if (d.value === null || d.value === undefined || d.value === "") return "Not available";
  if (typeof d.value === "string") return d.value;
  const v = Number.isInteger(d.value) ? String(d.value) : d.value.toFixed(d.key === "fsp3" ? 3 : 2);
  return d.unit ? `${v} ${d.unit}` : v;
}
