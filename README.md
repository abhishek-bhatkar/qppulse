# QPPulse — MIPS QRDA-III Score Predictor & Care-Gap Simulator

Browser-first AWS Amplify Gen 3 app that parses CMS MIPS QRDA-III XML exports locally, flags potential submission blockers, estimates 2026 composite scores (Quality, PI, IA, Cost), and simulates care-gap closures. Live at **https://qppulse.amplify.app**.

Uploaded files start with only the scores QPPulse can calculate from the XML. If a weighted category is missing, the MIPS score stays **Incomplete**. Choose **Add estimates** to apply the suggested values for the listed categories, then adjust them under **Scoring assumptions**. Payment impact, recommended actions, and plan exports become available once the score is complete. Each new upload clears prior estimates. Demo samples start with estimates enabled.

> Synthetic / public CMS data demo — XML parsed locally in your browser; not official CMS scoring advice or HIPAA-covered.

Built on public CMS 2026 data to help answer four late-year questions across its views: whether your composite clears the `75.0` threshold, which defects block submission, which care-gap closures deliver the highest ROI, and what changes in 2027.

## What it does

- **Local browser QRDA-III parsing:** drop a file, pick one, or load a synthetic sample (`.xml`, non-empty, `≤ 20 MB`); zero upload and zero PHI leaves the page.
- **2026 Quality scoring & simulation:** real EHR percentile scoring, Top-6 selection (Outcome/High-Priority rules, all submitted measures kept visible), topped-out caps, care-gap closure sliders with Highest-ROI ranking, and a Part B revenue estimator.
- **PI & IA scoring:** Promoting Interoperability and Improvement Activities scoring, Active Engagement badges, CMS 2026 exclusions and HIE rules, plus read-only what-if toggles (excluded from exported CMS JSON).
- **Small-practice mode:** `3`-pt measure floor, `+6` Quality bonus (capped at `60`), `1` IA activity, and automatic `40/0/30/30` PI reweighting when PI is omitted.
- **Inspection & exports:** `Score & Simulator`, `File Check`, and `2027 Preview` views; a category score chart under **View category scores** in the MIPS Score card; CSV and Markdown action plans; and print/PDF output. File Check also offers a client-side CMS `qpp.json` export in its technical details.

## Quickstart

Requires Node.js 20.19 or newer in the 20.x release line, or Node.js 22.12 or newer. Committed snapshots in `public/data/` let the app run without fetching CMS data after dependencies are installed.

```bash
npm install
npm run dev        # local dev server (Vite)
npm test           # Vitest unit tests
npm run typecheck  # tsc --noEmit
npm run build      # typecheck + production bundle in dist/
npm run preview    # serve the production build
npm run sync:cms   # refresh both CMS snapshots from GitHub
```

## Synthetic samples

Fabricated QRDA-III files in `public/samples/` using real CMS 2026 IDs/UUIDs and placeholder EHR Certification ID `0015E00DEMO0001` (removed in `submission-blockers.xml`). No PHI; not CMS-submission-ready.

| Sample | Default composite | Highlights |
| --- | ---: | --- |
| `at-risk-primary-care.xml` | `71.7 → 75.3` | Default. 7 Quality measures; 1 closure on `377` lifts score from `71.7` across the cliff to `75.3`. |
| `submission-blockers.xml` | `59.55` | 4 blockers (missing cert ID, `134` NUMER > eligible, `236` case min `< 20`, unknown UUID) + 1 warning. |
| `high-performer.xml` | `80.0` | 8 Quality measures, `60/60` pts; `7.0` cap (`130`), Top-6 tie-break (`378`), 2027 absence (`378`). |
| `complete-with-pi-ia.xml` | `81.7` | 7 Quality + 10 PI (`96.0`: `91.0` base + `5` bonus, incl. `PI_PHCDRR_1_PROD` Level 2 & `PI_EP_2_EX_1` PDMP exclusion) + 2 IA (`100.0`). |

See [`public/samples/README.md`](public/samples/README.md) for per-measure counts and findings (covers the first three Quality-only files).

## AWS Amplify Gen 3 deployment

Static Vite SPA on **AWS Amplify Gen 3** (free Basic plan, region `ap-south-1`), configured by [`amplify.jsonc`](amplify.jsonc) (`npm ci`, `npm run build`, output `dist`).

- **Production:** https://qppulse.amplify.app (the initial proof log documents deployment `jr09abfcds`).
- **Preview:** https://preview-by23--qppulse.amplify.app (`q5chrnu8x4`).
- **Native Git deploys** (connected to `https://github.com/abhishek-bhatkar/qppulse`): `production` tracks `main` (`PUSH` trigger — deploys on push or PR merge to `main`); `preview` tracks no branches (nothing builds on PRs or other branches).
- **AWS Agent Toolkit proof:**
  - [aws-cli-version.txt](docs/proof/aws-cli-version.txt) (`aws-cli/2.44.5`)
  - [aws-agent-toolkit-amplify-skill.txt](docs/proof/aws-agent-toolkit-amplify-skill.txt) (`aws-amplify (v3)` installed via `aws agent-toolkit add-skill --skill-name aws-amplify`)
  - [amplify-create.txt](docs/proof/amplify-create.txt) (`aws amplifygen3 create --name qppulse`)
  - [amplify-deploy-preview.txt](docs/proof/amplify-deploy-preview.txt) (`aws amplifygen3 deploy` → deployment `q5chrnu8x4`)
  - [amplify-deploy-production.txt](docs/proof/amplify-deploy-production.txt) (`aws amplifygen3 deploy -e production` → deployment `jr09abfcds`)

## Documentation

- [`docs/scoring-and-rules.md`](docs/scoring-and-rules.md) — MIPS 2026 scoring math, Top-6, PI/IA, exclusions, small-practice rules, limits & caveats
- [`docs/cms-data-and-compliance.md`](docs/cms-data-and-compliance.md) — CMS data snapshots, QRDA-III IG template OIDs, `qpp.json` parity, submission formats & deadline
- [`docs/architecture.md`](docs/architecture.md) — Repo layout, module inventory, build chunks, tests & lint

## Privacy & tests

- XML is parsed in-memory with browser `DOMParser`; no analytics, telemetry, or upload endpoint exists, and the browser fetches only same-origin static files.
- Run `npm test` for the test suite and `npx oxlint src` for linting.
