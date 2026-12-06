import { useRef, useState } from "react";
import { AlertCircle, ArrowLeft, Loader2, PlugZap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { getApiBaseUrl, PredictionError, requestPrediction, TASKS, type TaskId } from "@/lib/prediction";
import { saveHistory, type HistoryRecord } from "@/lib/history";
import { useWizard } from "./wizard-context";
function createHistoryId(): string {
  if (typeof crypto !== "undefined" &&
      typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  // Fallback for local network HTTP environments
  return `history-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
export function StepTasks() {
  const { analysis, tasks, setTasks, setStep, setResult } = useWizard();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<PredictionError | null>(null);
  const inFlight = useRef(false);
  const configured = !!getApiBaseUrl();

  if (!analysis) {
    return (
      <section className="panel p-8 text-center">
        <p className="text-sm text-muted-foreground">Validate a molecule first.</p>
        <Button className="mt-4" onClick={() => setStep(0)}>Enter a molecule</Button>
      </section>
    );
  }

  const toggle = (id: TaskId, on: boolean) => {
    setError(null);
    setTasks(on ? TASKS.map((t) => t.id).filter((t) => t === id || tasks.includes(t)) : tasks.filter((t) => t !== id));
  };

  const run = async () => {
    if (inFlight.current || tasks.length === 0) return;
    if (!configured) {
      setError(new PredictionError("Prediction service not connected.", "not_configured"));
      return;
    }
    inFlight.current = true;
    setRunning(true);
    setError(null);
    try {
      const response = await requestPrediction({
        original_smiles: analysis.originalSmiles,
        canonical_smiles: analysis.canonicalSmiles,
        selected_tasks: tasks,
        descriptors: analysis.rawDescriptors,
      });
      const record: HistoryRecord = {
        id: createHistoryId(),
        createdAt: new Date().toISOString(),
        originalSmiles: analysis.originalSmiles,
        canonicalSmiles: analysis.canonicalSmiles,
        formula: analysis.formula,
        tasks,
        descriptors: analysis.descriptors,
        response,
      };
      try {
        saveHistory(record);
      } catch {
        /* storage full/blocked: result still shown */
      }
      setResult(record);
      setStep(3);
    } catch (e) {
    console.error("Prediction workflow failed:", e);
    setError(
     e instanceof PredictionError
        ? e
        : new PredictionError(
           e instanceof Error ? e.message : "Unexpected prediction error.",
          "network"
          )
      );
    } finally {
      inFlight.current = false;
      setRunning(false);
    }
  };

  return (
    <section aria-labelledby="s3-title" className="panel p-6 sm:p-8">
      <h2 id="s3-title" className="text-2xl font-semibold">Select tasks</h2>
      <p className="mt-1 text-sm text-muted-foreground">Choose which endpoints to predict for this molecule. At least one is required.</p>

      <fieldset className="mt-6 space-y-3" disabled={running}>
        <legend className="sr-only">Prediction tasks</legend>
        {TASKS.map((t) => {
          const checked = tasks.includes(t.id);
          return (
            <label
              key={t.id}
              htmlFor={`task-${t.id}`}
              className={cn(
                "flex cursor-pointer items-start gap-4 rounded-md border p-4 transition-colors",
                checked ? "border-primary bg-accent/50" : "border-border bg-background hover:bg-secondary",
              )}
            >
              <Checkbox id={`task-${t.id}`} checked={checked} onCheckedChange={(v) => toggle(t.id, v === true)} className="mt-1" />
              <span>
                <span className="block font-serif text-lg font-semibold">{t.id}</span>
                <span className="block text-sm font-medium">{t.id === "HIA" ? "Human Intestinal Absorption." : "Human Oral Bioavailability classification using the 50% cutoff."}</span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{t.definition}</span>
              </span>
            </label>
          );
        })}
      </fieldset>
      {tasks.length === 0 && (
        <p role="alert" className="mt-3 text-sm text-destructive">Select at least one task to run a prediction.</p>
      )}

      {!configured && !error && (
        <p className="mt-5 flex items-start gap-2 text-xs text-muted-foreground">
          <PlugZap className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          No prediction service is configured (VITE_API_BASE_URL). Running a prediction will report this rather than produce a result.
        </p>
      )}

      {error && (
        <Alert variant={error.kind === "not_configured" ? "default" : "destructive"} className="mt-5" role="alert">
          {error.kind === "not_configured" ? <PlugZap className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          <AlertTitle>
            {error.kind === "not_configured" && "Prediction service not connected"}
            {error.kind === "network" && "Prediction service unreachable"}
            {error.kind === "http" && "Prediction service returned an error"}
            {error.kind === "malformed" && "Unexpected response from prediction service"}
          </AlertTitle>
          <AlertDescription>
            {error.kind === "not_configured" ? (
              <p>
                Chemistry validation in this app works, but trained HIA/HOB50 inference still needs the Python model API. Set{" "}
                <code className="font-mono">VITE_API_BASE_URL</code> to its address and restart the dev server. No result has been generated.
              </p>
            ) : (
              <p>{error.message}</p>
            )}
          </AlertDescription>
        </Alert>
      )}

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
        <Button type="button" variant="ghost" onClick={() => setStep(1)} disabled={running}>
          <ArrowLeft className="h-4 w-4" aria-hidden /> Back
        </Button>
        <Button type="button" onClick={run} disabled={running || tasks.length === 0}>
          {running && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {running ? "Running prediction…" : "Run Prediction"}
        </Button>
      </div>
    </section>
  );
}
