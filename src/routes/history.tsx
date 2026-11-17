import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronDown, History as HistoryIcon, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ResultView } from "@/components/ResultView";
import { clearHistory, deleteHistory, readHistory, type HistoryRecord } from "@/lib/history";

export const Route = createFileRoute("/history")({
  head: () => ({
    meta: [
      { title: "History — OralAbsPredict+" },
      { name: "description", content: "Successful HIA and HOB50 predictions saved in this browser." },
      { property: "og:title", content: "History — OralAbsPredict+" },
      { property: "og:description", content: "Locally saved prediction records." },
    ],
  }),
  component: HistoryPage,
});

function HistoryPage() {
  const [items, setItems] = useState<HistoryRecord[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => setItems(readHistory()), []);

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">Prediction history</h1>
          <p className="mt-1 text-sm text-muted-foreground">Successful predictions from the model service, stored only in this browser.</p>
        </div>
        {items && items.length > 0 && (
          <Button variant="outline" size="sm" onClick={() => { if (confirm("Delete all saved predictions?")) { clearHistory(); setItems([]); } }}>
            <Trash2 className="h-4 w-4" aria-hidden /> Clear all
          </Button>
        )}
      </div>

      {items === null ? (
        <p role="status" className="mt-8 text-sm text-muted-foreground">Loading…</p>
      ) : items.length === 0 ? (
        <div className="panel mt-8 flex flex-col items-center px-6 py-14 text-center">
          <HistoryIcon className="h-8 w-8 text-muted-foreground" aria-hidden />
          <h2 className="mt-3 text-lg font-semibold">No predictions yet</h2>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">Records appear here after the prediction service returns a successful result.</p>
          <Button asChild className="mt-6"><Link to="/predict">Start a prediction</Link></Button>
        </div>
      ) : (
        <ul className="mt-8 space-y-3">
          {items.map((r) => (
            <li key={r.id} className="panel">
              <div className="flex items-center gap-3 p-4">
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-ring"
                  aria-expanded={open === r.id}
                  onClick={() => setOpen(open === r.id ? null : r.id)}
                >
                  <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open === r.id ? "rotate-180" : ""}`} aria-hidden />
                  <span className="min-w-0">
                    <span className="block truncate font-mono text-sm">{r.canonicalSmiles}</span>
                    <span className="block text-xs text-muted-foreground">
                      {new Date(r.createdAt).toLocaleString()} · {r.tasks.map((t) => `${t}: ${r.response.results[t]?.label ?? "—"}`).join(" · ")}
                    </span>
                  </span>
                </button>
                <Button variant="ghost" size="icon" aria-label="Delete record" onClick={() => { deleteHistory(r.id); setItems(readHistory()); }}>
                  <Trash2 className="h-4 w-4" aria-hidden />
                </Button>
              </div>
              {open === r.id && <div className="border-t border-border p-5"><ResultView record={r} /></div>}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
