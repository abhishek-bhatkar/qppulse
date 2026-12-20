# CMS Data Snapshots & QRDA-III Compliance

Back to [`README.md`](../README.md). For scoring math, caps, exclusions, and limits, see [`scoring-and-rules.md`](scoring-and-rules.md). For code modules and tests, see [`architecture.md`](architecture.md).

## Input Requirements & Local Parsing

- Drop a file, use the file picker, or load one of four synthetic samples. Nothing uploads.
- Files must be `.xml`, non-empty, and at most `20 MB`.

## CMS 2026 QRDA-III IG Template OIDs & Identifiers

| Element | OID / Template | Extension / Notes |
| --- | --- | --- |
| `ClinicalDocument` | `2.16.840.1.113883.10.20.27.1.2` | ext `2025-05-01` |
| Measure Section | `2.16.840.1.113883.10.20.27.2.3` | ext `2025-05-01` |
| Measure organizer / observation | `.27.3.17` / `.27.3.16` | Quality measure entries |
| Nested Reporting Parameters Act | `.17.3.8` | Reporting period |
| PI section | `.27.2.5` | Proportion `.27.3.28`, performed `.27.3.29` |
| IA section | `.27.2.4` | Organizer `.27.3.33`, performed `.27.3.27` |
| EHR Certification ID (CMS 2026) | `2.16.840.1.113883.3.2074.1` | Primary OID |
| EHR Certification ID (legacy) | `2.16.840.1.113883.3.72.1.1` | Fallback with warning |
| `programName` | `2.16.840.1.113883.3.249.7` | Validated program identifier |

## Pre-Check Validation Scope

- **Structural & Quality checks:** XML well-formedness; HL7 v3 namespace; QRDA-III templates; reporting parameters; EHR Certification ID; full-year period; `programName`; DENOM/NUMER bounds; case minimum `20`; data completeness warning; topped-out cap; inverse measures; unknown eCQM UUIDs.
- **PI & IA checks:** section presence, reporting period, HIE conflict, required PI measures, unknown IDs, non-canonical Y/N values, and IA activity count.

## `qpp.json` Export & Conversion Tool Parity

- Client-side builder lives in `src/core/qppJson.ts`.
- Structure and output verified for exact parity against `CMSgov/qpp-conversion-tool` `commandline.jar` for `at-risk-primary-care.xml`, `high-performer.xml`, and `complete-with-pi-ia.xml`.
- Emits Quality and PI with `cehrtId`, and IA without `cehrtId`.
- Excludes Cost (never present in QRDA-III or QPP JSON) and excludes simulated PI/IA what-if toggles.

## Submission Formats and Deadline

- **Submission deadline:** **March 31 at 8:00 PM ET**.
- **Accepted formats:** `qpp.cms.gov` accepts both QRDA-III XML and QPP JSON.

## CMS Data Source & Sync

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

## Snapshot Shape & Caveats

- `ecqm-compact.json` keys `measures` by uppercase `eMeasureUuid`; `indexes.byMeasureId` maps IDs like `005` to UUIDs; `indexes.byCmsId` maps CMS IDs like `CMS135v14`.
- CMS 2026 benchmarks publish a `percentiles` object (keys `1`, `10`, …, `90`, `99`), not a `deciles` array. QPPulse scores from `percentiles` verbatim; `deciles` is a derived p10–p90 view flagged `decilesDerived: true`.
- Benchmarks are filtered to `submissionMethod = "electronicHealthRecord"`. The **13 eCQMs without an EHR benchmark** show as `no-benchmark`: `102, 112, 113, 205, 338, 340, 462, 476, 481, 488, 494, 514, 515`.
- Topped-out cap status examples (`130` capped vs `143` cap removed for EHR) are detailed in [`scoring-and-rules.md`](scoring-and-rules.md#quality-scoring-top-6-and-simulation).
- `measures/2027/measures-data.json` publishes no `eMeasureUuid` values and `benchmarks/2027.json` does not exist yet. `2027 Preview` is limited to measure presence, CMS-ID changes (e.g. `001` `CMS122v14 → CMS122v15`, `130` `CMS68v15 → CMS68v16`), and core-measure metadata; QPPulse does not predict 2027 scores.
- A measure absent from the 2027 file is a data fact, not a legal determination that CMS retired it.
- `measures/2026/measures-data.json` omits `weight` and `submissionMethods` for PI and IA; PI point weights (`100` base + up to `5` bonus) live as explicit PY 2026 constants in `src/core/piIaScorer.ts`.
