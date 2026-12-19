# Synthetic QRDA-III Samples

These three XML files are **synthetic, fabricated examples** for QPPulse. They are not real patient records, not real clinician submissions, and not official CMS files. They contain **no PHI**. All population counts are invented for demonstration. Do not submit them to CMS or load real PHI into this demo.

## What is real and what is placeholder

| Item | Value | Notes |
| --- | --- | --- |
| eMeasure UUIDs and population UUIDs | Real CMS 2026 eCQM UUIDs | Looked up in `public/data/ecqm-compact.json` (from `CMSgov/qpp-measures-data@396bac604090`) and `CMSgov/qpp-conversion-tool` 2026 `measures-data.json`. All included measures are single-subpopulation CMS 2026 eCQMs with only their allowed population types. |
| Measure IDs and titles | Real CMS 2026 metadata | Examples: `CMS122v14` (001), `CMS135v14` (005), `CMS144v14` (008), `CMS68v15` (130), `CMS165v14` (236), `CMS50v14` (374), `CMS90v15` (377), `CMS75v14` (378). |
| Program name | `MIPS_INDIV` | In `informationRecipient/intendedRecipient/id[@root="2.16.840.1.113883.3.249.7"]`. |
| CMS EHR Certification ID | `0015E00DEMO0001` | A **placeholder** (15 characters) under CMS 2026 OID `2.16.840.1.113883.3.2074.1` (`participant[@typeCode="OTH"]/associatedEntity[@classCode="PROG"]`). The submission-blockers sample removes it on purpose. |
| NPI / TIN | `1234567893` / `123456789` | Fabricated placeholders in `documentationOf/serviceEvent/performer`. |
| Reporting period | 2026-01-01 to 2026-12-31 | Full-year period in both the nested Reporting Parameters Act (`2.16.840.1.113883.10.20.17.3.8`) inside the Measure Section and `documentationOf/serviceEvent/effectiveTime`. |
| Patient counts | Invented | Fabricated counts for each measure's allowed population types (`IPOP`, `DENOM`, `DENEX`, `DENEXCEP`, `NUMER`). |
| Document / organizer IDs | `11111111-...` / `00000000-0000-4000-8000-00000000000N` | Fake IDs used only for the synthetic documents and organizers. |

The files follow the CMS 2026 QRDA-III IG structure (`ClinicalDocument` `2.16.840.1.113883.10.20.27.1.2:2025-05-01`, Measure Section `.27.2.3:2025-05-01` + `.27.2.1:2020-12-01` with nested Reporting Parameters Act, organizers `.27.3.17:2025-05-01`, measure data observations `.27.3.16:2025-05-01` alongside `.27.3.5:2016-09-01`, and real `reference/externalObservation/id/@root` population UUIDs). Each `ASSERTION` observation holds the count in a nested `MSRAGG` observation with `xsi:type="INT"`. QPPulse itself does not run full HL7 Schematron validation, so a clean pre-check here does not guarantee submission acceptance.

## Verified `CMSgov/qpp-conversion-tool` (2026) results

Tested with `/tmp/qpp-conversion-tool/commandline/target/commandline.jar` outputting to `/tmp/qpp-verify-after/`:

| File | Converter output | Errors |
| --- | --- | --- |
| `at-risk-primary-care.xml` | `at-risk-primary-care-qpp.json` | **0 errors** |
| `high-performer.xml` | `high-performer-qpp.json` | **0 errors** |
| `submission-blockers.xml` | `submission-blockers-error.json` | Passes structural code-5 gate; fails with **errorCode `6`** (unknown GUID `aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee`) |

## Files and expected baseline results

All results use the default QPPulse options: weights Quality 30 / PI 25 / IA 15 / Cost 30, PI 80, IA 60, Cost 70, small practice off, data completeness 100%, threshold 75.0. Benchmarks are the real CMS 2026 EHR percentiles in the snapshot.

### 1. `at-risk-primary-care.xml` (default sample)

A 7-measure single-stratum eCQM file with 0 validation blockers and 1 warning (`COMPLETENESS_UNVERIFIED`).

| Measure | Pop. | Eligible | NUMER | Rate | Points | Top six |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| 001 `CMS122v14` (inverse) | 20 | 20 | 20 | 100% | 1.0 | yes (rank 6) |
| 005 `CMS135v14` | 40 | 40 | 36 | 90% | 9.1 | yes (rank 2) |
| 130 `CMS68v15` (7.0-point cap applied) | 50 | 50 | 50 | 100% | 7.0 | yes (rank 5) |
| 134 `CMS2v15` | 50 | 50 | 35 | 70% | 8.2 | yes (rank 4) |
| 236 `CMS165v14` | 50 | 50 | 40 | 80% | 9.2 | yes (rank 1) |
| 374 `CMS50v14` | 50 | 50 | 39 | 78% | 8.9 | yes (rank 3) |
| 377 `CMS90v15` | 20 | 20 | 0 | 0% | 1.0 | no (rank 7) |

- Quality raw points: **43.4 / 60** (quality category score 72.33).
- Composite score: **71.7**, below the 75.0 threshold.
- Payment adjustment: **-0.528%**.
- Highest-ROI opportunity: close 1 gap on **377**. That raises 377 from 0% to 5% (8.2 points), pushes it into the top six, and moves the composite to **75.3** (+3.6 points). Two closures on 377 give **76.0**. Twenty closures cap 377 at 10.0 points (composite 76.2).
- Measure 130 is already at its 7.0-point topped-out cap. Measure 001 is inverse, so lowering its numerator raises its score.

### 2. `submission-blockers.xml`

A 4-organizer file with a valid CMS 2026 IG wrapper and deliberate submission defects. It has **4 validation blockers** and **1 warning**:

1. `EHR_CERT_ID_MISSING`: no CMS EHR Certification ID participant.
2. `NUMER_EXCEEDS_ELIGIBLE` on 134: NUMER 35 is greater than eligible 30.
3. `CASE_MINIMUM` on 236: eligible is 18, below the 20-patient case minimum.
4. `UNKNOWN_ECQM`: `AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE` is not in the CMS 2026 file.
5. `COMPLETENESS_UNVERIFIED` warning.

The simulator still scores the parsable measures: composite **59.55**, quality raw **19.1 / 60**, payment adjustment **-2.472%**. Measure 134 is clamped to its eligible denominator, earns 10.0 points, and is already at max. Measure 236 stays at 0 points because it is below the case minimum. The highest-ROI opportunity is 005 (1 closure for +0.35 composite points to its half-point gain). Fix the blockers in the Pre-Check Inspector before using any score from this file.

### 3. `high-performer.xml`

An 8-measure single-stratum file with 0 validation blockers and 1 warning (`COMPLETENESS_UNVERIFIED`).

- Top six: 001 (10.0), 005 (10.0), 008 (10.0), 236 (10.0), 318 (10.0), 374 (10.0).
- Measure 378 (`CMS75v14`, inverse, 0/40) earns 10.0 points but ranks 7 and stays out of the top six because six measures with equal points win the measure-ID tie-break.
- Measure 130 is capped at 7.0 points and ranks 8.
- Quality raw points: **60 / 60** (quality category 100). Composite **80.0**, payment adjustment **+1.8%**.
- Every measure is already at its maximum score, so there is no care-gap opportunity to show.
- Readiness: 7 of 8 measures are still in the fetched 2027 file; **378 is absent from 2027**. Measures 001, 005, 008, and 236 are 2027 core measures.

## Files

| File | Purpose |
| --- | --- |
| `at-risk-primary-care.xml` | Default demo: composite just below 75 with a clear swap-into-top-six opportunity. |
| `submission-blockers.xml` | Shows every major validation blocker and how blocked measures still affect simulation. |
| `high-performer.xml` | Shows the 60-point cap, the 7.0-point topped-out cap, top-six tie-breaks, and a 2027 removal. |
