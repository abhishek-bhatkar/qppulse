# CMS controls for 2026 Traditional MIPS

QPPulse supports educational scenarios for individual clinicians. A calculated scenario does not establish submission readiness, eligibility, payment or clinical benefit. Use only synthetic data. The following decisions apply to the 2026 performance year and the 2028 payment year.

## Verification

1. Run `npm test` and `npm run build`. The build checks both snapshot digests and their common revision.
2. Download the [CMS 2026 QRDA III support archive](https://ecqi.healthit.gov/sites/default/files/2026-CMS-QRDA-III-v1.0-Support-Files.zip). Use Python 3 with lxml and its ISO Schematron resources. Run `python3 scripts/check-qrda.py cms.zip`. This local check expects all five CMS examples to pass the schema and Schematron error phase. It also expects all four synthetic demos to fail at least one structural check. Warnings are separate.
3. To check one synthetic input, run `python3 scripts/check-qrda.py cms.zip example.xml`. A schema failure or Schematron error returns a nonzero exit code. Browser File Check runs local diagnostics only. CMS business rules, identity, eligibility and API acceptance require separate validation.
4. For data updates, set `CMS_REVISION` to a full reviewed Git SHA and run `npm run sync:cms`. Check the diff against [CMS measure data](https://github.com/CMSgov/qpp-measures-data), the [QRDA version index](https://ecqi.healthit.gov/qrda/versions) and effective-year updates. Review the generated timestamp as well. Record the revision and SHA-256 values from `shasum -a 256 public/data/*-compact.json` in `scripts/cms-snapshots.json` only after review. A digest pins the reviewed download. It does not establish CMS endorsement.

## Assessment register

| Finding | Implemented behavior | Remaining evidence or limitation |
|---|---|---|
| 01 | Removed CMS JSON download and converter. Simulations affect plans only. | Submission is unsupported. |
| 02 | Impossible counts stay invalid. Duplicate PI and IA records block scenarios. | No partial conversion, inferred reporting dates or automated end-to-end reporting declaration. |
| 03 | Separate CMS XSD and Schematron command, local diagnostics in browser. | [CMS implementation guide](https://ecqi.healthit.gov/sites/default/files/2026-CMS-QRDA-III-EC-IG-v1.1.pdf) and structural checks do not cover every submission edit. |
| 04 | TIN format, NPI checksum, year and calendar checks. Null-flavored IDs provide no usable identifier. | Ownership and annual EHR certification require verification. |
| 05 | Require Traditional individual context and reject MVP markers. | Group, APP, SSP, APM and MVP calculations unavailable. |
| 06 | Retain raw observations by organizer. Withhold ambiguous and all seven multi-rate records. | Population aggregation remains unsupported. |
| 07 | Block both removed ONC attestations regardless of answer. | [November 2026 PI guidance](https://qpp.cms.gov/reporting-requirements/ways-to-report/traditional-mips/promoting-interoperability) supersedes the older IG for these items. |
| 08 | A Yes or No answer to electronic case reporting satisfies the suppressed measure. An applicable exclusion is a separate path. Omission risks zero PI. | Confirm actual exclusion grounds. |
| 09 | Test PI windows at 179 and 180 days. Missing certification and invalid windows prevent ordinary scoring. | Verify the annual certification and supporting attestations externally. |
| 10 | Distinguish engagement levels, conflicts and exclusions. Cap modeled PI at 100. | Exact redistribution, production history, SAFER assessment and security evidence need independent verification. |
| 11 | Test the usual 89 and 90 day IA boundaries and the humanitarian activity's 60-day window. | Actual activity dates, six-month volunteer registration and prior attestations require records. |
| 12 | Model standard or qualifying one-activity individual scenarios. | [CMS IA rules](https://qpp.cms.gov/reporting-requirements/ways-to-report/traditional-mips/improvement-activities) for groups, medical homes and APM credit are outside the individual model. |
| 13 | Per-measure reported and eligible inputs override assumed coverage. Test 74.99% and 75%. | Verify all-payer counts at the source. |
| 14 | Warn about reporting sufficiency and count each distinct measure once. | The ordinary six-slot model cannot establish applicability, other submissions or specialty sets. |
| 15 | Separate case minimum warnings from structural failures. Mark missing historical benchmarks provisional. | Verify measure-specific exceptions, later benchmarks and bonus eligibility. |
| 16 | Invalid inputs cannot earn points or fill a counted slot. [Blocked example](proof/blocked.png). | Correct the source before modeling. |
| 17 | Test direct and inverse interpolation, caps, tie handling and selection. | [CMS Quality](https://qpp.cms.gov/reporting-requirements/ways-to-report/traditional-mips/quality) adjustments for improvement, claims, facility scoring and additional awards are excluded. Exact final scoring parity is unverified. |
| 18 | Explicitly model a qualifying PI submission for [small practices](https://qpp.cms.gov/resources/small-practice). A row alone never changes weights. | Confirm submission and status in QPP. |
| 19 | Mark eligibility unknown and custom weights hypothetical. | Verify [participation](https://qpp.cms.gov/eligibility-participation/eligibility/determination) and [exceptions](https://qpp.cms.gov/eligibility-participation/eligibility/exceptions?py=2026) separately. |
| 20 | Keep Cost separate and offer small-practice dual reweighting examples. | [CMS calculates Cost](https://qpp.cms.gov/reporting-requirements/ways-to-report/traditional-mips/cost) from claims and attribution. This app cannot determine case eligibility. |
| 21 | Withhold positive dollars and percentages. [Simulated 75.3](proof/scaled.png) shows CMS scaling. | See [CMS payment adjustments](https://qpp.cms.gov/scoring-payment/payment). |
| 22 | Preserve four decimal places near 75. | This is model precision. CMS final rounding remains unverified. |
| 23 | Share category sources, coverage and weights across print, Markdown and CSV. | Planning outputs only. |
| 24 | Label numerator direction and modeled gains. | A modeled change cannot establish care delivered or documentation. |
| 25 | Derive future-year warnings from the snapshot and remove unsupported policy reminders. | No 2027 score prediction. |
| 26 | Pin upstream revision, review snapshot hashes and reject mixed versions. | Review changes before each refresh. |

The [decision log](cms-decisions.tsv) records the verification steps. Neither local tests nor structural checks provide certification.
