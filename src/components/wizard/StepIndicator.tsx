import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

const STEPS = ["Enter Molecule", "Validate & Inspect", "Select Tasks", "Results"];

export function StepIndicator({ current }: { current: number }) {
  return (
    <ol aria-label="Prediction progress" className="grid grid-cols-4 gap-2">
      {STEPS.map((label, i) => {
        const state = i < current ? "done" : i === current ? "current" : "upcoming";
        return (
          <li key={label} aria-current={state === "current" ? "step" : undefined} className="flex flex-col gap-2">
            <div className={cn("h-1 rounded-full", state === "upcoming" ? "bg-border" : "bg-primary")} />
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium",
                  state === "done" && "border-primary bg-primary text-primary-foreground",
                  state === "current" && "border-primary text-primary",
                  state === "upcoming" && "border-border text-muted-foreground",
                )}
              >
                {state === "done" ? <Check className="h-3.5 w-3.5" aria-hidden /> : i + 1}
              </span>
              <span className={cn("hidden text-sm sm:inline", state === "upcoming" ? "text-muted-foreground" : "font-medium")}>
                {label}
              </span>
              <span className="sr-only">({state === "done" ? "completed" : state})</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
