<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Project rules
- RDKit.js is loaded at runtime from `public/rdkit/` via a script tag (`src/lib/rdkit.ts`) so the WASM never enters the SSR bundle.
- Predictions come only from the external API at `VITE_API_BASE_URL` (contract in `src/lib/prediction.ts`); never fabricate or simulate results, and save history only for validated real responses.
- Wizard state lives in `WizardProvider` in the root layout so it survives navigation between pages.
