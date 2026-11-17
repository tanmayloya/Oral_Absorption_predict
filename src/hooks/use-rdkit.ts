import { useCallback, useEffect, useState } from "react";
import type { RDKitModule } from "@/lib/rdkit";
import { loadRDKit } from "@/lib/rdkit";

export type RDKitStatus = "loading" | "ready" | "error";

export function useRDKit() {
  const [status, setStatus] = useState<RDKitStatus>("loading");
  const [rdkit, setRdkit] = useState<RDKitModule | null>(null);
  const [error, setError] = useState<string | null>(null);

  const start = useCallback(() => {
    let alive = true;
    setStatus("loading");
    setError(null);
    loadRDKit().then(
      (m) => {
        if (!alive) return;
        setRdkit(m);
        setStatus("ready");
      },
      (e: unknown) => {
        if (!alive) return;
        setError(e instanceof Error ? e.message : String(e));
        setStatus("error");
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => start(), [start]);

  return { status, rdkit, error, retry: start };
}
