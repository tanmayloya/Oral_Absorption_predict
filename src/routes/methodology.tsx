import { createFileRoute } from "@tanstack/react-router";
import { ResearchNotice } from "@/components/AppHeader";

export const Route = createFileRoute("/methodology")({
  head: () => ({
    meta: [
      { title: "Methodology — OralAbsPredict+" },
      { name: "description", content: "How OralAbsPredict+ parses SMILES, computes descriptors and frames HIA and HOB50 prediction." },
      { property: "og:title", content: "Methodology — OralAbsPredict+" },
      { property: "og:description", content: "SMILES parsing, molecular descriptors and the ADME-aware Transformer concept." },
    ],
  }),
  component: Methodology,
});

const sections = [
  {
    title: "SMILES parsing",
    body: "Your input is parsed in the browser by RDKit (WebAssembly). Input that RDKit cannot parse is rejected. For valid input the app shows a 2D depiction and a canonical SMILES, a normalised string that is the same for equivalent ways of writing a molecule.",
  },
  {
    title: "Molecular descriptors",
    body: "RDKit calculates descriptors from the parsed structure: molecular formula and weight, Crippen LogP, topological polar surface area (TPSA), hydrogen-bond donors and acceptors, rotatable bonds and heavy-atom count. These are physicochemical properties commonly considered in ADME work. Values RDKit does not return are shown as not available.",
  },
  {
    title: "ADME-aware Transformer concept",
    body: "The planned prediction model reads the molecular string with a Transformer and combines that representation with molecular descriptors, so that absorption-relevant chemistry informs the output. Inference runs in a separate Python model service; this frontend sends it the SMILES and descriptors and displays only what the service returns.",
  },
  {
    title: "Endpoints: HIA and HOB50",
    body: "HIA (Human Intestinal Absorption) classifies whether a molecule is likely absorbed through the intestine. HOB50 classifies human oral bioavailability using a 50% cutoff. Both are reported as returned by the model service.",
  },
];

function Methodology() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-semibold">Methodology</h1>
      <p className="mt-1"><ResearchNotice /></p>
      <div className="mt-8 space-y-8">
        {sections.map((s) => (
          <section key={s.title} aria-labelledby={s.title.replace(/\W+/g, "-")}>
            <h2 id={s.title.replace(/\W+/g, "-")} className="text-xl font-semibold">{s.title}</h2>
            <p className="mt-2 leading-relaxed text-foreground/85">{s.body}</p>
          </section>
        ))}
      </div>
      <p className="panel mt-10 p-4 text-sm text-muted-foreground">
        This page describes the approach only. It makes no claims about model accuracy; predictions are research estimates and must not guide clinical or medical decisions.
      </p>
    </main>
  );
}
