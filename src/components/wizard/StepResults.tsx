import { ArrowLeft, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ResultView } from "@/components/ResultView";
import { getApiBaseUrl } from "@/lib/prediction";
import { useWizard } from "./wizard-context";

export function StepResults() {
  const { result, reset, setStep } = useWizard();
  return (
    <section aria-labelledby="s4-title" className="panel p-6 sm:p-8">
      <h2 id="s4-title" className="mb-6 text-2xl font-semibold">Results</h2>
      {result ? (
        <ResultView record={result} onNew={reset} />
      ) : (
        <div className="flex flex-col items-center px-4 py-10 text-center">
          <FlaskConical className="h-8 w-8 text-muted-foreground" aria-hidden />
          <h3 className="mt-3 text-lg font-semibold">No prediction results</h3>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            {getApiBaseUrl()
              ? "Results appear here after a successful response from the prediction service. Run a prediction from the Select Tasks step."
              : "The prediction service is not connected, so no HIA or HOB50 results exist. Connect the Python model API through VITE_API_BASE_URL (see README) and run a prediction."}
          </p>
          <div className="mt-6 flex gap-2">
            <Button variant="ghost" onClick={() => setStep(2)}>
              <ArrowLeft className="h-4 w-4" aria-hidden /> Back to tasks
            </Button>
            <Button onClick={reset}>New Prediction</Button>
          </div>
        </div>
      )}
    </section>
  );
}
