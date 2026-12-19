# Synthetic QRDA-III Samples

These three XML files are **synthetic, fabricated examples** for QPPulse. They are not real patient records, not real clinician submissions, and not official CMS files. They contain **no PHI**. All population counts are invented for demonstration. Do not submit them to CMS or load real PHI into this demo.

## What is real and what is placeholder

| Item | Value | Notes |
| --- | --- | --- |
| eMeasure UUIDs | Real CMS 2026 eCQM UUIDs | Looked up in `public/data/ecqm-compact.json` (from `CMSgov/qpp-measures-data@396bac604090`). |
| Measure IDs and titles | Real CMS 2026 metadata | Examples: `CMS122v14` (001), `CMS135v14` (005), `CMS68v15` (130), `CMS165v14` (236), `CMS90v15` (377). |
| CMS EHR Certification ID | `0015E00DEMO0001` | A **placeholder** (15 characters), not a real product ID. The submission-blockers sample removes it on purpose. |
| Reporting period | 2026-01-01 to 2026-12-31 | Full-year period, matching the 2026 performance year. |
| Patient counts | Invented | Fabricated `IPOP`, `DENOM`, `DENEX`, `DENEXCEP`, and `NUMER` counts. |
| Document IDs | `00000000-0000-4000-8000-00000000000N` | Fake IDs used only for the synthetic organizers. |

The files use the QRDA-III Category I layout that QPPulse parses. Each `ASSERTION` observation names a population (`IPOP`, `DENOM`, `DENEX`, `DENEXCEP`, `NUMER`) and holds the count in a nested `MSRAGG` observation with `xsi:type="INT"`. QPPulse does not validate against the official HL7 QRDA-III schema. A clean pre-check here does not mean the file is submission-ready.

## Files and expected baseline results

All results use the default QPPulse options: weights Quality 30 / PI 25 / IA 15 / Cost 30, PI 80, IA 60, Cost 70, small practice off, data completeness 100%, threshold 75.0. Benchmarks are the real CMS 2026 EHR percentiles in the snapshot.

### 1. `at-risk-primary-care.xml` (default sample)

A 7-measure eCQM file with 0 validation blockers and 1 warning (`COMPLETENESS_UNVERIFIED`).

| Measure | Pop. | Eligible | NUMER | Rate | Points | Top six |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| 001 `CMS122v14` (inverse) | 20 | 20 | 20 | 100% | 1.0 | yes (rank 6) |
| 005 `CMS135v14` | 40 | 40 | 36 | 90% | 9.1 | yes (rank 2) |
| 130 `CMS68v15` (7.0-point cap applied) | 50 | 50 | 50 | 100% | 7.0 | yes (rank 5) |
| 134 `CMS2v15` | 50 | 50 | 35 | 70% | 8.2 | yes (rank 4) |
| 236 `CMS165v14` | 50 | 50 | 40 | 80% | 9.2 | yes (rank 1) |
| 377 `CMS90v15` | 20 | 20 | 0 | 0% | 1.0 | no (rank 7) |
| 438 `CMS347v9` | 50 | 50 | 43 | 86% | 8.9 | yes (rank 3) |

- Quality raw points: **43.4 / 60** (quality category score 72.33).
- Composite score: **71.7**, below the 75.0 threshold.
- Payment adjustment: **-0.528%**.
- Highest-ROI opportunity: close 1 gap on **377**. That raises 377 from 0% to 5% (8.2 points), pushes it into the top six, and moves the composite to **75.3** (+3.6 points). Two closures on 377 give **76.0**. Twenty closures cap 377 at 10.0 points (composite 76.2).
- Measure 130 is already at its 7.0-point topped-out cap. Measure 001 is inverse, so lowering its numerator raises its score.

### 2. `submission-blockers.xml`

A 4-organizer file with deliberate submission defects. It has **4 validation blockers** and **1 warning**:

1. `EHR_CERT_ID_MISSING`: no CMS EHR Certification ID participant.
2. `NUMER_EXCEEDS_ELIGIBLE` on 134: NUMER 35 is greater than eligible 30.
3. `CASE_MINIMUM` on 236: eligible is 18, below the 20-patient case minimum.
4. `UNKNOWN_ECQM`: `AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE` is not in the CMS 2026 file.
5. `COMPLETENESS_UNVERIFIED` warning.

The simulator still scores the parsable measures: composite **59.55**, quality raw **19.1 / 60**, payment adjustment **-2.472%**. Measure 134 is clamped to its eligible denominator, earns 10.0 points, and is already at max. Measure 236 stays at 0 points because it is below the case minimum. The highest-ROI opportunity is 005 (1 closure for +0.35 composite points to its half-point gain). Fix the blockers in the Pre-Check Inspector before using any score from this file.

### 3. `high-performer.xml`

An 8-measure file with 0 validation blockers and 1 warning (`COMPLETENESS_UNVERIFIED`).

- Top six: 001 (10.0), 005 (10.0), 009 (10.0), 143 (10.0), 236 (10.0), 318 (10.0).
- Measure 130 is capped at 7.0 points and ranks 8. Measure 438 earns 10.0 points but ranks 7 and stays out of the top six because six measures with equal points win the measure-ID tie-break.
- Measure 143 is topped out, but its 7.0-point cap is removed for `electronicHealthRecord`, so it can earn 10.0 points.
- Quality raw points: **60 / 60** (quality category 100). Composite **80.0**, payment adjustment **+1.8%**.
- Every measure is already at its maximum score, so there is no care-gap opportunity to show.
- Readiness: 7 of 8 measures are still in the fetched 2027 file; **143 is absent from 2027**. Measures 001, 236, and 318 are 2027 core measures.

## Files

| File | Purpose |
| --- | --- |
| `at-risk-primary-care.xml` | Default demo: composite just below 75 with a clear swap-into-top-six opportunity. |
| `submission-blockers.xml` | Shows every major validation blocker and how blocked measures still affect simulation. |
| `high-performer.xml` | Shows the 60-point cap, the 7.0-point topped-out cap, top-six tie-breaks, and a 2027 removal. |
