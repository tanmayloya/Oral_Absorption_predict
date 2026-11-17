import { createContext, useContext, useState, type ReactNode } from "react";
import type { MoleculeAnalysis } from "@/lib/chemistry";
import type { TaskId } from "@/lib/prediction";
import type { HistoryRecord } from "@/lib/history";

export interface CompoundSource {
  name: string | null;
  cid: number;
  smiles: string;
}

export type StepIndex = 0 | 1 | 2 | 3;

interface WizardState {
  step: StepIndex;
  setStep: (s: StepIndex) => void;
  smiles: string;
  setSmiles: (s: string) => void;
  analysis: MoleculeAnalysis | null;
  setAnalysis: (a: MoleculeAnalysis | null) => void;
  tasks: TaskId[];
  setTasks: (t: TaskId[]) => void;
  result: HistoryRecord | null;
  setResult: (r: HistoryRecord | null) => void;
  source: CompoundSource | null;
  setSource: (s: CompoundSource | null) => void;
  reset: () => void;
}

const Ctx = createContext<WizardState | null>(null);

// Lives in the root layout so state survives navigating to History/Methodology and back.
export function WizardProvider({ children }: { children: ReactNode }) {
  const [step, setStep] = useState<StepIndex>(0);
  const [smiles, setSmiles] = useState("");
  const [analysis, setAnalysis] = useState<MoleculeAnalysis | null>(null);
  const [tasks, setTasks] = useState<TaskId[]>(["HIA", "HOB50"]);
  const [result, setResult] = useState<HistoryRecord | null>(null);
  const [source, setSource] = useState<CompoundSource | null>(null);
  const reset = () => {
    setSource(null);
    setStep(0);
    setSmiles("");
    setAnalysis(null);
    setTasks(["HIA", "HOB50"]);
    setResult(null);
  };
  return (
    <Ctx.Provider value={{ step, setStep, smiles, setSmiles, analysis, setAnalysis, tasks, setTasks, result, setResult, source, setSource, reset }}>
      {children}
    </Ctx.Provider>
  );
}

export function useWizard() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWizard must be used inside WizardProvider");
  return v;
}
