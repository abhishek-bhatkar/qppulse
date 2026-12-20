# Architecture, Build & Tests

Back to [`README.md`](../README.md). For scoring rules and limits, see [`scoring-and-rules.md`](scoring-and-rules.md). For CMS data snapshots and QRDA-III compliance, see [`cms-data-and-compliance.md`](cms-data-and-compliance.md).

## Directory & Module Layout

- **Root:** `index.html`, `package.json`, `vite.config.ts` (Vite + Vitest `jsdom`), `tsconfig.json`, `tailwind.config.js`, [`amplify.jsonc`](../amplify.jsonc).
- **Scripts:** `scripts/fetch-cms-data.mjs` (`npm run sync:cms` → `ecqm-compact.json`, `pi-ia-compact.json`).
- **Public:** `public/data/` (`ecqm-compact.json`, `pi-ia-compact.json`); `public/samples/` (`at-risk-primary-care.xml`, `submission-blockers.xml`, `high-performer.xml`, `complete-with-pi-ia.xml`, [`README.md`](../public/samples/README.md)).
- **App:** `src/main.tsx`, `src/App.tsx` (state, non-fatal PI/IA loading, tabs, jump strip, exports), `src/index.css`.
- **`src/core/`** (pure TypeScript, no React imports): module inventory below, plus `__tests__/`.
- **`src/lib/`:** `constants.ts`, `copy.ts`, `format.ts`, `actionPlan.ts`, `useAnimatedNumber.ts`.
- **`src/components/`:** `Banner.tsx`, `CategoryChart.tsx` (lazy-loaded Recharts), `CompositeGauge.tsx`, `DataFooter.tsx`, `MeasureCard.tsx`, `PercentileBar.tsx`, `PiIaSection.tsx`, `PreCheckInspector.tsx`, `Readiness2027.tsx`, `RevenueEstimator.tsx`, `RoiCallout.tsx`, `ScenarioControls.tsx`, `ScoreHero.tsx`, `UploadBar.tsx`.

## Core Engine (`src/core/`)

Pure TypeScript modules with no React imports:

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

## Stack & Production Bundle

- **Stack:** React 19, Vite 8, TypeScript 7, Tailwind CSS 3.4, `recharts`, `lucide-react`.
- **Latest `dist/assets/` bundle:**
  - `index.js`: ~483 KB (~137 KB gzip)
  - Lazy `CategoryChart`: ~417 KB (~117 KB gzip)
  - `index.css`: ~48 KB (~8.5 KB gzip)

## Tests & Lint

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

## Privacy & Network Model

- XML is read with browser `DOMParser` and stays in memory on the page.
- No analytics, telemetry, or upload endpoint exists in code.
- Browser fetches only same-origin static files (`public/data/*.json` and `public/samples/*.xml`).
- Sample patient counts are invented; only CMS metadata, UUIDs, and benchmarks are real.
- `npm run sync:cms` calls GitHub only when run manually.
