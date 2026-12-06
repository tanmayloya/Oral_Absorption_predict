import { Download, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { exportSummary, type HistoryRecord } from "@/lib/history";
import { TASKS, type TaskResult } from "@/lib/prediction";
import { ExplainHelp, GlobalExplainability, LocalExplainability } from "@/components/explainability/Explainability";

const NA = "Explanation is not available from the prediction service.";

function TaskSection({id,name,r,canonicalSmiles,}: {id: string;name: string;r: TaskResult;canonicalSmiles: string;}) {
  return (
    <article
      aria-labelledby={`res-${id}`}
      className="rounded-md border border-border bg-background p-5"
    >
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={`res-${id}`} className="text-xl font-semibold">
          {id}{" "}
          <span className="text-sm font-normal text-muted-foreground">
            {name}
          </span>
        </h3>
      </header>

      <dl className="mt-4 grid gap-4 sm:grid-cols-3">
        <div>
          <dt className="text-xs uppercase tracking-wider text-muted-foreground">
            Classification
          </dt>
          <dd className="mt-1 text-lg font-semibold text-primary">
            {r.label}
          </dd>
        </div>

        {r.probability !== undefined && (
          <div>
            <dt className="text-xs uppercase tracking-wider text-muted-foreground">
              Probability
            </dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">
              {(r.probability * 100).toFixed(1)}%
            </dd>
          </div>
        )}

        {r.confidence !== undefined && (
          <div>
            <dt className="text-xs uppercase tracking-wider text-muted-foreground">
              Confidence
            </dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">
              {(r.confidence * 100).toFixed(1)}%
            </dd>
          </div>
        )}
      </dl>

      {/* ---------------------------------------------------------
          Main result tabs
          --------------------------------------------------------- */}

      <Tabs defaultValue="explanation" className="mt-5">
        <TabsList>
          <TabsTrigger value="explanation">Explanation</TabsTrigger>
          <TabsTrigger value="local-shap">Local SHAP</TabsTrigger>
          <TabsTrigger value="global-shap">Global SHAP</TabsTrigger>
        </TabsList>

        {/* -------------------------------------------------------
            Explanation tab
            Existing Explanation / Key Features / Interpretation
            tabs are preserved exactly.
            ------------------------------------------------------- */}

        <TabsContent value="explanation" className="mt-3">
          <Tabs defaultValue="explanation">
            <TabsContent
              value="explanation"
              className="mt-3 text-sm leading-relaxed">
              {r.explanation ?? (
                <span className="text-muted-foreground">{NA}</span>
              )}
            </TabsContent>

            <TabsContent value="features" className="mt-3 text-sm">
              {r.keyFeatures ? (
                <ul className="divide-y divide-border rounded-md border border-border">
                  {r.keyFeatures.map((f, i) => (
                    <li
                      key={`${f.name}-${i}`}
                      className="flex justify-between gap-4 px-3 py-2"
                    >
                      <span>{f.name}</span>

                      <span className="tabular-nums text-muted-foreground">
                        {f.value !== undefined && (
                          <span>{String(f.value)}</span>
                        )}

                        {f.contribution !== undefined && (
                          <span className="ml-3">
                            contribution {f.contribution}
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="text-muted-foreground">{NA}</span>
              )}
            </TabsContent>

            <TabsContent
              value="interpretation"
              className="mt-3 text-sm leading-relaxed"
            >
              {r.interpretation ?? (
                <span className="text-muted-foreground">{NA}</span>
              )}
            </TabsContent>
          </Tabs>
        </TabsContent>

        {/* -------------------------------------------------------
            Local SHAP tab
            Existing LocalExplainability component is unchanged.
            ------------------------------------------------------- */}

        <TabsContent value="local-shap" className="mt-3">
          <section
            aria-labelledby={`local-${id}`}
            className="border-t border-border pt-5"
          >
            <h4
              id={`local-${id}`}
              className="flex items-center gap-1.5 text-base font-semibold"
            >
              Local explainability{" "}
              <span className="text-sm font-normal text-muted-foreground">
                · this molecule, {id}
              </span>

              <ExplainHelp
                label="About local explainability"
                text="Local explanations describe why the model gave this specific molecule its result for this task. They do not describe the model in general."
              />
            </h4>

            <div className="mt-3">
              <LocalExplainability
                le={r.localExplanation}
                canonicalSmiles={canonicalSmiles}
                taskId={id}
              />
            </div>
          </section>
        </TabsContent>

        {/* -------------------------------------------------------
            Global SHAP tab
            Existing GlobalExplainability component is unchanged.
            ------------------------------------------------------- */}

        <TabsContent value="global-shap" className="mt-3">
          <section
            aria-labelledby={`global-${id}`}
            className="rounded-md border border-border bg-muted/40 p-4"
          >
            <h4
              id={`global-${id}`}
              className="flex items-center gap-1.5 text-base font-semibold"
            >
              Global explainability{" "}
              <span className="text-sm font-normal text-muted-foreground">
                · model behaviour, {id}
              </span>

              <ExplainHelp
                label="About global explainability"
                text="Global importance summarises which features the model relies on across a whole reference dataset. It is not an explanation of this molecule."
              />
            </h4>

            <p className="mt-1 text-xs text-muted-foreground">
              Aggregate behaviour across a reference dataset — not an
              explanation of this individual molecule.
            </p>

            <div className="mt-3">
              <GlobalExplainability
                ge={r.globalExplanation}
                taskId={id}
              />
            </div>
          </section>
        </TabsContent>
      </Tabs>
    </article>
  );
}

export function ResultView({ record, onNew }: { record: HistoryRecord; onNew?: () => void }) {
  return (
    <div>
      <div className="grid gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <dl className="space-y-3 text-sm">
          <div>
            <dt className="text-xs uppercase tracking-wider text-muted-foreground">Canonical SMILES</dt>
            <dd className="mt-1 break-all font-mono text-xs">{record.canonicalSmiles}</dd>
          </div>
          {record.formula && (
            <div>
              <dt className="text-xs uppercase tracking-wider text-muted-foreground">Formula</dt>
              <dd className="mt-1">{record.formula}</dd>
            </div>
          )}
          <div>
            <dt className="text-xs uppercase tracking-wider text-muted-foreground">Predicted</dt>
            <dd className="mt-1">{new Date(record.createdAt).toLocaleString()}</dd>
          </div>
          {record.response.modelVersion && (
            <div>
              <dt className="text-xs uppercase tracking-wider text-muted-foreground">Model version</dt>
              <dd className="mt-1">{record.response.modelVersion}</dd>
            </div>
          )}
        </dl>
        <div className="space-y-4">
          {TASKS.filter((t) => record.response.results[t.id]).map((t) => (
            <TaskSection key={t.id} id={t.id} name={t.name} r={record.response.results[t.id]!} canonicalSmiles={record.canonicalSmiles} />
          ))}
        </div>
      </div>
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
        <Button type="button" variant="outline" onClick={() => exportSummary(record)}>
          <Download className="h-4 w-4" aria-hidden /> Export summary (JSON)
        </Button>
        {onNew && (
          <Button type="button" onClick={onNew}>
            <Plus className="h-4 w-4" aria-hidden /> New Prediction
          </Button>
        )}
      </div>
    </div>
  );
}
