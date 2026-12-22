# Architecture, Build & Tests

Back to [`README.md`](../README.md). For scoring rules and limits, see [`scoring-and-rules.md`](scoring-and-rules.md). For CMS data snapshots and QRDA-III compliance, see [`cms-data-and-compliance.md`](cms-data-and-compliance.md).

## Directory & Module Layout

- **Root:** `index.html`, `package.json`, `vite.config.ts` (Vite + Vitest `jsdom`), `tsconfig.json`, `tailwind.config.js`, [`amplify.jsonc`](../amplify.jsonc).
- **Scripts:** `scripts/fetch-cms-data.mjs` (`npm run sync:cms` → `ecqm-compact.json`, `pi-ia-compact.json`).
- **Public:** `public/data/` (`ecqm-compact.json`, `pi-ia-compact.json`); `public/samples/` (`at-risk-primary-care.xml`, `submission-blockers.xml`, `high-performer.xml`, `complete-with-pi-ia.xml`, `verified-quality.xml`, [`README.md`](../public/samples/README.md)).
- **App:** `src/main.tsx`, `src/App.tsx` (state, non-fatal PI/IA loading, tabs, jump strip, exports), `src/index.css`.
- **`src/core/`** (pure TypeScript, no React imports): module inventory below, plus `__tests__/`.
- **`src/lib/`:** `constants.ts`, `copy.ts`, `format.ts`, `actionPlan.ts`, `useAnimatedNumber.ts`.
- **`src/components/`:** `Banner.tsx`, `CategoryChart.tsx` (lazy-loaded Recharts), `CompositeGauge.tsx`, `DataFooter.tsx`, `MeasureCard.tsx`, `PercentileBar.tsx`, `PiIaSection.tsx`, `PreCheckInspector.tsx`, `Readiness2027.tsx`, `RevenueEstimator.tsx`, `RoiCallout.tsx`, `ScenarioControls.tsx`, `ScoreHero.tsx`, `UploadBar.tsx`.

## Core Engine (`src/core/`)

Pure TypeScript modules with no React imports:

| Module | Responsibility |
| --- | --- |
| `types.ts` | Shared data, scoring, simulation, validation, readiness, and template-root types |
| `qrda.worker.ts`, `qrdaStructure.ts` | Local schema and Schematron checks using bundled 2026 resources |
| `qppJson.ts` | Original-file Quality conversion with population and completeness checks for the export |
| `qrdaParser.ts` | `DOMParser` QRDA-III reader for Quality, PI, IA, reporting periods, `programName`, and EHR Certification ID |
| `validator.ts` | Structural, Quality, PI, and IA pre-check findings |
| `scorer.ts` | CMS 2026 Quality rules, Top-6 selection, small-practice bonus/reweighting, normalized weights, composite, payment adjustment |
| `piIaScorer.ts` | PI/IA scoring, Active Engagement levels, 11 exclusions, HIE pathways, zero-score gates, immutable what-if transforms |
| `simulator.ts` | Care-gap closures, Top-6 swap tracking, ROI ranking |
| `readiness2027.ts` | Compares the two measure lists in the snapshot |

## Stack & Production Bundle

- **Stack:** React 19, Vite 8, TypeScript 7, Tailwind CSS 3.4, `recharts`, `lucide-react`.
- Run `npm run build` for current chunk sizes and snapshot verification.

## Tests & Lint

```bash
npm test
npx oxlint src  # 0 warnings, 0 errors
```

| Test file | Coverage |
| --- | --- |
| `scorer.test.ts` | Rounding, direct/inverse percentiles, real 2026 benchmarks, `7.0` cap vs cap removal, Top-6 Outcome/HP/tie-break, small-practice floor/bonus/reweight, weight normalization, payment adjustment, edge cases |
| `simulator.test.ts` | Direct/inverse closure clamping, sample baselines, Top-6 swaps, ROI ranking, weights, immutability |
| `piIaScorer.test.ts` | PI/IA parsing, Active Engagement levels, HIE exclusivity, 11 exclusions, bonus cap, zero-score gates, IA counts, validator checks, immutable what-if toggles |
| `qrdaParser.test.ts` | Samples, nested assertions, reporting periods, missing values, malformed XML, non-QRDA roots, duplicate strata |
| `validator.test.ts` | Blocker/warning/pass findings across samples, legacy OID, `programName`, edge cases |

## Privacy & Network Model

- XML is read with browser `DOMParser` and stays in memory on the page.
- No analytics, telemetry, or upload endpoint exists in code.
- Browser fetches only same-origin static files (`public/data/*.json` and `public/samples/*.xml`).
- Sample patient counts are invented; only CMS metadata, UUIDs, and benchmarks are real.
- `npm run sync:cms` calls GitHub only when run manually.
