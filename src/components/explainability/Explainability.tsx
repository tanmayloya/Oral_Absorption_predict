import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { HelpCircle } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useRDKit } from "@/hooks/use-rdkit";
import { atomMapUsable, isShapMethod, type GlobalExplanation, type LocalExplanation } from "@/lib/explainability";

const POS = "var(--chart-1)";
const NEG = "var(--chart-2)";
// RGB approximations of --chart-1 / --chart-2 for RDKit atom highlights (RDKit needs RGB 0..1).
const POS_RGB = [0.47, 0.27, 0.39];
const NEG_RGB = [0.24, 0.43, 0.53];
const MAX_BARS = 15;

const fmt = (n: number) => (Math.abs(n) >= 0.001 || n === 0 ? n.toFixed(3) : n.toExponential(2));

function Help({ text, label }: { text: string; label: string }) {
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger type="button" aria-label={label} className="inline-flex rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
          <HelpCircle className="h-3.5 w-3.5" aria-hidden />
        </TooltipTrigger>
        <TooltipContent className="max-w-xs leading-relaxed">{text}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function Unavailable({ children }: { children: React.ReactNode }) {
  return <p className="rounded-md border border-dashed border-border px-3 py-3 text-sm text-muted-foreground">{children}</p>;
}

function SubHeading({ children, help }: { children: React.ReactNode; help?: string }) {
  return (
    <h5 className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
      {children}
      {help && <Help text={help} label={`About ${String(children)}`} />}
    </h5>
  );
}

function Legend({ output }: { output: string }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground" aria-label="Chart legend">
      <li className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-sm" style={{ background: POS }} aria-hidden /> Positive: pushes {output} up
      </li>
      <li className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-sm" style={{ background: NEG }} aria-hidden /> Negative: pushes {output} down
      </li>
    </ul>
  );
}

/* ---------------- Local ---------------- */

function AtomMap({ le, canonicalSmiles }: { le: LocalExplanation; canonicalSmiles: string }) {
  const { rdkit, status } = useRDKit();
  const a = le.atomAttributions;
  const result = useMemo(() => {
    if (!a || !rdkit) return null;
    if (a.canonicalSmiles !== canonicalSmiles) return { error: "The atom scores refer to a different SMILES than this molecule, so they are not shown." };
    const mol = rdkit.get_mol(canonicalSmiles);
    if (!mol) return { error: "The molecule could not be redrawn for atom highlighting." };
    try {
      if (!atomMapUsable(a, canonicalSmiles, mol.get_num_atoms())) return { error: "Atom indices do not match this molecule's atoms, so they are not shown." };
      const max = Math.max(...a.atoms.map((x) => Math.abs(x.attribution))) || 1;
      const colors: Record<number, number[]> = {};
      const radii: Record<number, number> = {};
      for (const x of a.atoms) {
        if (x.attribution === 0) continue;
        const t = Math.abs(x.attribution) / max;
        const base = x.attribution > 0 ? POS_RGB : NEG_RGB;
        colors[x.atomIndex] = base.map((c) => 1 - (1 - c) * (0.25 + 0.75 * t));
        radii[x.atomIndex] = 0.3 + 0.2 * t;
      }
      const svg = mol.get_svg_with_highlights(
        JSON.stringify({ width: 380, height: 280, atoms: Object.keys(colors).map(Number), highlightAtomColors: colors, highlightAtomRadii: radii, bonds: [], clearBackground: false }),
      );
      return { svg };
    } finally {
      mol.delete();
    }
  }, [a, rdkit, canonicalSmiles]);

  if (!a) return <Unavailable>Atom-level contributions are not available from the prediction service.</Unavailable>;
  if (status === "error") return <Unavailable>The chemistry engine failed to load, so atom contributions cannot be drawn.</Unavailable>;
  if (!result) return <p className="text-sm text-muted-foreground">Drawing molecule…</p>;
  if ("error" in result) return <Unavailable>{result.error}</Unavailable>;
  return (
    <figure>
      <div className="flex justify-center rounded-md border border-border bg-card p-2 [&_svg]:h-auto [&_svg]:max-w-full" role="img" aria-label="Molecule with atoms shaded by contribution" dangerouslySetInnerHTML={{ __html: result.svg }} />
      <figcaption className="mt-2 text-xs text-muted-foreground">
        Shade intensity is relative to the largest atom score. Method: {a.method}.
      </figcaption>
    </figure>
  );
}

export function LocalExplainability({ le, canonicalSmiles, taskId }: { le: LocalExplanation | undefined; canonicalSmiles: string; taskId: string }) {
  if (!le) {
    return <Unavailable>Local explanation is not available from the prediction service.</Unavailable>;
  }
  const shap = isShapMethod(le.method);
  const valueName = shap ? "SHAP value" : "Attribution";
  const output = le.explainedOutput ?? "the model output";
  const feats = le.features ?? [];
  const top = [...feats].sort((x, y) => Math.abs(y.attribution) - Math.abs(x.attribution)).slice(0, MAX_BARS).reverse();
  const chartData = [...top].reverse();

  return (
    <div className="space-y-6">
      <p className="text-xs text-muted-foreground">
        Method: <span className="font-medium text-foreground">{le.method}</span>
        {le.explainedOutput && <> · Explains: {le.explainedOutput}</>}
        {le.baseValue !== undefined && <> · Base value: <span className="tabular-nums">{fmt(le.baseValue)}</span></>}
      </p>

      <div className="space-y-3">
        <SubHeading help={`Each bar is how much one feature moved ${output} for this molecule, relative to the base value. Bars are signed: they show direction, not certainty.`}>
          Feature contributions ({valueName})
        </SubHeading>
        {feats.length ? (
          <>
            <Legend output={output} />
            <div style={{ height: chartData.length * 28 + 40 }} className="w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 4 }}>
                  <CartesianGrid horizontal={false} stroke="var(--border)" />
                  <XAxis type="number" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} stroke="var(--border)" />
                  <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 11, fill: "var(--foreground)" }} stroke="var(--border)" interval={0} />
                  <ReferenceLine x={0} stroke="var(--foreground)" strokeOpacity={0.4} />
                  <RTooltip
                    cursor={{ fill: "var(--muted)" }}
                    contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 6, fontSize: 12 }}
                    formatter={(v: number) => [`${v > 0 ? "+" : ""}${fmt(v)} (${v > 0 ? "positive" : v < 0 ? "negative" : "neutral"})`, valueName]}
                  />
                  <Bar dataKey="attribution" isAnimationActive={false}>
                    {chartData.map((d, i) => (
                      <Cell key={`${taskId}-${i}`} fill={d.attribution >= 0 ? POS : NEG} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            {feats.length > MAX_BARS && <p className="text-xs text-muted-foreground">Chart shows the {MAX_BARS} largest of {feats.length} features; the table lists all.</p>}

            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full text-sm">
                <caption className="sr-only">Feature details for {taskId}</caption>
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">Feature</th>
                    <th scope="col" className="px-3 py-2 font-medium">Modality</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Value</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">{valueName}</th>
                    <th scope="col" className="px-3 py-2 font-medium">Direction</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {[...top].reverse().concat(feats.filter((f) => !top.includes(f))).map((f, i) => (
                    <tr key={`${f.name}-${i}`}>
                      <td className="px-3 py-1.5 font-mono text-xs">{f.name}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{f.modality ?? "—"}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{f.value === undefined ? "—" : typeof f.value === "number" ? fmt(f.value) : f.value}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{f.attribution > 0 ? "+" : ""}{fmt(f.attribution)}</td>
                      <td className="px-3 py-1.5">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-sm" style={{ background: f.attribution >= 0 ? POS : NEG }} aria-hidden />
                          {f.attribution > 0 ? "Positive" : f.attribution < 0 ? "Negative" : "Neutral"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <Unavailable>Feature-level contributions are not available from the prediction service.</Unavailable>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <SubHeading help="Share of this prediction's attribution assigned to Mordred descriptors versus the Transformer representation, as computed by the prediction service.">
            Modality contribution
          </SubHeading>
          {le.modalityShares ? (
            <div>
              <div className="flex h-3 overflow-hidden rounded-full border border-border" role="img" aria-label={`Mordred ${(le.modalityShares.mordred * 100).toFixed(1)} percent, Transformer ${(le.modalityShares.transformer * 100).toFixed(1)} percent`}>
                <div style={{ width: `${le.modalityShares.mordred * 100}%`, background: "var(--chart-4)" }} />
                <div style={{ width: `${le.modalityShares.transformer * 100}%`, background: "var(--chart-3)" }} />
              </div>
              <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                <div className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: "var(--chart-4)" }} aria-hidden /><dt>Mordred descriptors</dt><dd className="tabular-nums font-medium">{(le.modalityShares.mordred * 100).toFixed(1)}%</dd></div>
                <div className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: "var(--chart-3)" }} aria-hidden /><dt>Transformer</dt><dd className="tabular-nums font-medium">{(le.modalityShares.transformer * 100).toFixed(1)}%</dd></div>
              </dl>
              <p className="mt-1 text-xs text-muted-foreground">Method: {le.modalityShares.method}</p>
            </div>
          ) : (
            <Unavailable>Modality contribution is not available from the prediction service.</Unavailable>
          )}
        </div>
        <div className="space-y-3">
          <SubHeading help="Atoms shaded by the service's per-atom scores for this molecule. Color shows direction; intensity shows relative size.">
            Atom-level contributions
          </SubHeading>
          {le.atomAttributions && <Legend output={output} />}
          <AtomMap le={le} canonicalSmiles={canonicalSmiles} />
        </div>
      </div>
    </div>
  );
}

/* ---------------- Global ---------------- */

export function GlobalExplainability({ ge, taskId }: { ge: GlobalExplanation | undefined; taskId: string }) {
  if (!ge) return <Unavailable>Global explanation is not available from the prediction service.</Unavailable>;
  const metric = ge.importanceMetric ?? (isShapMethod(ge.method) ? "Importance (SHAP-based)" : "Importance");
  const data = ge.features.slice(0, MAX_BARS);
  const meta: [string, string | undefined][] = [
    ["Reference dataset", ge.datasetName && (ge.datasetVersion ? `${ge.datasetName} (${ge.datasetVersion})` : ge.datasetName)],
    ["Samples", ge.sampleCount?.toLocaleString()],
    ["Model version", ge.modelVersion],
    ["Method", ge.method],
    ["Metric", ge.importanceMetric],
  ];
  return (
    <div className="space-y-4">
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
        {meta.filter(([, v]) => v).map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      <div style={{ height: data.length * 26 + 40 }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 4 }}>
            <CartesianGrid horizontal={false} stroke="var(--border)" />
            <XAxis type="number" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} stroke="var(--border)" />
            <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 11, fill: "var(--foreground)" }} stroke="var(--border)" interval={0} />
            <RTooltip
              cursor={{ fill: "var(--muted)" }}
              contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 6, fontSize: 12 }}
              formatter={(v: number) => [fmt(v), metric]}
            />
            <Bar dataKey="importance" fill="var(--chart-5)" isAnimationActive={false} name={`${taskId} ${metric}`} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {ge.features.length > MAX_BARS && <p className="text-xs text-muted-foreground">Showing the top {MAX_BARS} of {ge.features.length} features.</p>}
    </div>
  );
}

export { Help as ExplainHelp };
