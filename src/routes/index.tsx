import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Atom, BrainCircuit, Droplets, FlaskConical, ShieldAlert } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { Button } from "@/components/ui/button";
import { ResearchNotice } from "@/components/AppHeader";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "AbsorbIQ — HIA and HOB50 prediction for research molecules" },
      { name: "description", content: "Research platform that predicts Human Intestinal Absorption (HIA) and oral bioavailability (HOB50) from a SMILES string or compound name." },
      { property: "og:title", content: "AbsorbIQ — HIA and HOB50 prediction" },
      { property: "og:description", content: "Validate a molecule with RDKit and request HIA and HOB50 predictions with explanations." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: HomePage,
});

const STEPS = [
  ["Enter Molecule", "Type a SMILES string or look up a compound name in PubChem."],
  ["Validate & Inspect", "RDKit parses the structure, draws it and calculates descriptors."],
  ["Select Tasks", "Choose HIA, HOB50 or both endpoints."],
  ["Results", "Predictions and explanations returned by the prediction service."],
] as const;

const CHIPS = [
  { icon: Droplets, label: "HIA Prediction" },
  { icon: FlaskConical, label: "HOB50 Prediction" },
  { icon: BrainCircuit, label: "Molecular Explainability" },
];

function HomePage() {
  return (
    <main>
      <section className="border-b border-border">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 md:grid-cols-[1.25fr_1fr] md:py-24">
          <div>
            <p className="font-mono text-xs font-medium uppercase tracking-[0.2em] text-primary">Molecular intelligence platform</p>
            <h1 className="mt-4 text-5xl font-semibold tracking-tight sm:text-6xl">
              Absorb<span className="text-primary">IQ</span>
            </h1>
            <p className="mt-4 font-serif text-2xl text-foreground/85 sm:text-3xl">From Molecular Structure to Absorption Insights.</p>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground">
              An ADME-aware research tool that predicts Human Intestinal Absorption (HIA) and Human Oral Bioavailability at a 50% cutoff (HOB50) from a SMILES string or compound name, with explanations when the prediction service provides them.
            </p>
            <ul className="mt-6 flex flex-wrap gap-2" aria-label="Capabilities">
              {CHIPS.map(({ icon: Icon, label }) => (
                <li key={label} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-foreground/80">
                  <Icon className="h-3.5 w-3.5 text-primary" aria-hidden /> {label}
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button asChild size="lg"><Link to="/predict">Start a prediction <ArrowRight className="h-4 w-4" aria-hidden /></Link></Button>
              <Button asChild size="lg" variant="outline"><Link to="/methodology">Read the methodology</Link></Button>
            </div>
            <div className="mt-5"><ResearchNotice /></div>
          </div>
          <div className="relative mx-auto hidden aspect-square w-full max-w-sm md:block" aria-hidden>
            <div className="absolute inset-0 rounded-full border border-border" />
            <div className="absolute inset-[12%] rounded-full border border-dashed border-primary/25" />
            <div className="absolute inset-[24%] rounded-full bg-accent/60" />
            <BrandMark className="absolute inset-[18%] h-[64%] w-[64%]" />
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-20 px-4 py-16 sm:px-6 md:py-20">
        <section aria-labelledby="endpoints">
          <SectionHead eyebrow="Endpoints" id="endpoints" title="What it predicts" />
          <div className="mt-8 grid gap-5 md:grid-cols-2">
            {[
              { code: "HIA", icon: Droplets, title: "Human Intestinal Absorption", text: "Classifies whether a compound is likely to be absorbed through the human intestinal wall — a first gate for orally administered molecules." },
              { code: "HOB50", icon: FlaskConical, title: "Human Oral Bioavailability", text: "Classifies whether the fraction of an oral dose reaching systemic circulation is above or below a 50% cutoff." },
            ].map(({ code, icon: Icon, title, text }) => (
              <article key={code} className="panel flex flex-col p-7">
                <div className="flex items-center justify-between">
                  <span className="rounded-md bg-accent px-2 py-0.5 font-mono text-sm font-medium text-accent-foreground">{code}</span>
                  <Icon className="h-5 w-5 text-primary" aria-hidden />
                </div>
                <h3 className="mt-5 text-xl font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="workflow">
          <SectionHead eyebrow="Workflow" id="workflow" title="Four steps from structure to result" />
          <ol className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="panel relative p-6">
                <span className="flex h-8 w-8 items-center justify-center rounded-full border border-primary font-mono text-sm text-primary">{i + 1}</span>
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="scope" className="grid gap-5 md:grid-cols-2">
          <div className="panel p-7">
            <div className="flex items-center gap-2"><Atom className="h-5 w-5 text-primary" aria-hidden /><h2 id="scope" className="text-xl font-semibold">Scientific scope</h2></div>
            <p className="mt-5 text-xs font-medium uppercase tracking-wider text-muted-foreground">Runs in your browser</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground/80">
              <li>Structure parsing and 2D drawing with RDKit</li>
              <li>Formula, MW, LogP, TPSA, H-bond donors and acceptors, rotatable bonds</li>
              <li>Compound name lookup through PubChem</li>
            </ul>
            <p className="mt-5 text-xs font-medium uppercase tracking-wider text-muted-foreground">Needs the prediction service</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground/80">
              <li>HIA and HOB50 results</li>
              <li>Local and global explanations</li>
            </ul>
            <p className="mt-4 text-sm text-muted-foreground">Results only appear when the service replies. Nothing is simulated.</p>
          </div>
          <div className="panel p-7">
            <div className="flex items-center gap-2"><ShieldAlert className="h-5 w-5 text-primary" aria-hidden /><h2 className="text-xl font-semibold">Intended use and limitations</h2></div>
            <ul className="mt-5 list-disc space-y-2 pl-5 text-sm text-foreground/80">
              <li>For research use only. Not for clinical, diagnostic or medical decisions.</li>
              <li>One molecule per prediction.</li>
              <li>Predictions are most reliable for compounds similar to the model's training data.</li>
              <li>Explanations describe model behaviour, not biological mechanism.</li>
            </ul>
          </div>
        </section>

        <section className="panel flex flex-col items-start gap-5 p-8 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <BrandMark className="h-10 w-10 shrink-0" />
            <div>
              <p className="font-serif text-xl font-semibold">Ready to inspect a molecule?</p>
              <p className="text-sm text-muted-foreground">Start with a SMILES string or a compound name.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="ghost"><Link to="/resources">Resources</Link></Button>
            <Button asChild variant="ghost"><Link to="/history">History</Link></Button>
            <Button asChild><Link to="/predict">Start a prediction</Link></Button>
          </div>
        </section>
      </div>
    </main>
  );
}

function SectionHead({ eyebrow, id, title }: { eyebrow: string; id: string; title: string }) {
  return (
    <div>
      <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">{eyebrow}</p>
      <h2 id={id} className="mt-2 text-3xl font-semibold">{title}</h2>
    </div>
  );
}
