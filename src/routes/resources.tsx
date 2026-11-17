import { createFileRoute, Link } from "@tanstack/react-router";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { ResearchNotice } from "@/components/AppHeader";

export const Route = createFileRoute("/resources")({
  head: () => ({
    meta: [
      { title: "Resources — OralAbsPredict+" },
      { name: "description", content: "Definitions and quick help for SMILES, descriptors, HIA and HOB50." },
      { property: "og:title", content: "Resources — OralAbsPredict+" },
      { property: "og:description", content: "Glossary and help for the OralAbsPredict+ workflow." },
    ],
  }),
  component: Resources,
});

const glossary: [string, string][] = [
  ["SMILES", "A one-line text notation for a molecule's atoms and bonds. Example: aspirin is CC(=O)Oc1ccccc1C(=O)O."],
  ["Canonical SMILES", "A standardised SMILES written by RDKit so that the same molecule always gives the same string."],
  ["HIA", "Human Intestinal Absorption: whether a compound is likely absorbed through the human intestine."],
  ["HOB50", "Human Oral Bioavailability classified with a 50% cutoff."],
  ["Molecular weight", "Mass of one mole of the molecule, in g/mol."],
  ["LogP", "A calculated (Crippen) measure of lipophilicity: how a molecule partitions between oil and water."],
  ["TPSA", "Topological polar surface area: the surface contributed by polar atoms, in Å²."],
  ["H-bond donors / acceptors", "Counts of groups that can donate or accept hydrogen bonds."],
  ["Rotatable bonds", "Single, non-ring bonds that allow rotation; a rough measure of flexibility."],
  ["Heavy atoms", "All atoms except hydrogen."],
];

function Resources() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-semibold">Resources</h1>
      <p className="mt-1"><ResearchNotice /></p>

      <h2 className="mt-8 text-xl font-semibold">Glossary</h2>
      <Accordion type="multiple" className="panel mt-3 px-4">
        {glossary.map(([term, def]) => (
          <AccordionItem key={term} value={term}>
            <AccordionTrigger className="text-left">{term}</AccordionTrigger>
            <AccordionContent className="text-muted-foreground">{def}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>

      <h2 className="mt-10 text-xl font-semibold">Troubleshooting</h2>
      <ul className="mt-3 space-y-3 text-sm leading-relaxed">
        <li><strong>SMILES rejected:</strong> check for unmatched brackets or ring-closure digits, and that the input is one molecule without spaces.</li>
        <li><strong>“Prediction service not connected”:</strong> HIA and HOB50 inference needs the Python model API. Set <code className="font-mono">VITE_API_BASE_URL</code> as described in the project README.</li>
        <li><strong>Where are my results?</strong> Successful predictions are saved only in this browser; see <Link to="/history" className="text-primary underline underline-offset-2">History</Link>.</li>
      </ul>
      <p className="mt-8 text-sm"><Link to="/methodology" className="text-primary underline underline-offset-2">Read the methodology</Link></p>
    </main>
  );
}
