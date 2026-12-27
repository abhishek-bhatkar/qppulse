# QPPulse — MIPS QRDA-III Score Predictor & Care-Gap Simulator

QPPulse models 2026 Traditional MIPS individual reporting with synthetic QRDA-III files. The browser reads XML locally. Use [the demo](https://qppulse.amplify.app) for education only. Do not load real patient data.

Opening XML takes you to **QRDA-III Analysis**. Review reported counts, rates, PI and IA responses, and local diagnostics. Export a text report or choose **Simulate improvements**. The original file and its report stay unchanged.

**Score Simulator** opens by default for demo samples. For an uploaded file, review the suggested values and choose **Add estimates** to fill missing baseline categories. The simulator compares edits with a fixed baseline that uses original counts, standard weights, and assumed coverage. **Reset simulation** restores that starting point. Opening another file clears prior edits and estimate choices.

> Synthetic / public CMS data demo — XML parsed locally in your browser; not official CMS scoring advice or HIPAA-covered.

See the [2026 CMS control register](docs/cms-controls.md) for supported scenarios, unresolved checks and verification instructions.

## Try the target planner

Open **At-risk clinic** and choose **Find my path to 75**. The planner finds the fewest additional care gaps needed to reach the modeled threshold under the current assumptions. Select **Simulate plan** to apply the changes. In the starting sample, one closure raises Measure 377 from 1.0 to 8.2 points, replaces Measure 001 in the Top 6 and moves the estimated composite from 71.7 to 75.3.

The planner counts gaps across measures. A patient may have several gaps. It compares combinations locally in a browser worker, preserves existing edits and verifies the result with the simulator. It reports an unknown minimum if the search would require more than 2,048 additional closures or duplicate measure IDs have conflicting required-slot classifications.

## What it does

- **Local browser QRDA-III parsing:** drop a file, pick one, or load a synthetic sample (`.xml`, non-empty, `≤ 20 MB`); zero upload and zero PHI leaves the page.
- **2026 Quality scoring & simulation:** real EHR percentile scoring, Top-6 selection (Outcome/High-Priority rules, all submitted measures kept visible), topped-out caps, care-gap closure sliders with Highest-ROI ranking, and a Part B revenue estimator.
- **PI and IA** use provisional calculations. Separate reporting, active engagement, exclusions and activity documentation require independent confirmation.
- **Small-practice mode** models the Quality bonus, one IA activity and PI reweighting. Select the qualifying PI submission option only for that scenario.
- **Score Simulator** exports CSV, Markdown and print plans for planning only. QPPulse never sends data to CMS.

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

Select **QPP JSON demo** and choose **Export QPP JSON (demo)** at the top of QRDA-III Analysis. The download includes all seven reported measures. The simulator selects up to six for scoring. Neither simulated counts nor estimated categories enter the JSON.

Conversion supports full-year 2026 individual Traditional MIPS Quality files with supported single-rate, single-stratum eCQMs. For uploaded XML, confirm a uniform end-to-end reporting status before export. Review notices alone do not prevent conversion. Structural errors, unsupported categories or ambiguous data block the entire export. The download includes provider identifiers. Use synthetic data only. Passing local checks does not establish CMS acceptance.

| Sample | Default composite | Highlights |
| --- | ---: | --- |
| `verified-quality.xml` | Conversion demo | Seven Quality measures checked against the CMS converter. Never submit demo output. |
| `at-risk-primary-care.xml` | `71.7 → 75.3` | Default. 7 Quality measures; 1 closure on `377` lifts score from `71.7` across the cliff to `75.3`. |
| `submission-blockers.xml` | Unavailable | Invalid counts, missing certification and unknown measure block modeling. The low case count is a warning. |
| `high-performer.xml` | `80.0` | 8 Quality measures, `60/60` pts; `7.0` cap (`130`), Top-6 tie-break (`378`), 2027 absence (`378`). |
| `complete-with-pi-ia.xml` | `81.7` | 7 Quality + 10 PI (`96.0`: `91.0` base + `5` bonus, incl. `PI_PHCDRR_1_PROD` Level 2 & `PI_EP_2_EX_1` PDMP exclusion) + 2 IA (`100.0`). |

See [`public/samples/README.md`](public/samples/README.md) for per-measure counts and findings (covers the three simulator Quality files).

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
- [CMS data and validation](docs/cms-data-and-compliance.md) covers reference snapshots and reporting limitations.
- [`docs/architecture.md`](docs/architecture.md) — Repo layout, module inventory, build chunks, tests & lint

## Privacy & tests

- XML is parsed in-memory with browser `DOMParser`; no analytics, telemetry, or upload endpoint exists, and the browser fetches only same-origin static files.
- Run `npm test` for the test suite and `npx oxlint src` for linting.

## License

QPPulse's original code is available under the [MIT License](LICENSE). Third-party dependencies, data and specifications remain subject to their respective terms. See [CMS sources and limitations](docs/cms-data-and-compliance.md).
