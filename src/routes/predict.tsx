import { createFileRoute } from "@tanstack/react-router";
import { ResearchNotice } from "@/components/AppHeader";
import { StepIndicator } from "@/components/wizard/StepIndicator";
import { StepEnter } from "@/components/wizard/StepEnter";
import { StepInspect } from "@/components/wizard/StepInspect";
import { StepTasks } from "@/components/wizard/StepTasks";
import { StepResults } from "@/components/wizard/StepResults";
import { useWizard } from "@/components/wizard/wizard-context";

export const Route = createFileRoute("/predict")({
  head: () => ({
    meta: [
      { title: "Predict — AbsorbIQ" },
      { name: "description", content: "Validate a SMILES string with RDKit and predict HIA and HOB50 oral absorption endpoints." },
      { property: "og:title", content: "Predict — AbsorbIQ" },
      { property: "og:description", content: "Step-by-step HIA and HOB50 prediction workflow for research molecules." },
    ],
  }),
  component: PredictPage,
});

function PredictPage() {
  const { step } = useWizard();
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-6">
        <h1 className="text-3xl font-semibold">Oral absorption prediction</h1>
        <div className="mt-1"><ResearchNotice /></div>
      </div>
      <div className="mb-8"><StepIndicator current={step} /></div>
      {step === 0 && <StepEnter />}
      {step === 1 && <StepInspect />}
      {step === 2 && <StepTasks />}
      {step === 3 && <StepResults />}
    </main>
  );
}
