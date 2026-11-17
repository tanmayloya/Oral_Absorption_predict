// Browser-only RDKit.js loader. The WASM build is served from /public/rdkit
// (copied from node_modules/@rdkit/rdkit/dist) and loaded via a script tag so
// it never enters the SSR bundle.
import type { MainModule } from "@rdkit/rdkit";
export type RDKitModule = MainModule;

declare global {
  interface Window {
    initRDKitModule?: (opts?: { locateFile?: (f: string) => string }) => Promise<RDKitModule>;
  }
}

let promise: Promise<RDKitModule> | null = null;

export function loadRDKit(): Promise<RDKitModule> {
  if (typeof window === "undefined") return Promise.reject(new Error("RDKit is browser-only"));
  if (promise) return promise;
  promise = new Promise<RDKitModule>((resolve, reject) => {
    const start = () => {
      if (!window.initRDKitModule) return reject(new Error("RDKit script did not initialise"));
      window
        .initRDKitModule({ locateFile: () => "/rdkit/RDKit_minimal.wasm" })
        .then(resolve, reject);
    };
    if (window.initRDKitModule) return start();
    const s = document.createElement("script");
    s.src = "/rdkit/RDKit_minimal.js";
    s.async = true;
    s.onload = start;
    s.onerror = () => reject(new Error("Could not download the RDKit chemistry engine"));
    document.head.appendChild(s);
  }).catch((e) => {
    promise = null; // allow retry
    throw e;
  });
  return promise;
}
