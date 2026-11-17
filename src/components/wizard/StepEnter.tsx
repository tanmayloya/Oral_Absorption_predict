import { useState } from "react";
import { AlertCircle, Check, ExternalLink, HelpCircle, Loader2, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { useRDKit } from "@/hooks/use-rdkit";
import { analyzeSmiles, EXAMPLES, MAX_SMILES_LENGTH } from "@/lib/chemistry";
import { NameSearchError, pubchemCompoundUrl, searchCompoundByName, smilesKindLabel, type CompoundCandidate } from "@/lib/name-search";
import { useWizard } from "./wizard-context";

type NameStatus = "idle" | "loading" | "error" | "done";

export function StepEnter() {
  const { smiles, setSmiles, setAnalysis, setStep, analysis, setResult, source, setSource } = useWizard();
  const [tab, setTab] = useState<"smiles" | "name">("smiles");
  const { status, rdkit, error: loadError, retry } = useRDKit();
  const [error, setError] = useState<string | null>(null);

  // "Search by name" state
  const [nameQuery, setNameQuery] = useState("");
  const [nameStatus, setNameStatus] = useState<NameStatus>("idle");
  const [nameError, setNameError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<CompoundCandidate[] | null>(null);
  const [selectedCid, setSelectedCid] = useState<number | null>(null);

  const selected = candidates?.find((c) => c.cid === selectedCid) ?? null;

  const onChange = (v: string) => {
    setSmiles(v);
    setError(null);
  };

  const validate = () => {
    const value = smiles.trim();
    if (!value) return setError("Enter a SMILES string before continuing.");
    if (/\s/.test(value)) return setError("SMILES strings cannot contain spaces or line breaks. Enter a single molecule.");
    if (value.length > MAX_SMILES_LENGTH) return setError(`SMILES is longer than ${MAX_SMILES_LENGTH} characters.`);
    if (!rdkit) return setError("The chemistry engine is not available, so this SMILES cannot be validated.");
    try {
      const a = analyzeSmiles(rdkit, value);
      // If the molecule changed, previous results no longer apply.
      if (analysis?.originalSmiles !== a.originalSmiles) setResult(null);
      setAnalysis(a);
      setStep(1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not parse this SMILES string.");
    }
  };

  const onNameChange = (v: string) => {
    setNameQuery(v);
    // Editing the name invalidates any previous resolution.
    setNameStatus("idle");
    setNameError(null);
    setCandidates(null);
    setSelectedCid(null);
  };

  const searchName = async () => {
    const q = nameQuery.trim();
    if (!q) {
      setNameError("Enter a molecule name before searching.");
      return;
    }
    setNameStatus("loading");
    setNameError(null);
    setCandidates(null);
    setSelectedCid(null);
    try {
      const found = await searchCompoundByName(q);
      setCandidates(found);
      setNameStatus("done");
      // Never auto-select: the user must pick a candidate and confirm it explicitly.
    } catch (e) {
      setNameStatus("error");
      setNameError(
        e instanceof NameSearchError ? e.message : "The compound database lookup failed unexpectedly. Try again.",
      );
    }
  };

  // Only after an explicit confirmation is the resolved SMILES placed into the
  // SMILES input, where the existing RDKit validation flow takes over.
  const confirmCandidate = () => {
    if (!selected) return;
    setSmiles(selected.smiles);
    setSource({ name: selected.title, cid: selected.cid, smiles: selected.smiles });
    setError(null);
    setTab("smiles");
  };

  return (
    <section aria-labelledby="s1-title" className="panel p-6 sm:p-8">
      <h2 id="s1-title" className="text-2xl font-semibold">Enter molecule</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Provide a single molecule as a SMILES string, or look one up by name in the PubChem compound database. The
        SMILES is parsed locally in your browser with RDKit.
      </p>

      {status === "loading" && (
        <p role="status" className="mt-5 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading chemistry engine (RDKit)…
        </p>
      )}
      {status === "error" && (
        <Alert variant="destructive" className="mt-5">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Chemistry validation unavailable</AlertTitle>
          <AlertDescription>
            <p>RDKit could not be loaded ({loadError}). SMILES validation is disabled until it loads; nothing will be reported as valid without it.</p>
            <Button variant="outline" size="sm" className="mt-2" onClick={retry}>Retry loading</Button>
          </AlertDescription>
        </Alert>
      )}

      <Tabs value={tab} onValueChange={(v) => setTab(v as "smiles" | "name")} className="mt-6">
        <TabsList>
          <TabsTrigger value="smiles">Enter SMILES</TabsTrigger>
          <TabsTrigger value="name">Search by name</TabsTrigger>
        </TabsList>

        <TabsContent value="smiles">
          <div className="flex items-center justify-between">
            <Label htmlFor="smiles">SMILES string</Label>
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="ghost" size="sm" className="h-auto gap-1 px-1 py-0.5 text-primary">
                  <HelpCircle className="h-4 w-4" aria-hidden /> What is a SMILES string?
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>What is a SMILES string?</DialogTitle>
                  <DialogDescription>A plain-text way to write a molecule.</DialogDescription>
                </DialogHeader>
                <div className="space-y-3 text-sm leading-relaxed">
                  <p>SMILES (Simplified Molecular-Input Line-Entry System) describes a molecule's atoms and bonds as one line of text, so software can read it.</p>
                  <ul className="list-disc space-y-1 pl-5">
                    <li>Letters are atoms: <code className="font-mono">C</code> carbon, <code className="font-mono">N</code> nitrogen, <code className="font-mono">O</code> oxygen.</li>
                    <li><code className="font-mono">=</code> is a double bond; lowercase letters such as <code className="font-mono">c</code> are aromatic atoms.</li>
                    <li>Parentheses show branches; matching digits close rings.</li>
                  </ul>
                  <p>Example: aspirin is <code className="font-mono break-all">CC(=O)Oc1ccccc1C(=O)O</code>.</p>
                </div>
              </DialogContent>
            </Dialog>
          </div>
          <Textarea
            id="smiles"
            value={smiles}
            onChange={(e) => onChange(e.target.value)}
            maxLength={MAX_SMILES_LENGTH}
            rows={4}
            spellCheck={false}
            autoComplete="off"
            placeholder="e.g. CC(=O)Oc1ccccc1C(=O)O"
            aria-invalid={!!error}
            aria-describedby="smiles-help smiles-error"
            className="mt-2 resize-y bg-background font-mono text-sm"
          />
          <div id="smiles-help" className="mt-1.5 flex items-start justify-between gap-4 text-xs text-muted-foreground">
            <span id="smiles-error" role="alert" className={error ? "text-destructive" : ""}>{error}</span>
            <span className="shrink-0 tabular-nums" aria-live="off">{smiles.length} / {MAX_SMILES_LENGTH}</span>
          </div>

          {source && (
            <div className="mt-3 rounded-md border border-border bg-muted/40 p-3 text-xs">
              <p>
                From PubChem: <span className="font-medium">{source.name ?? `Compound ${source.cid}`}</span> ·{" "}
                <a href={pubchemCompoundUrl(source.cid)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-primary underline underline-offset-2">
                  CID {source.cid}
                  <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              </p>
              {smiles.trim() !== source.smiles && (
                <p className="mt-1 text-muted-foreground">You have edited the SMILES since it was retrieved, so it may no longer match this record.</p>
              )}
              <Button type="button" variant="ghost" size="sm" className="mt-1 h-auto px-1 py-0.5" onClick={() => setSource(null)}>
                Remove attribution
              </Button>
            </div>
          )}

          <div className="mt-5">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Examples</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {EXAMPLES.map((ex) => (
                <Button key={ex.name} type="button" variant="outline" size="sm" onClick={() => { setSource(null); onChange(ex.smiles); }}>
                  {ex.name}
                </Button>
              ))}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="name">
          <Label htmlFor="name-search">Molecule name</Label>
          <p className="mt-1 text-xs text-muted-foreground">
            Searches PubChem, the free compound database from the U.S. National Institutes of Health. Common, drug and
            IUPAC names usually work (e.g. aspirin, paracetamol, ibuprofen).
          </p>
          <div className="mt-2 flex gap-2">
            <Input
              id="name-search"
              value={nameQuery}
              onChange={(e) => onNameChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void searchName();
              }}
              placeholder="e.g. Aspirin"
              autoComplete="off"
              aria-invalid={!!nameError}
              aria-describedby="name-help name-error"
              className="bg-background"
            />
            <Button type="button" variant="secondary" onClick={() => void searchName()} disabled={nameStatus === "loading" || !nameQuery.trim()}>
              {nameStatus === "loading" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />}
              Search
            </Button>
          </div>
          <div id="name-help" className="mt-1.5 min-h-4 text-xs text-muted-foreground">
            <span id="name-error" role="alert" className={nameError ? "text-destructive" : ""}>{nameError}</span>
          </div>

          {nameStatus === "loading" && (
            <p role="status" className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Searching PubChem…
            </p>
          )}
          {nameStatus === "error" && (
            <Alert variant="destructive" className="mt-4">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Lookup failed</AlertTitle>
              <AlertDescription>
                <p>{nameError}</p>
                <Button variant="outline" size="sm" className="mt-2" onClick={() => void searchName()}>Retry search</Button>
              </AlertDescription>
            </Alert>
          )}
          {nameStatus === "done" && candidates !== null && candidates.length === 0 && (
            <Alert className="mt-4">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>No compound found</AlertTitle>
              <AlertDescription>
                PubChem has no compound matching “{nameQuery.trim()}”. Check the spelling, try a different name (common,
                drug or IUPAC), or enter the SMILES directly.
              </AlertDescription>
            </Alert>
          )}
          {nameStatus === "done" && candidates !== null && candidates.length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {candidates.length === 1 ? "1 compound found — select it to confirm" : `${candidates.length} compounds found — select one to confirm`}
              </p>
              <ul className="mt-2 space-y-2" role="listbox" aria-label="Matching compounds">
                {candidates.map((c) => {
                  const active = c.cid === selectedCid;
                  return (
                    <li key={c.cid}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => setSelectedCid(c.cid)}
                        className={cn(
                          "w-full rounded-md border border-border bg-background p-3 text-left transition-colors",
                          active ? "border-primary ring-1 ring-primary" : "hover:border-primary/50",
                        )}
                      >
                        <span className="flex items-start justify-between gap-3">
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{c.title ?? `PubChem compound ${c.cid}`}</span>
                            <span className="mt-0.5 block text-xs text-muted-foreground">
                              CID {c.cid}
                              {c.formula ? ` · ${c.formula}` : ""}
                              {c.iupacName && c.iupacName !== c.title ? ` · ${c.iupacName}` : ""}
                            </span>
                            {c.synonyms.length > 0 && (
                              <span className="mt-0.5 block text-xs text-muted-foreground">Also known as: {c.synonyms.join(", ")}</span>
                            )}
                            <span className="mt-1 block break-all font-mono text-xs text-muted-foreground">
                              {smilesKindLabel(c.smilesKind)}: {c.smiles}
                            </span>
                          </span>
                          {active && <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              {selected && (
                <div className="mt-4 rounded-md border border-border bg-muted/40 p-4">
                  <p className="text-sm font-medium">Confirm this compound</p>
                  <p className="mt-1 break-all font-mono text-xs">{selected.smiles}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {smilesKindLabel(selected.smilesKind)} for {selected.title ?? "the selected compound"} · Source:{" "}
                    <a
                      href={pubchemCompoundUrl(selected.cid)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 text-primary underline underline-offset-2"
                    >
                      PubChem CID {selected.cid}
                      <ExternalLink className="h-3 w-3" aria-hidden />
                    </a>
                  </p>
                  <Button type="button" size="sm" className="mt-3" onClick={confirmCandidate}>
                    Use this molecule
                  </Button>
                  <p className="mt-2 text-xs text-muted-foreground">
                    This fills the SMILES box and switches to the “Enter SMILES” tab, where you can edit it before RDKit validates it.
                    Nothing is treated as validated until RDKit parses it.
                  </p>
                </div>
              )}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
        <Button type="button" variant="ghost" onClick={() => { setSource(null); onChange(""); }} disabled={!smiles}>
          <X className="h-4 w-4" aria-hidden /> Clear
        </Button>
        <Button type="button" onClick={validate} disabled={status !== "ready" || !smiles.trim()}>
          Validate &amp; Next
        </Button>
      </div>
    </section>
  );
}
