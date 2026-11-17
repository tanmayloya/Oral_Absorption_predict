import type { PredictionResponse, TaskId } from "./prediction";
import type { Descriptor } from "./chemistry";

export interface HistoryRecord {
  id: string;
  createdAt: string;
  originalSmiles: string;
  canonicalSmiles: string;
  formula: string | null;
  tasks: TaskId[];
  descriptors: Descriptor[];
  response: PredictionResponse;
}

const KEY = "oralabspredict.history.v1";

export function readHistory(): HistoryRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** Only call with a validated, real backend response. */
export function saveHistory(r: HistoryRecord) {
  const all = [r, ...readHistory()].slice(0, 200);
  localStorage.setItem(KEY, JSON.stringify(all));
}

export function deleteHistory(id: string) {
  localStorage.setItem(KEY, JSON.stringify(readHistory().filter((r) => r.id !== id)));
}

export function clearHistory() {
  localStorage.removeItem(KEY);
}

export function exportSummary(r: HistoryRecord) {
  const blob = new Blob([JSON.stringify(r, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `oralabspredict-${r.createdAt.slice(0, 19).replace(/[:T]/g, "-")}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
