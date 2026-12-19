# QPPulse — MIPS QRDA-III Score Predictor & Care-Gap Simulator

QPPulse is a browser-first tool for the AWS Amplify hackathon. Load a CMS MIPS QRDA-III XML export, inspect it for submission blockers, predict the 2026 MIPS composite score, and simulate care-gap closures before the submission deadline. The XML is parsed locally in the browser. No PHI leaves the page.

> Synthetic / public CMS data demo — XML parsed locally in your browser; not official CMS scoring advice or HIPAA-covered.

## Problem

Small and mid-size practices get their QRDA-III eCQM export late in the performance year. They need to know:

- Will the composite score clear the 75.0 performance threshold?
- Which submission defects will block the file?
- Which care-gap closures will buy the most composite points for the least work?
- What changes in the next performance year?

QPPulse answers these questions from **real public CMS data** in one screen. It is a decision-support demo. It is not a CMS-certified scoring engine.

## Features

- **Local XML parsing.** Drop a QRDA-III file, use the file picker, or load one of three one-click synthetic samples. Nothing is uploaded. File must be `.xml`, non-empty, and at most 20 MB.
- **Pre-Check Inspector.** Structured findings with `fail` (blocker), `warn`, and `pass` levels. Checks include XML well-formedness, HL7 v3 namespace, QRDA-III templates, reporting parameters, EHR Certification ID, full-year reporting period, denominator and numerator bounds, case minimum of 20, data completeness warning, topped-out cap, inverse measures, and unknown eCQM UUIDs.
- **2026 score prediction.** Exact CMS 2026 eCQM point rules from real benchmark percentiles:
  - Direct measures: linear decile interpolation, 1.0-point floor below the 1st percentile, 10 points at or above the 90th percentile.
  - Inverse measures: mirrored deciles; lower rates score higher.
  - Partial decile fractions round to tenths and truncate at 0.9.
  - Topped-out 7.0-point cap when `isToppedOutByProgram` is true and the cap is not removed for `electronicHealthRecord`.
  - Top six measures by points count toward the 60-point Quality maximum. Ties break by ascending measure ID.
  - No benchmark, eligible count under 20, or data completeness under 75% gives 0 points. The small-practice toggle applies the 3-point floor instead.
  - Unknown or ambiguous multi-strata UUIDs never score guessed points.
- **Composite gauge.** Shows the simulated composite against the 75.0 cliff, the baseline score, the payment adjustment, raw quality points, and the gap to threshold.
- **Scenario controls.** Sliders for PI, IA, and Cost category scores, weight sliders for Quality / PI / IA / Cost, small-practice toggle, and reset. Non-100 weight sums are normalized and flagged.
- **Care-gap simulator.** Per-measure closure sliders (direct measures add to NUMER, inverse measures subtract). Shows the score change, top-six swaps, capped measures, and the **Highest-ROI Opportunity** pill with one-click apply. Ranking recomputes after each change.
- **Part B revenue impact estimator.** Enter an estimated Part B fee-for-service revenue to translate the predicted payment adjustment percentage into dollars, with a scenario range.
- **Tabs.**
  - `Overview & Simulator`: gauge, ROI callout, measure cards, scenario controls, category chart, revenue estimator.
  - `Pre-Check Inspector`: blockers, warnings, passed checks, parsed file details, and findings list.
  - `Year-over-Year / 2027 Readiness`: per-measure 2027 mapping, CMS-ID changes, core-measure flags, 2026 to 2027 diff, and separate CMS-data facts versus general policy reminders.
- **Export Action Plan.** Downloads a Markdown action plan that lists the current score, blockers, priority measures, planned closures, and assumptions.
- **Data Source footer.** Shows the fetched CMS commit, performance year, benchmark year, data completeness threshold, case minimum, source files, and snapshot notes from `_meta`.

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

The generated CMS snapshot is committed at `public/data/ecqm-compact.json`, so the app works after `npm install` without network access for the data sync. `npm run dev` and `npm run preview` serve it locally. `npm test` uses 107 tests over the real snapshot and the synthetic samples.

## Data source and sync

Data comes from the public [`CMSgov/qpp-measures-data`](https://github.com/CMSgov/qpp-measures-data) repository. The committed snapshot was fetched from branch `develop` at commit `396bac604090bf0d14244a225fb480410aed6b1b` (fetched 2026-12-19).

`npm run sync:cms` runs `scripts/fetch-cms-data.mjs`. It downloads the files below, prints counts, and writes `public/data/ecqm-compact.json`:

| File | Role in snapshot |
| --- | --- |
| `measures/2026/measures-data.json` | eCQM metadata, 49 eCQMs with an `eMeasureUuid` and `electronicHealthRecord` submission method |
| `benchmarks/2026.json` | Real 2026 EHR percentiles; 36 of 49 eCQMs have one, 13 do not |
| `measures/2025/measures-data.json` | Comparison-year metadata |
| `benchmarks/2025.json` | Comparison-year benchmarks (optional) |
| `measures/2027/measures-data.json` | Next-year metadata (367 quality measures, 80 core measures) |
| `benchmarks/2027.json` | Requested as optional; **not published at fetch time** |

No CMS value is invented. Derived fields are labeled. The sync pulls the current tip of `develop`, so a later run can produce a different commit SHA than the one listed above. Review the diff before committing a refreshed snapshot.

### Snapshot shape and caveats

- `measures` is keyed by uppercase `eMeasureUuid`. `indexes.byMeasureId` maps measure IDs such as `005` to UUIDs. `indexes.byCmsId` maps CMS IDs such as `CMS135v14`.
- CMS 2026 benchmarks publish a `percentiles` object (keys `1`, `10`, ..., `90`, `99`), not a `deciles` array. QPPulse stores `percentiles` verbatim and scores from it. The `deciles` array is a derived p10..p90 view flagged `decilesDerived: true`.
- Benchmarks are filtered to `submissionMethod = "electronicHealthRecord"` because QRDA-III reports eCQMs. The 13 eCQMs without an EHR benchmark are 102, 112, 113, 205, 338, 340, 462, 476, 481, 488, 494, 514, and 515. They show as `no-benchmark`.
- The 7.0-point cap applies only when the benchmark has `isToppedOutByProgram = true` and the measure's `sevenPointCapRemoved` does not include `electronicHealthRecord`. Measure 143 is topped out but its cap is removed, so it can earn 10 points.
- Measure 130 is capped at 7.0 points for EHR under the 2026 data.
- The 2027 file exists, but it publishes **no `eMeasureUuid` values** and there is **no 2027 benchmark file** yet. Readiness is therefore limited to measure presence, CMS ID changes, and core-measure metadata. QPPulse does not predict 2027 scores.
- Some CMS IDs change in 2027. For example, 001 moves from `CMS122v14` to `CMS122v15`, and 130 moves from `CMS68v15` to `CMS68v16`.
- When the 2027 file is missing a measure, the readiness tab reports it as absent from the fetched 2027 file. That is a data fact, not a legal determination that CMS retired the measure.

## Scoring model and limits

The engine is in `src/core/`. It is pure TypeScript with no React imports, so it can be tested and reused.

| Module | Responsibility |
| --- | --- |
| `types.ts` | Shared data, scoring, simulation, validation, and readiness types |
| `qrdaParser.ts` | DOMParser-based QRDA-III XML reader; extracts UUIDs, populations, reporting period, and EHR Certification ID from nested `ASSERTION` / `MSRAGG` observations |
| `validator.ts` | Structural and measure-level pre-check findings |
| `scorer.ts` | CMS 2026 point rules, top-six selection, normalized weights, composite, payment adjustment, small-practice and completeness floors |
| `simulator.ts` | Care-gap closure application, top-six swap tracking, and ROI ranking |
| `readiness2027.ts` | 2026 to 2027 comparison and policy reminders, separated by source |

Default scenario options:

- Weights: Quality 30, PI 25, IA 15, Cost 30.
- Category scores: PI 80, IA 60, Cost 70.
- Payment threshold: 75.0. Data completeness: 100%. Case minimum: 20. Small practice: off.

Payment adjustment model:

- At or above 75.0: `+9 × (composite − 75) / 25` percent, up to +9%.
- Below 75.0: linear from 0% at 75.0 down to −9% at 25% of the threshold (18.75), then flat −9%.
- A custom threshold `T` scales the same way: floor at `0.25 × T`.

Important limits:

- This is an independent implementation of published 2026 eCQM scoring rules for demonstration. It is **not official CMS scoring advice**.
- QRDA-III does not carry the all-payer data completeness figure. The validator warns about this and assumes 100% until you confirm it. Use the scenario controls to test a lower value.
- PI, IA, and Cost scores do not come from the QRDA-III file. They are user-entered scenario assumptions. The category weight mix is also a scenario assumption unless it matches your practice's final CMS weight.
- The Part B revenue estimator is a simple linear illustration of payment adjustment times an entered revenue figure. It ignores collection periods, claim-level detail, and other Medicare payment rules.
- Pre-check validation is a useful subset of QRDA-III structural checks. It is not a full official HL7 QRDA-III schema or Schematron validation and does not replace your certified EHR's submission validation.
- The XML parser is designed for the synthetic samples and typical Category I eCQM exports. Test with your own vendor exports before relying on it.
- The app never sends the XML anywhere. However, this demo is not a HIPAA-covered entity or business associate and is not offered as a HIPAA-compliant service. Do not use real PHI.

## Synthetic samples

`public/samples/` contains three fabricated QRDA-III files with real CMS 2026 eMeasure UUIDs and a placeholder EHR Certification ID (`0015E00DEMO0001`):

| Sample | Default composite | Highlights |
| --- | ---: | --- |
| `at-risk-primary-care.xml` | 71.7 | Below the cliff. One closure on 377 gives +3.6 composite points and crossing to 75.3. |
| `submission-blockers.xml` | 59.55 | 4 validation blockers and 1 warning; shows how blocked measures are handled. |
| `high-performer.xml` | 80.0 | Full 60 quality points; shows the 7.0-point cap, top-six tie-break, and a 2027 removal. |

See `public/samples/README.md` for per-measure counts, scores, findings, and caveats. The samples are not real patient records, contain no PHI, and are not CMS-submission-ready.

## Privacy and synthetic data note

> Synthetic / public CMS data demo — XML parsed locally in your browser; not official CMS scoring advice or HIPAA-covered.

- QRDA-III XML is read with the browser `DOMParser`. It stays in memory on the page.
- No analytics, telemetry, or upload endpoint is present in the code.
- The only network requests are same-origin requests for the static CMS snapshot and the sample XML files.
- The three sample files are synthetic. Their counts are invented. Only the CMS measure metadata, UUIDs, and benchmarks are real.
- `npm run sync:cms` makes outbound requests to GitHub only when you run it manually. The browser app does not call GitHub.

## AWS Amplify deployment path (hackathon)

The app is a static Vite single-page app, so `dist/` can be hosted on AWS Amplify Hosting. Build command: `npm run build`. Output directory: `dist`.

### AWS Agent Toolkit proof and live URL

> **Placeholder — not yet completed.** No AWS Agent Toolkit integration, Amplify backend, or live deployment exists in this repository yet. Replace this section with the proof artifact, deployment notes, and live URL before final hackathon submission.

- Live URL: `TBD`
- AWS Agent Toolkit proof: `TBD`
- Amplify app ID / branch: `TBD`

## Architecture

```text
qppulse/
├── index.html
├── package.json
├── vite.config.ts               # Vite + Vitest (jsdom) config
├── tsconfig.json                # Single root config for src + vite config
├── tailwind.config.js
├── scripts/
│   └── fetch-cms-data.mjs       # npm run sync:cms -> public/data/ecqm-compact.json
├── public/
│   ├── data/ecqm-compact.json   # Committed real CMS snapshot
│   └── samples/                 # Three synthetic QRDA-III XML files + README
└── src/
    ├── main.tsx
    ├── App.tsx                  # State, data loading, tabs, export
    ├── index.css                # Tailwind layers and design-system classes
    ├── core/                    # Pure TypeScript engine, no React imports
    │   ├── types.ts
    │   ├── qrdaParser.ts
    │   ├── validator.ts
    │   ├── scorer.ts
    │   ├── simulator.ts
    │   ├── readiness2027.ts
    │   └── __tests__/           # Vitest suites + fixtures
    ├── lib/
    │   ├── constants.ts         # Disclaimer, sample list
    │   ├── format.ts
    │   └── actionPlan.ts        # Markdown export builder
    └── components/              # Banner, UploadBar, CompositeGauge, ScoreHero,
                                 # RoiCallout, RevenueEstimator, CategoryChart,
                                 # ScenarioControls, MeasureCard, PreCheckInspector,
                                 # Readiness2027, DataFooter
```

Design choices:

- React 19, Vite 8, TypeScript 7, Tailwind CSS 3.4.
- `recharts` draws the category chart; `lucide-react` supplies icons.
- The build bundles Recharts, so Vite prints a chunk-size warning (about 775 KB JavaScript, 224 KB gzip). Static hosting handles this size, but route-level code splitting is a reasonable next step if startup speed matters.
- All engine logic is deterministic and covered by unit tests. State is held in `App.tsx`; no global store is needed.

## Tests

```bash
npm test
```

Coverage includes:

- Parser: real samples, nested assertions, missing values, malformed XML, non-QRDA roots, duplicate strata.
- Validator: blocker, warning, and pass findings across all three samples and edge cases.
- Scorer: rounding helpers, direct and inverse percentiles, real 2026 benchmarks (005 and 001), 7.0-point cap versus cap removal, top-six tie-break, weights normalization, payment adjustment, case minimum, completeness floor, zero denominator, missing counts, unknown and ambiguous UUIDs, lowercase UUID input.
- Simulator: closure clamping for direct and inverse measures, sample baselines, top-six swaps, ROI ranking and classification, weight effects, immutability.

## Disclaimer

Synthetic / public CMS data demo — XML parsed locally in your browser; not official CMS scoring advice or HIPAA-covered.
