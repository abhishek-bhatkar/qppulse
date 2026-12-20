# Scoring Model, Rules, and Limits

Back to [`README.md`](../README.md). For CMS data snapshots, QRDA-III template OIDs, and `qpp.json` conformance, see [`cms-data-and-compliance.md`](cms-data-and-compliance.md). For module layout and test coverage, see [`architecture.md`](architecture.md).

Decision-support demo using real public CMS 2026 data, not a CMS-certified scoring engine or official CMS scoring advice.

## UI Surface & Navigation

- **`Score & Simulator`:** composite gauge, baseline vs simulated score, payment adjustment, raw Quality points, gap to threshold, **Highest-ROI Opportunity** pill (one-click apply), scenario controls, category chart, measure cards, PI/IA cards, and Part B revenue estimator.
- **`File Check`** (`PreCheckInspector`): `fail` (blocker), `warn`, and `pass` findings, parsed file metadata, and client-side CMS `qpp.json` export.
- **`2027 Preview`** (`Readiness2027`): per-measure 2027 mapping, CMS-ID changes, core-measure flags, 2026-to-2027 diff, and CMS-data facts separated from general policy reminders.
- **Jump strip:** above-the-fold `Quality` | `PI` | `IA` links (`#quality-section`, `#pi-section`, `#ia-section`). Quality-only files include a one-click **`Load Full (PI + IA) sample`** button.
- **Data Source footer:** shows CMS commit SHA, performance year, benchmark year, data completeness threshold, case minimum, source files, and `_meta` snapshot notes.

## Quality Scoring, Top-6, and Simulation

- **Direct & inverse measures:** linear decile interpolation from real 2026 EHR `percentiles` (`1.0`-pt floor below p1; `10` pts at/above p90; mirrored deciles for inverse measures where lower rates score higher). Partial decile fractions round to tenths and truncate at `0.9`.
- **Topped-out cap:** `7.0`-pt cap applies only when `isToppedOutByProgram` is `true` and `sevenPointCapRemoved` omits `electronicHealthRecord`. For example, measure `143` is topped out with the cap removed for EHR (can earn `10.0` pts), whereas measure `130` is capped at `7.0` pts.
- **CMS 2026 Top-6 selection:**
  - Reserves one slot for the highest-scoring Outcome measure.
  - Falls back to High-Priority if no Outcome is eligible, or leaves the required slot at `0/10` (denominator stays `60`).
  - Excludes unscoreable measures (`invalid-counts`, `zero-denominator`, `ambiguous-multi-strata`) from slot selection.
  - Breaks ties by ascending numeric `measureId`.
  - Keeps all submitted measures visible, including backups and `Not counted · Displaced` reasons.
- **Zero-point gates:** no benchmark, eligible count `< 20`, or data completeness `< 75%` scores `0` pts (unless Small-Practice mode applies the `3`-pt floor). Unknown or ambiguous multi-strata UUIDs never score guessed points.
- **Care-gap simulator:** per-measure closure sliders (direct adds `NUMER`; inverse subtracts). Tracks score deltas, Top-6 swaps, capped measures, and recomputes ROI ranking after each change.

## Promoting Interoperability (PI) & Improvement Activities (IA)

- **Active Engagement badges:** `Level 1` (`_PRE`, 1-year CMS limit) and `Level 2` (`_PROD`).
- **PI rules (`100` base + up to `5` bonus):**
  - All `11` CMS 2026 exclusions with exact weight redistribution: `PI_LVPP_1`, `PI_EP_2_EX_1`, `PI_EP_2_EX_2`, `PI_LVOTC_1`, `PI_LVITC_2`, `PI_PHCDRR_1_EX_1`–`3`, `PI_PHCDRR_3_EX_1`–`3`.
  - Mutually exclusive HIE pathways: A (`PI_HIE_1` + `PI_HIE_4`), B (`PI_HIE_5`), and C (`PI_HIE_6`).
  - Mandatory zero-score gates: `PI_PPHI_1`, `PI_PPHI_2`, `PI_INFBLO_1`.
  - Required PI proportion `<= 0` gates: numerator or denominator `<= 0` zeroes PI.
- **IA rules:** equal-weight boolean activities (`iaWeightsRemoved: true`; `2` required standard, `1` required small practice; `90`-day minimum period).
- **Read-only PI/IA what-if toggles:** preview attestation and exclusion toggles without mutating parsed data. Strictly isolated from `buildQppJson()` and CMS JSON export; raw PI numerator/denominator counts are not editable.

## Small-Practice Mode, Controls & Exports

- **Small-Practice mode:** `3`-pt measure floor, `+6` Quality bonus (capped at `60`), `1` IA activity, and automatic PI reweighting to `40 / 0 / 30 / 30` when no PI data is in the file. Voluntary PI data keeps `30 / 25 / 15 / 30`.
- **Scenario controls:** PI, IA, and Cost score sliders; Quality / PI / IA / Cost weight sliders (non-`100` sums normalize and flag); small-practice toggle; reset.
- **Part B revenue estimator:** translates predicted payment adjustment percentage into dollars from entered Part B fee-for-service revenue, with scenario range.
- **Markdown Action Plan export:** downloads current score, blockers, priority measures, planned closures, and assumptions.

## Default Scenario Options

| Option | Default | Notes |
| --- | --- | --- |
| Category weights | Quality `30` / PI `25` / IA `15` / Cost `30` | Auto-reweighted to `40 / 0 / 30 / 30` in Small-Practice mode with no PI data |
| Fallback category scores | PI `80`, IA `60`, Cost `70` | Overridden by parsed PI/IA when present |
| Performance threshold | `75.0` | Customizable |
| Data completeness | `100%` | Assumed until confirmed |
| Case minimum | `20` | Eligible patients |
| Small-practice mode | Off | Toggleable in Scenario Controls |

## Payment Adjustment Model

| Condition | Adjustment |
| --- | --- |
| At or above `75.0` | `+9 × (composite − 75) / 25`%, up to `+9%` |
| Below `75.0` | Linear from `0%` at `75.0` to `−9%` at `25%` of threshold (`18.75`), then flat `−9%` |
| Custom threshold `T` | Same scaling; floor at `0.25 × T` |

## Limits and Caveats

- Independent implementation of published 2026 rules for demonstration. **Not official CMS scoring advice.**
- QRDA-III does not carry all-payer data completeness. Validator warns and assumes `100%` until confirmed; test lower values in Scenario Controls.
- **Cost is never in QRDA-III or QPP JSON**—CMS calculates it from Medicare claims. Cost (and PI/IA when absent from the file) are user-entered scenario assumptions; weight mix is also an assumption unless it matches your final CMS weight.
- **Multi-year Level 1 (`_PRE`) limit** cannot be determined from a single-year XML export.
- **PI/IA what-if toggles** are preview-only and excluded from `qpp.json` export; raw PI numerator/denominator counts cannot be edited in the UI.
- Submission deadline and accepted `qpp.cms.gov` formats are documented in [`cms-data-and-compliance.md`](cms-data-and-compliance.md#submission-formats-and-deadline).
- Part B estimator linearly multiplies payment adjustment by entered revenue; ignores collection periods, claim-level detail, and other Medicare payment rules.
- Pre-check validation covers a practical subset of QRDA-III checks, not full HL7 schema/Schematron validation, and does not replace certified EHR submission validation.
- Parser targets synthetic and typical eCQM/PI/IA exports; test your vendor export before relying on it.
- Demo is not a HIPAA-covered entity or business associate. Do not load real PHI.
