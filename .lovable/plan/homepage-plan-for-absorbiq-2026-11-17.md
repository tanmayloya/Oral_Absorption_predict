# Homepage plan for AbsorbIQ

## What's there now
- Opening the site (`/`) goes straight into the prediction wizard. There is no homepage yet.
- The top bar has Predict (`/`), History, Methodology and Resources. The logo also links to `/`.
- History's empty screen has a "Start a prediction" button that points to `/`.
- Colours and fonts: warm ivory background, muted plum accent, charcoal text, IBM Plex Sans and Mono, Source Serif 4 for headings, and a shared `panel` card style.
- The app is still called "OralAbsPredict+" in the top bar, page titles and README.

## What I'll build
Move the wizard to its own page at `/predict` (it works exactly as it does now) and put a new homepage at `/`.

Homepage sections, top to bottom, all plain text with no decorative images:
1. **Opening**: the platform name, one sentence saying it predicts HIA and HOB50 from a SMILES string or a compound name, and a "Start a prediction" button plus a "Read the methodology" link. Research-use notice under the button.
2. **What it predicts**: two short definitions side by side. HIA is Human Intestinal Absorption. HOB50 is Human Oral Bioavailability, classified at a 50% cutoff.
3. **How it works**: the same four steps the wizard uses (Enter Molecule, Validate & Inspect, Select Tasks, Results), one line each, numbered like the progress bar.
4. **Scientific scope**: what runs in your browser (structure checking, 2D drawing and descriptors with RDKit, name lookup through PubChem), and what needs the prediction service (HIA/HOB50 results, local and global explanations). States plainly that results only appear when the service replies.
5. **Limitations and intended use**: research use only, not for clinical decisions; one molecule at a time; the model's applicability is limited to its training data. No accuracy figures.
6. **Closing**: a short "Start a prediction" button and links to Resources and History.

No numbers, accuracy claims, comparisons, validation claims, testimonials or partner logos.

## Navigation changes
- Top bar: logo goes to Home. Links become Home, Predict (`/predict`), History, Methodology, Resources.
- History's "Start a prediction" button and the 404 page's button point to `/predict` and `/`.

## Name
I'll show **AbsorbIQ** on the homepage, in the top bar and in page titles, keeping the plum "IQ" accent. I'll only rename it in the README if you ask. Tell me if you'd rather keep "OralAbsPredict+" for now.

## What I won't touch
- The wizard steps, wizard state, chemistry and prediction code, name search, results and explainability, history storage, the Methodology and Resources pages, the colours and fonts, and the existing tests' logic.

## Technical details
- New `src/routes/predict.tsx`: the current `PredictPage` body moved from `index.tsx`, with its own `head()`.
- Rewrite `src/routes/index.tsx` as the homepage, with its own title, description, og tags and twitter card. No og:image.
- Edit `src/components/AppHeader.tsx` (links and brand text), `src/routes/history.tsx` (empty-state link to `/predict`), and the `__root.tsx` default title and brand meta.
- `WizardProvider` stays in the root layout, so wizard progress survives going Home and back.
- Add a routing test that `/predict` matches its own route. The existing `/` test stays.
- Use only existing tokens, the `panel` utility and shadcn Button. No new colours.
