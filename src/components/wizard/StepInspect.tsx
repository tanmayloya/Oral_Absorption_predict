import { useState } from "react";
import { ArrowLeft, Check, CheckCircle2, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatDescriptor } from "@/lib/chemistry";
import { useWizard } from "./wizard-context";

export function StepInspect() {
  const { analysis, setStep } = useWizard();
  const [copied, setCopied] = useState(false);

  if (!analysis) {
    return (
      <section className="panel p-8 text-center">
        <p className="text-sm text-muted-foreground">No validated molecule yet.</p>
        <Button className="mt-4" onClick={() => setStep(0)}>Enter a molecule</Button>
      </section>
    );
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(analysis.canonicalSmiles);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Copy failed. Select the SMILES text and copy it manually.");
    }
  };

  return (
    <section aria-labelledby="s2-title" className="panel p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="s2-title" className="text-2xl font-semibold">Validate &amp; inspect</h2>
        <p className="flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-xs font-medium text-success">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Parsed successfully by RDKit
        </p>
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <div
            role="img"
            aria-label={`2D structure of ${analysis.canonicalSmiles}`}
            className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-md border border-border bg-background p-2 [&>svg]:h-full [&>svg]:w-full"
            dangerouslySetInnerHTML={{ __html: analysis.svg }}
          />
          <div className="mt-4">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Canonical SMILES</p>
            <div className="mt-1.5 flex items-start gap-2">
              <code className="min-w-0 flex-1 break-all rounded-md border border-border bg-background px-3 py-2 font-mono text-xs">
                {analysis.canonicalSmiles}
              </code>
              <Button type="button" variant="outline" size="sm" onClick={copy} aria-label="Copy canonical SMILES">
                {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>
        </div>

        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Calculated properties (RDKit)</p>
          <dl className="mt-2 divide-y divide-border rounded-md border border-border bg-background">
            {analysis.descriptors.map((d) => {
              const text = formatDescriptor(d);
              return (
                <div key={d.key} className="flex items-baseline justify-between gap-4 px-3 py-2 text-sm">
                  <dt className="text-muted-foreground">{d.label}</dt>
                  <dd className={text === "Not available" ? "text-muted-foreground italic" : "font-medium tabular-nums"}>{text}</dd>
                </div>
              );
            })}
          </dl>
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
        <Button type="button" variant="ghost" onClick={() => setStep(0)}>
          <ArrowLeft className="h-4 w-4" aria-hidden /> Back
        </Button>
        <Button type="button" onClick={() => setStep(2)}>Continue to Select Tasks</Button>
      </div>
    </section>
  );
}
