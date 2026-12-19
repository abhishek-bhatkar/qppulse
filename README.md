# QPPulse — MIPS QRDA-III Score Predictor & Care-Gap Simulator

Browser-first AWS Amplify hackathon tool. Load a CMS MIPS QRDA-III XML export, inspect submission blockers, predict the 2026 MIPS composite score, and simulate care-gap closures before the submission deadline. XML parsing is local; no PHI leaves the page.

> Synthetic / public CMS data demo — XML parsed locally in your browser; not official CMS scoring advice or HIPAA-covered.

## Problem

Small and mid-size practices get their QRDA-III eCQM export late in the performance year. They need to know:

- Will the composite clear the 75.0 performance threshold?
- Which submission defects block the file?
- Which care-gap closures buy the most composite points for the least work?
- What changes next performance year?

QPPulse answers these from **real public CMS data** in one screen. Decision-support demo, not a CMS-certified scoring engine.

## Features

- **Local XML parsing.** Drop a QRDA-III file, use the file picker, or load one of three one-click synthetic samples. Nothing uploads. File must be `.xml`, non-empty, and at most 20 MB.
- **Pre-Check Inspector.** Structured `fail` (blocker), `warn`, `pass` findings. Checks: XML well-formedness; HL7 v3 namespace; QRDA-III templates; reporting parameters; EHR Certification ID; full-year reporting period; denominator/numerator bounds; case minimum 20; data completeness warning; topped-out cap; inverse measures; unknown eCQM UUIDs.
- **2026 score prediction.** Exact CMS 2026 eCQM point rules from real benchmark percentiles:
  - Direct measures: linear decile interpolation; 1.0-point floor below 1st percentile; 10 points at or above 90th percentile.
  - Inverse measures: mirrored deciles; lower rates score higher.
  - Partial decile fractions round to tenths and truncate at 0.9.
  - Topped-out 7.0-point cap when `isToppedOutByProgram` is true and cap is not removed for `electronicHealthRecord`.
  - Top six measures by points count toward 60-point Quality maximum; ties break by ascending measure ID.
  - No benchmark, eligible count under 20, or data completeness under 75% gives 0 points; small-practice toggle applies 3-point floor instead.
  - Unknown or ambiguous multi-strata UUIDs never score guessed points.
- **Composite gauge.** Simulated composite vs 75.0 cliff, baseline score, payment adjustment, raw quality points, gap to threshold.
- **Scenario controls.** PI, IA, Cost score sliders; Quality / PI / IA / Cost weight sliders; small-practice toggle; reset. Non-100 weight sums normalize and flag.
- **Care-gap simulator.** Per-measure closure sliders (direct measures add NUMER; inverse subtract). Shows score change, top-six swaps, capped measures, **Highest-ROI Opportunity** pill with one-click apply. Ranking recomputes after each change.
- **Part B revenue impact estimator.** Enter estimated Part B fee-for-service revenue to translate predicted payment adjustment percentage into dollars, with scenario range.
- **Tabs.**
  - `Overview & Simulator`: gauge, ROI callout, measure cards, scenario controls, category chart, revenue estimator.
  - `Pre-Check Inspector`: blockers, warnings, passed checks, parsed file details, findings list.
  - `Year-over-Year / 2027 Readiness`: per-measure 2027 mapping, CMS-ID changes, core-measure flags, 2026 to 2027 diff, CMS-data facts vs general policy reminders.
- **Export Action Plan.** Downloads Markdown action plan listing current score, blockers, priority measures, planned closures, assumptions.
- **Data Source footer.** Shows the fetched CMS commit, performance year, benchmark year, data completeness threshold, case minimum, source files, and `_meta` snapshot notes.

## Quickstart

Requires Node.js 20 or newer.

```bash
npm install
npm run dev        # local dev server (Vite)
npm test           # Vitest unit tests
npm run typecheck  # tsc --noEmit
npm run build      # typecheck + production bundle in dist/
npm run preview    # serve the production build
npm run sync:cms   # refresh the CMS snapshot from GitHub
```

Generated snapshot is committed at `public/data/ecqm-compact.json`; after `npm install`, the app works with no network for the data sync. `npm run dev` and `npm run preview` serve it locally. `npm test` runs 107 tests over the real snapshot and synthetic samples.

## Data source and sync

Data comes from [`CMSgov/qpp-measures-data`](https://github.com/CMSgov/qpp-measures-data). Committed snapshot fetched from branch `develop`, commit `396bac604090bf0d14244a225fb480410aed6b1b` (2026-12-19).

`npm run sync:cms` runs `scripts/fetch-cms-data.mjs`: downloads these files, prints counts, writes `public/data/ecqm-compact.json`.

| File | Snapshot role |
| --- | --- |
| `measures/2026/measures-data.json` | eCQM metadata: 49 eCQMs with `eMeasureUuid` and `electronicHealthRecord` submission method |
| `benchmarks/2026.json` | Real 2026 EHR percentiles: 36 of 49 eCQMs have one; 13 do not |
| `measures/2025/measures-data.json` | Comparison-year metadata |
| `benchmarks/2025.json` | Comparison-year benchmarks (optional) |
| `measures/2027/measures-data.json` | Next-year metadata: 367 quality measures, 80 core measures |
| `benchmarks/2027.json` | Requested as optional; **not published at fetch time** |

No CMS value is invented; derived fields are labeled. Sync pulls current `develop` tip, so later runs can produce a different commit SHA. Review the diff before committing a refreshed snapshot.

### Snapshot shape and caveats

- `measures` keyed by uppercase `eMeasureUuid`; `indexes.byMeasureId` maps measure IDs like `005` to UUIDs; `indexes.byCmsId` maps CMS IDs like `CMS135v14`.
- CMS 2026 benchmarks publish a `percentiles` object (keys `1`, `10`, ..., `90`, `99`), not a `deciles` array. QPPulse stores `percentiles` verbatim and scores from it; `deciles` array is a derived p10..p90 view flagged `decilesDerived: true`.
- Benchmarks filtered to `submissionMethod = "electronicHealthRecord"` because QRDA-III reports eCQMs. 13 eCQMs without EHR benchmark: 102, 112, 113, 205, 338, 340, 462, 476, 481, 488, 494, 514, 515; they show as `no-benchmark`.
- 7.0-point cap applies only when benchmark has `isToppedOutByProgram = true` and measure's `sevenPointCapRemoved` does not include `electronicHealthRecord`. Measure 143 is topped out but cap removed, so can earn 10 points.
- Measure 130 capped at 7.0 points for EHR under 2026 data.
- 2027 file exists but publishes **no `eMeasureUuid` values** and **no 2027 benchmark file** exists yet. Readiness limited to measure presence, CMS ID changes, core-measure metadata. QPPulse does not predict 2027 scores.
- Some CMS IDs change in 2027: e.g. 001 `CMS122v14` to `CMS122v15`; 130 `CMS68v15` to `CMS68v16`.
- Missing measure in 2027 file: readiness tab reports absent from fetched 2027 file. Data fact, not legal determination that CMS retired it.

## Scoring model and limits

Engine in `src/core/`: pure TypeScript, no React imports; testable and reusable.

| Module | Responsibility |
| --- | --- |
| `types.ts` | Shared data, scoring, simulation, validation, readiness types |
| `qrdaParser.ts` | DOMParser QRDA-III XML reader; extracts UUIDs, populations, reporting period, EHR Certification ID from nested `ASSERTION` / `MSRAGG` observations |
| `validator.ts` | Structural and measure-level pre-check findings |
| `scorer.ts` | CMS 2026 point rules, top-six selection, normalized weights, composite, payment adjustment, small-practice and completeness floors |
| `simulator.ts` | Care-gap closure application, top-six swap tracking, ROI ranking |
| `readiness2027.ts` | 2026 to 2027 comparison and policy reminders, separated by source |

Default scenario options:

- Weights: Quality 30, PI 25, IA 15, Cost 30. Category scores: PI 80, IA 60, Cost 70.
- Payment threshold 75.0; data completeness 100%; case minimum 20; small practice off.

Payment adjustment model:

| Condition | Adjustment |
| --- | --- |
| At or above 75.0 | `+9 × (composite − 75) / 25` percent, up to +9% |
| Below 75.0 | Linear from 0% at 75.0 to −9% at 25% of threshold (18.75), then flat −9% |
| Custom threshold `T` | Scales the same way; floor at `0.25 × T` |

Important limits:

- Independent implementation of published 2026 eCQM scoring rules for demonstration. **Not official CMS scoring advice.**
- QRDA-III does not carry all-payer data completeness. Validator warns and assumes 100% until you confirm; use scenario controls to test lower values.
- PI, IA, and Cost scores are user-entered scenario assumptions, not from QRDA-III. Category weight mix is also a scenario assumption unless it matches your practice's final CMS weight.
- Part B estimator is a simple linear illustration of payment adjustment times entered revenue. Ignores collection periods, claim-level detail, other Medicare payment rules.
- Pre-check validation is a useful subset of QRDA-III structural checks; not full official HL7 QRDA-III schema or Schematron validation; does not replace your certified EHR's submission validation.
- XML parser is designed for synthetic samples and typical Category I eCQM exports. Test your own vendor exports before relying on it.
- App never sends XML anywhere. Demo is not a HIPAA-covered entity or business associate and is not offered as HIPAA-compliant service. Do not use real PHI.

## Synthetic samples

`public/samples/` contains three fabricated QRDA-III files with real CMS 2026 eMeasure UUIDs and placeholder EHR Certification ID (`0015E00DEMO0001`):

| Sample | Default composite | Highlights |
| --- | ---: | --- |
| `at-risk-primary-care.xml` | 71.7 | Below cliff. One closure on 377 adds +3.6 composite points and crosses to 75.3. |
| `submission-blockers.xml` | 59.55 | 4 validation blockers, 1 warning; shows blocked-measure handling. |
| `high-performer.xml` | 80.0 | Full 60 quality points; shows 7.0-point cap, top-six tie-break, 2027 removal. |

See `public/samples/README.md` for per-measure counts, scores, findings, caveats. Samples are not real patient records, contain no PHI, and are not CMS-submission-ready.

## Privacy and synthetic data note

- QRDA-III XML is read with browser `DOMParser`; stays in memory on the page.
- No analytics, telemetry, or upload endpoint in code.
- Only network requests: same-origin requests for static CMS snapshot and sample XML files.
- Three sample files are synthetic; counts are invented. Only CMS measure metadata, UUIDs, and benchmarks are real.
- `npm run sync:cms` makes outbound GitHub requests only when run manually; browser app does not call GitHub.

## AWS Amplify deployment (hackathon)

Static Vite single-page app hosted on **AWS Amplify Gen 3** (free Basic plan). Build config lives in [amplify.jsonc](amplify.jsonc) (`npm ci`, `npm run build`, output directory `dist`).

### AWS Agent Toolkit proof and live URL

- Live production URL: https://qppulse.amplify.app (HTTP 200 verified for `/`, `/data/ecqm-compact.json`, and `/samples/at-risk-primary-care.xml`)
- Live preview URL: https://preview-by23--qppulse.amplify.app
- AWS Agent Toolkit proof:
  - [aws-cli-version.txt](docs/proof/aws-cli-version.txt) (`aws-cli/2.44.5`)
  - [aws-agent-toolkit-amplify-skill.txt](docs/proof/aws-agent-toolkit-amplify-skill.txt) (`aws-amplify (v3)` installed via `aws agent-toolkit add-skill --skill-name aws-amplify`)
  - [amplify-create.txt](docs/proof/amplify-create.txt) (`aws amplifygen3 create --name qppulse`)
  - [amplify-deploy-preview.txt](docs/proof/amplify-deploy-preview.txt) (`aws amplifygen3 deploy` → deployment `q5chrnu8x4`)
  - [amplify-deploy-production.txt](docs/proof/amplify-deploy-production.txt) (`aws amplifygen3 deploy -e production` → deployment `jr09abfcds`)
- Amplify app / region / deployments: `qppulse` (Gen 3 identifies apps by name and ARN, no separate Gen 2 app ID) / `ap-south-1` / `production` (`jr09abfcds`), `preview` (`q5chrnu8x4`)

## Architecture

- **Root:** `index.html`; `package.json`; `vite.config.ts` (Vite + Vitest jsdom config); `tsconfig.json` (single root config for src + vite config); `tailwind.config.js`.
- **Scripts:** `scripts/fetch-cms-data.mjs` (`npm run sync:cms` → `public/data/ecqm-compact.json`).
- **Public:** `public/data/ecqm-compact.json` (committed real CMS snapshot); `public/samples/` (three synthetic QRDA-III XML files + README).
- **Src:** `src/main.tsx`; `src/App.tsx` (state, data loading, tabs, export); `src/index.css` (Tailwind layers, design-system classes); `src/core/` (pure TypeScript engine, no React imports): `types.ts`, `qrdaParser.ts`, `validator.ts`, `scorer.ts`, `simulator.ts`, `readiness2027.ts`, `__tests__/` (Vitest suites + fixtures); `src/lib/`: `constants.ts` (disclaimer, sample list), `format.ts`, `actionPlan.ts` (Markdown export builder); `src/components/`: Banner, UploadBar, CompositeGauge, ScoreHero, RoiCallout, RevenueEstimator, CategoryChart, ScenarioControls, MeasureCard, PreCheckInspector, Readiness2027, DataFooter.

Design choices:

- React 19, Vite 8, TypeScript 7, Tailwind CSS 3.4.
- `recharts` draws the category chart; `lucide-react` supplies icons.
- `CategoryChart` (Recharts) is lazy-loaded via `React.lazy` + `Suspense`, splitting the chart into its own chunk with zero Vite chunk-size warnings (`index.js` ~363 KB / ~108 KB gzip, `CategoryChart` ~417 KB / ~118 KB gzip).
- All engine logic is deterministic and covered by unit tests. State is held in `App.tsx`; no global store is needed.

## Tests

```bash
npm test
```

Coverage includes:

- Parser: real samples, nested assertions, missing values, malformed XML, non-QRDA roots, duplicate strata.
- Validator: blocker, warning, pass findings across all three samples and edge cases.
- Scorer: rounding helpers, direct and inverse percentiles, real 2026 benchmarks (005 and 001), 7.0-point cap versus cap removal, top-six tie-break, weights normalization, payment adjustment, case minimum, completeness floor, zero denominator, missing counts, unknown and ambiguous UUIDs, lowercase UUID input.
- Simulator: closure clamping for direct and inverse measures, sample baselines, top-six swaps, ROI ranking and classification, weight effects, immutability.
