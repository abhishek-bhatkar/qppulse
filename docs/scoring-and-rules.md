# Scoring Model, Rules, and Limits

See [CMS controls](cms-controls.md) for the tested scope and remaining gaps.

Decision-support demo using real public CMS 2026 data, not a CMS-certified scoring engine or official CMS scoring advice.

## UI Surface & Navigation

- **File Analysis** opens on upload. It shows original values, calculated Quality rates and local diagnostics. The text report excludes scenario changes. Run the separate schema and Schematron checks for structural validation.
- **Score Simulator** opens on sample selection. The baseline uses original Quality counts, standard weights, 100% assumed coverage, and provisional category scores where available. Missing PI, IA and Cost use suggested estimates of 80%, 60% and 70% respectively. Uploads require approval of missing estimates before the composite appears.
- **Reset simulation** clears gap closures and restores baseline assumptions and default revenue. **Reset** in the assumptions panel leaves gap closures and revenue intact. Both support undo.
- **2027 Preview** compares the original file with downloaded measure metadata. Scenario edits have no effect on this comparison.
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
  - Exclusions change modeled weights. Exact redistribution and eligibility for each exclusion remain unverified.
  - Mutually exclusive HIE pathways: A (`PI_HIE_1` + `PI_HIE_4`), B (`PI_HIE_5`), and C (`PI_HIE_6`).
  - Mandatory zero-score gates: `PI_PPHI_1`, `PI_PPHI_2`, `PI_INFBLO_1`.
  - Required PI proportion `<= 0` gates: numerator or denominator `<= 0` zeroes PI.
- **IA rules:** equal-weight boolean activities (`iaWeightsRemoved: true`; `2` required standard, `1` required small practice; `90`-day minimum period).
- **What-if toggles** leave original XML unchanged. The November 2026 CMS update permits either answer for electronic case reporting and prohibits both removed ONC attestations.

## Small-Practice Mode, Controls & Exports

- **Small-practice mode** assumes PI reweighting unless a qualifying submission is explicitly modeled.
- **Scenario controls:** PI, IA, and Cost score sliders; Quality / PI / IA / Cost weight sliders (non-`100` sums normalize and flag); small-practice toggle; reset.
- **Payment estimates** apply only to hypothetical covered professional services in 2028.
- **Markdown Action Plan export:** downloads current score, blockers, priority measures, planned closures, and assumptions.

## Default Scenario Options

| Option | Default | Notes |
| --- | --- | --- |
| Category weights | Quality 30%, PI 25%, IA 15%, Cost 30% | Small-practice reweighting uses 40%, 0%, 30%, 30% |
| Example category scores | PI 80, IA 60, Cost 70 | Samples or explicitly added estimates |
| Performance threshold | 75.0 | 2026 performance year |
| Coverage | Assumed 100% | Enter separate reported and all-payer eligible counts by measure |
| Case minimum | `20` | Eligible patients |
| Small-practice mode | Off | Toggleable in Scenario Controls |

## Payment Adjustment Model

| Condition | Adjustment |
| --- | --- |
| Above 75 | CMS determines the amount through budget-neutral scaling. |
| Exactly 75 | 0% |
| Below `75.0` | Linear from `0%` at `75.0` to `−9%` at `25%` of threshold (`18.75`), then flat `−9%` |
| Custom threshold `T` | Same scaling; floor at `0.25 × T` |

## Limits and Caveats

- Independent implementation of published 2026 rules for demonstration. **Not official CMS scoring advice.**
- An XML denominator alone cannot verify all-payer completeness.
- **Cost is never in QRDA-III or QPP JSON**—CMS calculates it from Medicare claims. Cost (and PI/IA when absent from the file) are user-entered scenario assumptions; weight mix is also an assumption unless it matches your final CMS weight.
- **Multi-year Level 1 (`_PRE`) limit** cannot be determined from a single-year XML export.
- Simulation controls change the plan only. QPPulse has no submission export.
- Part B estimator linearly multiplies payment adjustment by entered revenue; ignores collection periods, claim-level detail, and other Medicare payment rules.
- Pre-check validation covers a practical subset of QRDA-III checks, not full HL7 schema/Schematron validation, and does not replace certified EHR submission validation.
- Parser targets synthetic and typical eCQM/PI/IA exports; test your vendor export before relying on it.
- Demo is not a HIPAA-covered entity or business associate. Do not load real PHI.
