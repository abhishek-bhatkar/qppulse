# QPPulse — MIPS QRDA-III Score Predictor & Care-Gap Simulator

Browser-first AWS Amplify Gen 3 app that parses CMS MIPS QRDA-III XML exports locally, checks submission blockers, predicts 2026 composite scores (Quality, Promoting Interoperability, Improvement Activities, Cost), simulates care-gap closures, and exports CMS `qpp.json` before the submission deadline. No PHI leaves the page.

> Synthetic / public CMS data demo — XML parsed locally in your browser; not official CMS scoring advice or HIPAA-covered.

## Problem

Small and mid-size practices often receive their QRDA-III eCQM export late in the performance year and need to answer four questions quickly:

- Will the composite clear the `75.0` performance threshold?
- Which submission defects block the file?
- Which care-gap closures buy the most composite points for the least work?
- What changes in the next performance year?

QPPulse answers these from **real public CMS data** in one screen. Decision-support demo, not a CMS-certified scoring engine.

## Features

### Tabs & navigation

- **`Score & Simulator`:** composite gauge, baseline vs simulated score, payment adjustment, raw Quality points, gap to threshold, **Highest-ROI Opportunity** pill (one-click apply), scenario controls, category chart, measure cards, PI/IA cards, and Part B revenue estimator.
- **`File Check`** (`PreCheckInspector`): `fail` (blocker), `warn`, and `pass` findings, parsed file metadata, and client-side CMS `qpp.json` export.
- **`2027 Preview`** (`Readiness2027`): per-measure 2027 mapping, CMS-ID changes, core-measure flags, 2026-to-2027 diff, and CMS-data facts separated from general policy reminders.
- **Jump strip:** above-the-fold `Quality` | `PI` | `IA` links (`#quality-section`, `#pi-section`, `#ia-section`). Quality-only files include a one-click **`Load Full (PI + IA) sample`** button.

### Input & CMS 2026 QRDA-III compliance

- **Local XML parsing:** drop a file, use the file picker, or load one of four synthetic samples. Nothing uploads. Files must be `.xml`, non-empty, and at most `20 MB`.
- **CMS 2026 IG templates:** validates `ClinicalDocument` (`2.16.840.1.113883.10.20.27.1.2` ext `2025-05-01`), Measure Section (`.27.2.3` ext `2025-05-01`), organizers/observations (`.27.3.17` / `.27.3.16`), and nested Reporting Parameters Act (`.17.3.8`).
- **Identifiers:** extracts EHR Certification ID from CMS 2026 OID `2.16.840.1.113883.3.2074.1` with a legacy `2.16.840.1.113883.3.72.1.1` fallback warning; validates `programName` against `2.16.840.1.113883.3.249.7`.
- **Verified parity:** structure and output verified against `CMSgov/qpp-conversion-tool` `commandline.jar`.
- **Pre-check scope:** XML well-formedness; HL7 v3 namespace; QRDA-III templates; reporting parameters; EHR Certification ID; full-year period; `programName`; DENOM/NUMER bounds; case minimum `20`; data completeness warning; topped-out cap; inverse measures; unknown eCQM UUIDs; plus PI/IA section, period, HIE conflict, required PI, unknown ID, non-canonical Y/N, and IA activity count checks.

### Quality scoring, Top-6 & simulation

- **Direct & inverse measures:** linear decile interpolation from real 2026 EHR `percentiles` (1.0-pt floor below p1; 10 pts at/above p90; mirrored deciles for inverse measures where lower rates score higher). Partial decile fractions round to tenths and truncate at `0.9`.
- **Topped-out cap:** `7.0`-pt cap applies only when `isToppedOutByProgram` is `true` and `sevenPointCapRemoved` omits `electronicHealthRecord`.
- **CMS 2026 Top-6 selection:** reserves one slot for the highest-scoring Outcome measure, falls back to High-Priority if no Outcome is eligible, or leaves the required slot at `0/10` (denominator stays `60`). Unscoreable measures (`invalid-counts`, `zero-denominator`, `ambiguous-multi-strata`) are excluded from slot selection. Ties break by ascending numeric `measureId`. All submitted measures stay visible, including backups and `Not counted · Displaced` reasons.
- **Zero-point gates:** no benchmark, eligible count `< 20`, or data completeness `< 75%` scores `0` pts (unless Small-Practice mode applies the `3`-pt floor). Unknown or ambiguous multi-strata UUIDs never score guessed points.
- **Care-gap simulator:** per-measure closure sliders (direct adds `NUMER`; inverse subtracts). Tracks score deltas, Top-6 swaps, capped measures, and recomputes ROI ranking after each change.

### Promoting Interoperability (PI) & Improvement Activities (IA)

- **QRDA-III parsing:** PI section `.27.2.5` (proportion `.27.3.28`, performed `.27.3.29`) and IA section `.27.2.4` (organizer `.27.3.33`, performed `.27.3.27`).
- **Active Engagement badges:** `Level 1` (`_PRE`, 1-year CMS limit) and `Level 2` (`_PROD`).
- **PI rules (`100` base + up to `5` bonus):** all `11` CMS 2026 exclusions (`PI_LVPP_1`, `PI_EP_2_EX_1`, `PI_EP_2_EX_2`, `PI_LVOTC_1`, `PI_LVITC_2`, `PI_PHCDRR_1_EX_1`–`3`, `PI_PHCDRR_3_EX_1`–`3`) with exact weight redistribution; mutually exclusive HIE pathways A (`PI_HIE_1` + `PI_HIE_4`), B (`PI_HIE_5`), and C (`PI_HIE_6`); mandatory zero-score gates (`PI_PPHI_1`, `PI_PPHI_2`, `PI_INFBLO_1`); required PI proportion `<= 0` gates (numerator or denominator `<= 0` zeroes PI).
- **IA rules:** equal-weight boolean activities (`iaWeightsRemoved: true`; `2` required standard, `1` required small practice; `90`-day minimum period).
- **Read-only PI/IA what-if toggles:** preview attestation and exclusion toggles without mutating parsed data. Strictly isolated from `buildQppJson()` and CMS JSON export; raw PI numerator/denominator counts are not editable.

### Small-Practice mode, controls & exports

- **Small-Practice mode:** `3`-pt measure floor, `+6` Quality bonus (capped at `60`), `1` IA activity, and automatic PI reweighting to `40 / 0 / 30 / 30` when no PI data is in the file. Voluntary PI data keeps `30 / 25 / 15 / 30`.
- **Scenario controls:** PI, IA, and Cost score sliders; Quality / PI / IA / Cost weight sliders (non-`100` sums normalize and flag); small-practice toggle; reset.
- **Part B revenue estimator:** translates predicted payment adjustment percentage into dollars from entered Part B fee-for-service revenue, with scenario range.
- **Client-side CMS `qpp.json` export:** `src/core/qppJson.ts`, exact parity verified against `commandline.jar` for `at-risk-primary-care.xml`, `high-performer.xml`, and `complete-with-pi-ia.xml`. Emits Quality and PI with `cehrtId`, and IA without `cehrtId`; excludes simulated PI/IA what-if toggles.
- **Markdown Action Plan export:** downloads current score, blockers, priority measures, planned closures, and assumptions.
- **Data Source footer:** shows CMS commit SHA, performance year, benchmark year, data completeness threshold, case minimum, source files, and `_meta` snapshot notes.

## Quickstart

Requires Node.js 20 or newer.

```bash
npm install
npm run dev        # local dev server (Vite)
npm test           # Vitest unit tests (6 files, 158 tests)
npm run typecheck  # tsc --noEmit
npm run build      # typecheck + production bundle in dist/
npm run preview    # serve the production build
npm run sync:cms   # refresh both CMS snapshots from GitHub
```

Both committed snapshots live under `public/data/`, so the app runs offline after `npm install`.

## Data source and sync

Data comes from [`CMSgov/qpp-measures-data`](https://github.com/CMSgov/qpp-measures-data), branch `develop`, commit `396bac604090bf0d14244a225fb480410aed6b1b` (2026-12-19). `npm run sync:cms` runs `scripts/fetch-cms-data.mjs` to rebuild both snapshots. At runtime, `pi-ia-compact.json` loads non-fatally (`fetch(...).catch(() => null)`) so Quality scoring still works if it fails to load.

| Output / upstream file | Snapshot role |
| --- | --- |
| `public/data/ecqm-compact.json` | eCQM metadata, EHR benchmarks, and 2025–2027 diff |
| `public/data/pi-ia-compact.json` | `37` PI measures (`180`-day min), `95` IA activities (`90`-day min), `iaWeightsRemoved: true` |
| `measures/2026/measures-data.json` | 49 eCQMs with `eMeasureUuid` & `electronicHealthRecord`, plus 37 PI & 95 IA records |
| `benchmarks/2026.json` | Real 2026 EHR percentiles (benchmark data year `2024`): 36 of 49 eCQMs have one; 13 do not |
| `measures/2025/measures-data.json` | Comparison-year metadata (`435` quality, `47` eCQMs) |
| `benchmarks/2025.json` | Comparison-year benchmarks (optional) |
| `measures/2027/measures-data.json` | Next-year metadata (`367` quality, `80` core; no `eMeasureUuid`) |
| `benchmarks/2027.json` | Requested as optional; **not published at fetch time** |

No CMS value is invented; derived fields are labeled. `sync:cms` pulls the current `develop` tip, so review the diff before committing a refreshed snapshot.

### Snapshot shape and caveats

- `ecqm-compact.json` keys `measures` by uppercase `eMeasureUuid`; `indexes.byMeasureId` maps IDs like `005` to UUIDs; `indexes.byCmsId` maps CMS IDs like `CMS135v14`.
- CMS 2026 benchmarks publish a `percentiles` object (keys `1`, `10`, …, `90`, `99`), not a `deciles` array. QPPulse scores from `percentiles` verbatim; `deciles` is a derived p10–p90 view flagged `decilesDerived: true`.
- Benchmarks are filtered to `submissionMethod = "electronicHealthRecord"`. The 13 eCQMs without an EHR benchmark show as `no-benchmark`: `102, 112, 113, 205, 338, 340, 462, 476, 481, 488, 494, 514, 515`.
- Measure `143` is topped out with cap removed for EHR (can earn `10.0` pts); measure `130` is capped at `7.0` pts.
- `measures/2027/measures-data.json` publishes no `eMeasureUuid` values and `benchmarks/2027.json` does not exist yet. `2027 Preview` is limited to measure presence, CMS-ID changes (e.g. `001` `CMS122v14 → CMS122v15`, `130` `CMS68v15 → CMS68v16`), and core-measure metadata; QPPulse does not predict 2027 scores.
- A measure absent from the 2027 file is a data fact, not a legal determination that CMS retired it.
- `measures/2026/measures-data.json` omits `weight` and `submissionMethods` for PI and IA; PI point weights (`100` base + up to `5` bonus) live as explicit PY 2026 constants in `src/core/piIaScorer.ts`.

## Scoring model and limits

Pure TypeScript engine in `src/core/` (no React imports):

| Module | Responsibility |
| --- | --- |
| `types.ts` | Shared data, scoring, simulation, validation, readiness, and template-root types |
| `qrdaParser.ts` | `DOMParser` QRDA-III reader for Quality, PI, IA, reporting periods, `programName`, and EHR Certification ID |
| `validator.ts` | Structural, Quality, PI, and IA pre-check findings |
| `scorer.ts` | CMS 2026 Quality rules, Top-6 selection, small-practice bonus/reweighting, normalized weights, composite, payment adjustment |
| `piIaScorer.ts` | PI/IA scoring, Active Engagement levels, 11 exclusions, HIE pathways, zero-score gates, immutable what-if transforms |
| `simulator.ts` | Care-gap closures, Top-6 swap tracking, ROI ranking |
| `qppJson.ts` | Client-side CMS `qpp.json` builder matching `CMSgov/qpp-conversion-tool` |
| `readiness2027.ts` | 2026-to-2027 comparison and policy reminders, separated by source |

Default scenario options: Quality `30` / PI `25` / IA `15` / Cost `30` (auto-reweighted to `40 / 0 / 30 / 30` in Small-Practice mode with no PI data); PI `80`, IA `60`, Cost `70` (overridden by parsed PI/IA when present); threshold `75.0`; completeness `100%`; case minimum `20`; small practice off.

Payment adjustment model:

| Condition | Adjustment |
| --- | --- |
| At or above `75.0` | `+9 × (composite − 75) / 25`%, up to `+9%` |
| Below `75.0` | Linear from `0%` at `75.0` to `−9%` at `25%` of threshold (`18.75`), then flat `−9%` |
| Custom threshold `T` | Same scaling; floor at `0.25 × T` |

Limits and caveats:

- Independent implementation of published 2026 rules for demonstration. **Not official CMS scoring advice.**
- QRDA-III does not carry all-payer data completeness. Validator warns and assumes `100%` until confirmed; test lower values in Scenario Controls.
- **Cost is never in QRDA-III or QPP JSON**—CMS calculates it from Medicare claims. Cost (and PI/IA when absent from the file) are user-entered scenario assumptions; weight mix is also an assumption unless it matches your final CMS weight.
- **Multi-year Level 1 (`_PRE`) limit** cannot be determined from a single-year XML export.
- **PI/IA what-if toggles** are preview-only and excluded from `qpp.json` export; raw PI numerator/denominator counts cannot be edited in the UI.
- **Submission deadline & accepted formats:** QPP submission deadline is **March 31 at 8:00 PM ET**. `qpp.cms.gov` accepts both QRDA-III XML and QPP JSON.
- Part B estimator linearly multiplies payment adjustment by entered revenue; ignores collection periods, claim-level detail, and other Medicare payment rules.
- Pre-check validation covers a practical subset of QRDA-III checks, not full HL7 schema/Schematron validation, and does not replace certified EHR submission validation.
- Parser targets synthetic and typical eCQM/PI/IA exports; test your vendor export before relying on it.
- Demo is not a HIPAA-covered entity or business associate. Do not load real PHI.

## Synthetic samples

`public/samples/` holds four fabricated QRDA-III files using real CMS 2026 IDs/UUIDs and placeholder EHR Certification ID `0015E00DEMO0001` (removed in `submission-blockers.xml`):

| Sample | Default composite | Highlights |
| --- | ---: | --- |
| `at-risk-primary-care.xml` | `71.7 → 75.3` | Default. 7 Quality measures; 1 closure on `377` lifts score from `71.7` across the cliff to `75.3`. |
| `submission-blockers.xml` | `59.55` | 4 blockers (missing cert ID, `134` NUMER > eligible, `236` case min `< 20`, unknown UUID) + 1 warning. |
| `high-performer.xml` | `80.0` | 8 Quality measures, `60/60` pts; demonstrates `7.0` cap (`130`), Top-6 tie-break (`378`), and 2027 absence (`378`). |
| `complete-with-pi-ia.xml` | `81.7` | 7 Quality + 10 PI (`96.0`: `91.0` base + `5` bonus, incl. `PI_PHCDRR_1_PROD` Level 2 & `PI_EP_2_EX_1` PDMP exclusion) + 2 IA (`100.0`). |

See [`public/samples/README.md`](public/samples/README.md) for per-measure counts and findings (note: covers the first three Quality-only files). Samples contain no PHI and are not CMS-submission-ready.

## Privacy and synthetic data

- XML is read with browser `DOMParser` and stays in memory on the page.
- No analytics, telemetry, or upload endpoint exists in code.
- Browser fetches only same-origin static files (`public/data/*.json` and `public/samples/*.xml`).
- Sample patient counts are invented; only CMS metadata, UUIDs, and benchmarks are real.
- `npm run sync:cms` calls GitHub only when run manually.

## AWS Amplify deployment

Static Vite SPA hosted on **AWS Amplify Gen 3** (free Basic plan, region `ap-south-1`). Build config: [`amplify.jsonc`](amplify.jsonc) (`npm ci`, `npm run build`, output `dist`).

- **Production URL:** https://qppulse.amplify.app (latest deployment `9kvulwlwz0` serving `66d8fcb`; initial proof log documents `jr09abfcds`).
- **Preview URL:** https://preview-by23--qppulse.amplify.app (`q5chrnu8x4`).
- **Native Git deploys** (connected to `https://github.com/abhishek-bhatkar/qppulse`): `production` tracks `main` (`PUSH` trigger — deploys on push or PR merge to `main`); `preview` tracks no branches (nothing builds on PRs or other branches).
- **AWS Agent Toolkit proof:**
  - [aws-cli-version.txt](docs/proof/aws-cli-version.txt) (`aws-cli/2.44.5`)
  - [aws-agent-toolkit-amplify-skill.txt](docs/proof/aws-agent-toolkit-amplify-skill.txt) (`aws-amplify (v3)` installed via `aws agent-toolkit add-skill --skill-name aws-amplify`)
  - [amplify-create.txt](docs/proof/amplify-create.txt) (`aws amplifygen3 create --name qppulse`)
  - [amplify-deploy-preview.txt](docs/proof/amplify-deploy-preview.txt) (`aws amplifygen3 deploy` → deployment `q5chrnu8x4`)
  - [amplify-deploy-production.txt](docs/proof/amplify-deploy-production.txt) (`aws amplifygen3 deploy -e production` → deployment `jr09abfcds`)

## Architecture

- **Root:** `index.html`, `package.json`, `vite.config.ts` (Vite + Vitest `jsdom`), `tsconfig.json`, `tailwind.config.js`, `amplify.jsonc`.
- **Scripts:** `scripts/fetch-cms-data.mjs` (`npm run sync:cms` → `ecqm-compact.json`, `pi-ia-compact.json`).
- **Public:** `public/data/` (`ecqm-compact.json`, `pi-ia-compact.json`); `public/samples/` (`at-risk-primary-care.xml`, `submission-blockers.xml`, `high-performer.xml`, `complete-with-pi-ia.xml`, `README.md`).
- **App:** `src/main.tsx`, `src/App.tsx` (state, non-fatal PI/IA loading, tabs, jump strip, exports), `src/index.css`.
- **`src/core/`** (pure TypeScript): `types.ts`, `qrdaParser.ts`, `validator.ts`, `scorer.ts`, `piIaScorer.ts`, `simulator.ts`, `qppJson.ts`, `readiness2027.ts`, `__tests__/`.
- **`src/lib/`:** `constants.ts`, `copy.ts`, `format.ts`, `actionPlan.ts`, `useAnimatedNumber.ts`.
- **`src/components/`:** `Banner.tsx`, `CategoryChart.tsx` (lazy-loaded Recharts), `CompositeGauge.tsx`, `DataFooter.tsx`, `MeasureCard.tsx`, `PercentileBar.tsx`, `PiIaSection.tsx`, `PreCheckInspector.tsx`, `Readiness2027.tsx`, `RevenueEstimator.tsx`, `RoiCallout.tsx`, `ScenarioControls.tsx`, `ScoreHero.tsx`, `UploadBar.tsx`.

Stack: React 19, Vite 8, TypeScript 7, Tailwind CSS 3.4, `recharts`, `lucide-react`. Latest `dist/assets/` bundle: `index.js` ~483 KB (~137 KB gzip), lazy `CategoryChart` ~417 KB (~117 KB gzip), `index.css` ~48 KB (~8.5 KB gzip).

## Tests

```bash
npm test        # 6 test files, 158 tests passing
npx oxlint src  # 0 warnings, 0 errors
```

| Test file | Coverage |
| --- | --- |
| `scorer.test.ts` (57) | Rounding, direct/inverse percentiles, real 2026 benchmarks, `7.0` cap vs cap removal, Top-6 Outcome/HP/tie-break, small-practice floor/bonus/reweight, weight normalization, payment adjustment, edge cases |
| `simulator.test.ts` (29) | Direct/inverse closure clamping, sample baselines, Top-6 swaps, ROI ranking, weights, immutability |
| `piIaScorer.test.ts` (24) | PI/IA parsing, Active Engagement levels, HIE exclusivity, 11 exclusions, bonus cap, zero-score gates, IA counts, validator checks, immutable what-if toggles |
| `qrdaParser.test.ts` (21) | Samples, nested assertions, reporting periods, missing values, malformed XML, non-QRDA roots, duplicate strata |
| `validator.test.ts` (20) | Blocker/warning/pass findings across samples, legacy OID, `programName`, edge cases |
| `qppJson.test.ts` (7) | Official `commandline.jar` parity for `at-risk`, `high-performer`, and `complete-with-pi-ia`; simulated Quality closures; unknown GUIDs; PI/IA warnings; program mapping |
