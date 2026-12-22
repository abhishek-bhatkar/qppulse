import { iaWindowDays, PI_MIN_REPORTING_DAYS, reportingDaysBetween, reportingPeriodInYear, scoreIa, scorePi } from './piIaScorer'
import { getRatePercent, isOutcomeMeasureType } from './scorer'
import {
  CMS_2026_TEMPLATE_EXTENSION,
  CMS_PROGRAM_NAMES,
  CMS_TEMPLATE_ROOTS,
  type EcqmData,
  type MeasureRecord,
  type ParsedMeasure,
  type ParsedQrda,
  type ValidationFinding,
  type ValidationOptions,
} from './types'

const EHR_CERT_RE = /^[A-Za-z0-9]{15}$/
const DATE_RE = /^\d{8}$/
const PROGRAM_NAME_SET = new Set<string>(CMS_PROGRAM_NAMES)

function validNpi(value: string): boolean {
  if (!/^\d{10}$/.test(value)) return false
  // The NPI Luhn calculation includes the 80840 issuer prefix.
  let sum = 24
  for (let i = 0; i < value.length; i++) {
    const digit = Number(value[i]) * (i % 2 ? 1 : 2)
    sum += digit > 9 ? digit - 9 : digit
  }
  return sum % 10 === 0
}

export function isSupportedProgram(parsed: ParsedQrda): boolean {
  return parsed.ok && parsed.programName === 'MIPS_INDIV' && parsed.mvpPresent === false
}

function measureLabel(measure: ParsedMeasure, record: MeasureRecord | undefined): string {
  if (record) return `${record.measureId} ${record.cmsId ?? ''}`.trim()
  return measure.rawUuid || measure.eMeasureUuid
}

function expectedYear(data: EcqmData): number {
  return data._meta.measureYear
}

export function validateQrda(
  parsed: ParsedQrda,
  data: EcqmData,
  options: ValidationOptions = {},
): ValidationFinding[] {
  const findings: ValidationFinding[] = []
  const meta = data._meta

  /* ---------------------------- File-level checks --------------------------- */

  if (!parsed.ok) {
    findings.push({
      severity: 'fail',
      code: parsed.error?.code ?? 'XML_MALFORMED',
      title: 'XML could not be parsed',
      detail: parsed.error?.detail
        ? `${parsed.error.message} ${parsed.error.detail}`
        : (parsed.error?.message ?? 'Unknown parse error.'),
      fixHint: 'Open the file in an XML editor, confirm it is well-formed QRDA-III, and export it again.',
    })
    return findings
  }

  findings.push({
    severity: 'pass',
    code: 'XML_WELL_FORMED',
    title: 'XML is well-formed',
    detail: `Parsed ${parsed.measures.length} measure organizer group(s).`,
    fixHint: 'No action needed.',
  })

  if (parsed.rootLocalName === 'ClinicalDocument') {
    findings.push({
      severity: 'pass',
      code: 'ROOT_CLINICAL_DOCUMENT',
      title: 'Root element is ClinicalDocument',
      detail: `Namespace: ${parsed.namespaceUri ?? 'none declared'}.`,
      fixHint: 'No action needed.',
    })
  } else {
    findings.push({
      severity: 'fail',
      code: 'ROOT_NOT_CLINICAL_DOCUMENT',
      title: 'Root element is not ClinicalDocument',
      detail: `Found root element <${parsed.rootLocalName ?? 'unknown'}>. QRDA-III documents require <ClinicalDocument>.`,
      fixHint: 'Submit a QRDA Category III ClinicalDocument export.',
    })
  }

  if (parsed.namespaceUri === 'urn:hl7-org:v3') {
    findings.push({
      severity: 'pass',
      code: 'HL7_NAMESPACE',
      title: 'HL7 v3 namespace is correct',
      detail: 'Root uses urn:hl7-org:v3.',
      fixHint: 'No action needed.',
    })
  } else {
    findings.push({
      severity: 'warn',
      code: 'HL7_NAMESPACE_MISSING',
      title: 'HL7 v3 namespace not declared on root',
      detail: `Root namespace is ${parsed.namespaceUri ?? 'none'}. The parser falls back to local names.`,
      fixHint: 'Declare xmlns="urn:hl7-org:v3" on ClinicalDocument.',
    })
  }

  const hasCms2026DocTemplate = parsed.documentTemplateIds.some(
    (t) => t.root === CMS_TEMPLATE_ROOTS.qrda3 && t.extension === CMS_2026_TEMPLATE_EXTENSION,
  )
  const hasAnyCms2026Root = parsed.qrdaTemplateIds.includes(CMS_TEMPLATE_ROOTS.qrda3)
  const hasLegacyDocTemplate = parsed.qrdaTemplateIds.includes(CMS_TEMPLATE_ROOTS.qrda3Legacy)

  if (hasCms2026DocTemplate) {
    findings.push({
      severity: 'pass',
      code: 'QRDA3_TEMPLATE',
      title: 'QRDA-III document template is present',
      detail: `templateId ${CMS_TEMPLATE_ROOTS.qrda3} (extension ${CMS_2026_TEMPLATE_EXTENSION}) found on ClinicalDocument.`,
      fixHint: 'No action needed.',
    })
  } else if (hasAnyCms2026Root || hasLegacyDocTemplate) {
    const foundRef = parsed.documentTemplateIds.find(
      (t) => t.root === CMS_TEMPLATE_ROOTS.qrda3 || t.root === CMS_TEMPLATE_ROOTS.qrda3Legacy,
    )
    const foundLabel = foundRef
      ? `${foundRef.root}${foundRef.extension ? ` (extension ${foundRef.extension})` : ' (no extension)'}`
      : CMS_TEMPLATE_ROOTS.qrda3Legacy
    findings.push({
      severity: 'warn',
      code: 'QRDA3_TEMPLATE_LEGACY',
      title: 'QRDA-III document template is not the CMS 2026 version',
      detail: `Found ${foundLabel}. CMS 2026 requires templateId ${CMS_TEMPLATE_ROOTS.qrda3} with extension ${CMS_2026_TEMPLATE_EXTENSION} on ClinicalDocument.`,
      fixHint: `Ask your EHR vendor to export using templateId ${CMS_TEMPLATE_ROOTS.qrda3} extension="${CMS_2026_TEMPLATE_EXTENSION}".`,
    })
  } else {
    findings.push({
      severity: 'fail',
      code: 'QRDA3_TEMPLATE_MISSING',
      title: 'QRDA-III document templateId is missing',
      detail: `Expected templateId root ${CMS_TEMPLATE_ROOTS.qrda3} (extension ${CMS_2026_TEMPLATE_EXTENSION}) on ClinicalDocument.`,
      fixHint: 'Use a CMS QRDA Category III exporter and include the QRDA-III templateId.',
    })
  }

  const hasMeasureSection = parsed.sectionTemplateIds.includes(CMS_TEMPLATE_ROOTS.measureSection)
  findings.push(
    hasMeasureSection
      ? {
          severity: 'pass',
          code: 'MEASURE_SECTION_PRESENT',
          title: 'Measure Section template is present',
          detail: `Section templateId ${CMS_TEMPLATE_ROOTS.measureSection} found.`,
          fixHint: 'No action needed.',
        }
      : {
          severity: 'fail',
          code: 'MEASURE_SECTION_MISSING',
          title: 'Measure Section template is missing',
          detail: `Expected a <section> with templateId root ${CMS_TEMPLATE_ROOTS.measureSection}.`,
          fixHint: 'Export the QRDA-III Measure Section with measure organizers.',
        },
  )

  const hasReportingParams =
    parsed.sectionTemplateIds.includes(CMS_TEMPLATE_ROOTS.reportingParametersSection) ||
    parsed.hasReportingParametersAct
  findings.push(
    hasReportingParams
      ? {
          severity: 'pass',
          code: 'REPORTING_PARAMETERS_PRESENT',
          title: 'Reporting Parameters section template is present',
          detail: parsed.hasReportingParametersAct
            ? `Reporting Parameters Act (${CMS_TEMPLATE_ROOTS.reportingParametersAct}) found.`
            : `Section templateId ${CMS_TEMPLATE_ROOTS.reportingParametersSection} found.`,
          fixHint: 'No action needed.',
        }
      : {
          severity: 'warn',
          code: 'REPORTING_PARAMETERS_MISSING',
          title: 'Reporting Parameters section template is missing',
          detail: `Expected a <section> with templateId root ${CMS_TEMPLATE_ROOTS.reportingParametersSection} or Reporting Parameters Act ${CMS_TEMPLATE_ROOTS.reportingParametersAct}.`,
          fixHint: 'Include the Reporting Parameters section so CMS can read the reporting period.',
        },
  )

  // Program name (informationRecipient/intendedRecipient/id[@root="2.16.840.1.113883.3.249.7"])
  const programName = parsed.programName
  if (!programName) {
    findings.push({
      severity: 'warn',
      code: 'PROGRAM_NAME_MISSING',
      title: 'Reporting program name is missing',
      detail: `No informationRecipient/intendedRecipient/id[@root="${CMS_TEMPLATE_ROOTS.programNameRoot}"]/@extension was found. CMS 2026 requires a valid program name such as MIPS_INDIV or MIPS_GROUP.`,
      fixHint: 'Include the CMS reporting program in informationRecipient/intendedRecipient/id.',
    })
  } else if (!PROGRAM_NAME_SET.has(programName.toUpperCase())) {
    findings.push({
      severity: 'fail',
      code: 'PROGRAM_NAME_INVALID',
      title: 'Reporting program name is invalid',
      detail: `Found "${programName}". Expected one of: ${CMS_PROGRAM_NAMES.join(', ')}.`,
      fixHint: 'Set informationRecipient/intendedRecipient/id/@extension to a valid CMS 2026 program name.',
    })
  } else {
    findings.push({
      severity: 'pass',
      code: 'PROGRAM_NAME_PRESENT',
      title: 'Reporting program name is valid',
      detail: `programName=${programName}.`,
      fixHint: 'No action needed.',
    })
  }

  if (!isSupportedProgram(parsed)) {
    findings.push({
      severity: 'fail',
      code: 'UNSUPPORTED_PROGRAM',
      title: 'Reporting pathway is unsupported',
      detail: 'This simulator covers only Traditional MIPS individual reporting.',
      fixHint: 'Check the reporting pathway in QPP.',
    })
    if (programName && PROGRAM_NAME_SET.has(programName.toUpperCase())) {
      return findings.filter(f => !['MEASURE_SECTION_MISSING', 'REPORTING_PARAMETERS_MISSING'].includes(f.code))
    }
  }
  if (parsed.programName === 'MIPS_INDIV') {
    if (!parsed.tin || !/^\d{9}$/.test(parsed.tin)) {
      findings.push({
        severity: 'fail', code: 'TIN_INVALID', title: 'TIN is missing or malformed',
        detail: 'Individual reporting requires a nine-digit TIN.',
        fixHint: 'Correct the TIN in the source record.',
      })
    }
    if (!parsed.npi || !validNpi(parsed.npi)) {
      findings.push({
        severity: 'warn', code: 'NPI_INVALID', title: 'NPI is missing or malformed',
        detail: 'This model checks the ten-digit NPI and its checksum.',
        fixHint: 'Verify the NPI in the source record.',
      })
    }
  }
  parsed.piMeasures.forEach(({ measureId }, index) => {
    if (['PI_ONCDIR_1', 'PI_ONCACB_1'].includes(measureId.toUpperCase())) {
      findings.push({
        severity: 'fail', code: 'PI_REMOVED_ATTESTATION', measureId,
        title: 'Removed PI attestation present',
        detail: `PI entry ${index + 1} contains ${measureId}. CMS removed this attestation for 2026.`,
        fixHint: 'Obtain a corrected source record without the removed attestation.',
      })
    }
  })

  for (const rows of [parsed.piMeasures, parsed.iaMeasures]) {
    const seen = new Set<string>()
    for (const { measureId } of rows) {
      if (seen.has(measureId)) findings.push({
        severity: 'fail', code: 'DUPLICATE_ACTIVITY_OR_PI', measureId,
        title: 'Repeated activity or PI measure',
        detail: `${measureId} occurs more than once. No record has been selected for scoring.`,
        fixHint: 'Reconcile the entries in the source system.',
      })
      seen.add(measureId)
    }
  }

  // CMS EHR Certification ID
  const certId = parsed.ehrCertificationId
  if (!certId) {
    findings.push({
      severity: 'fail',
      code: 'EHR_CERT_ID_MISSING',
      title: 'CMS EHR Certification ID is missing',
      detail: `No participant/associatedEntity/id with root ${CMS_TEMPLATE_ROOTS.ehrCertificationIdRoot} (or legacy ${CMS_TEMPLATE_ROOTS.ehrCertificationIdRootLegacy}) was found. CMS rejects QRDA-III files without a Certification ID.`,
      fixHint: 'Add the 15-character CMS EHR Certification ID issued to your certified EHR product.',
    })
  } else if (!EHR_CERT_RE.test(certId)) {
    findings.push({
      severity: 'fail',
      code: 'EHR_CERT_ID_FORMAT',
      title: 'CMS EHR Certification ID format is invalid',
      detail: `Found "${certId}" (${certId.length} characters). Expected 15 uppercase alphanumeric characters.`,
      fixHint: 'Copy the 15-character CMS EHR Certification ID exactly as issued.',
    })
  } else {
    findings.push({
      severity: 'pass',
      code: 'EHR_CERT_ID_PRESENT',
      title: 'CMS EHR Certification ID is present',
      detail: `Certification ID ${certId} (15 characters, OID ${parsed.ehrCertIdOidSource === 'legacy' ? CMS_TEMPLATE_ROOTS.ehrCertificationIdRootLegacy : CMS_TEMPLATE_ROOTS.ehrCertificationIdRoot}).`,
      fixHint: 'No action needed.',
    })
  }

  if (parsed.ehrCertIdOidSource === 'legacy') {
    findings.push({
      severity: 'warn',
      code: 'EHR_CERT_ID_LEGACY_OID',
      title: 'CMS EHR Certification ID uses a legacy OID',
      detail: `Found Certification ID under legacy OID ${CMS_TEMPLATE_ROOTS.ehrCertificationIdRootLegacy}. CMS 2026 expects participant[@typeCode="OTH"]/associatedEntity[@classCode="PROG"]/id[@root="${CMS_TEMPLATE_ROOTS.ehrCertificationIdRoot}"].`,
      fixHint: `Ask your EHR vendor to emit the Certification ID with OID ${CMS_TEMPLATE_ROOTS.ehrCertificationIdRoot}.`,
    })
  }

  // Reporting period
  const year = expectedYear(data)
  const expectedLow = `${year}0101`
  const expectedHigh = `${year}1231`
  const period = parsed.reportingPeriod
  if (!period?.low || !period?.high) {
    findings.push({
      severity: 'fail',
      code: 'REPORTING_PERIOD_MISSING',
      title: 'Reporting period is missing',
      detail: `Expected Reporting Parameters Act (${CMS_TEMPLATE_ROOTS.reportingParametersAct}) or documentationOf/serviceEvent/effectiveTime low=${expectedLow} and high=${expectedHigh}.`,
      fixHint: 'Add the full-year measurement period to the Reporting Parameters Act or documentationOf/serviceEvent/effectiveTime.',
    })
  } else if (!DATE_RE.test(period.low) || !DATE_RE.test(period.high) || reportingDaysBetween(period) === null) {
    findings.push({
      severity: 'fail',
      code: 'REPORTING_PERIOD_FORMAT',
      title: 'Reporting period format is invalid',
      detail: `Found low="${period.low}", high="${period.high}". Expected YYYYMMDD.`,
      fixHint: 'Use YYYYMMDD date values in effectiveTime low and high.',
    })
  } else if (!period.low.startsWith(String(year)) || !period.high.startsWith(String(year))) {
    findings.push({
      severity: 'fail', code: 'REPORTING_PERIOD_WRONG_YEAR', title: 'Reporting period is outside the data year',
      detail: `Found ${period.low}–${period.high}. Expected ${year}.`,
      fixHint: 'Use a record for the selected performance year.',
    })
  } else if (period.low === expectedLow && period.high === expectedHigh) {
    findings.push({
      severity: 'pass',
      code: 'REPORTING_PERIOD_FULL_YEAR',
      title: `Reporting period is full-year ${year}`,
      detail: `low=${period.low}, high=${period.high}.`,
      fixHint: 'No action needed.',
    })
  } else {
    findings.push({
      severity: 'warn',
      code: 'REPORTING_PERIOD_PARTIAL',
      title: `Reporting period is not full-year ${year}`,
      detail: `Found low=${period.low}, high=${period.high}. Expected ${expectedLow} through ${expectedHigh} for a full-year MIPS eCQM report.`,
      fixHint: 'Confirm the reporting period covers the full calendar year, or file the correct partial-period justification.',
    })
  }

  /* --------------------------- Completeness note --------------------------- */

  const completenessThreshold = meta.dataCompletenessThreshold
  findings.push({
    severity: 'warn',
    code: 'COMPLETENESS_UNVERIFIED',
    title: 'Per-measure data completeness is unverified',
    detail: `The file does not establish all-payer eligible totals for each measure. CMS requires ${completenessThreshold}% coverage. The global percentage is a modeling assumption, not verification.`,
    fixHint: 'Compare each reported population with its all-payer eligible population for the full reporting period.',
  })

  /* ------------------------------ Parser notes ------------------------------ */

  for (const warning of parsed.warnings) {
    if (warning.startsWith('No QRDA-III measure organizers')) continue
    findings.push({
      severity: 'warn',
      code: 'PARSER_NOTE',
      title: 'Parser note',
      detail: warning,
      fixHint: 'Review the measure organizers in the XML.',
    })
  }

  /* ------------------------------- Measures -------------------------------- */

  if (parsed.measures.length === 0) {
    findings.push({
      severity: 'fail',
      code: 'NO_MEASURES',
      title: 'No eCQM measures were found',
      detail: 'No organizer with templateId 2.16.840.1.113883.10.20.27.3.1 and a valid eMeasureUuid was found.',
      fixHint: 'Add at least one measure section organizer referencing an eMeasureUuid.',
    })
  }

  const seenUuids = new Map<string, number>()

  for (const measure of parsed.measures) {
    seenUuids.set(measure.eMeasureUuid, (seenUuids.get(measure.eMeasureUuid) ?? 0) + 1)
    const record = data.measures[measure.eMeasureUuid]
    const label = measureLabel(measure, record)

    if (!record) {
      findings.push({
        severity: 'fail',
        code: 'UNKNOWN_ECQM',
        measureId: label,
        title: 'Unknown eCQM UUID',
        detail: `eMeasureUuid ${measure.rawUuid} is not in the CMS ${year} eCQM benchmark file (${Object.keys(data.measures).length} eCQMs checked).`,
        fixHint: 'Confirm the externalDocument id root is 2.16.840.1.113883.4.738 and the UUID matches a CMS 2026 eCQM.',
      })
      continue
    }

    if (record.metricType === 'multiPerformanceRate') {
      findings.push({
        severity: 'fail', code: 'MULTI_RATE_UNSUPPORTED', measureId: record.measureId,
        title: 'Multiple performance rates require separate review',
        detail: `Measure ${record.measureId} uses ${record.overallAlgorithm ?? 'multiple rates'}. This calculator cannot establish the correct rate from these counts.`,
        fixHint: 'Compare the population identifiers and strata with the measure specification.',
      })
    }
    if (measure.ambiguous) {
      findings.push({
        severity: 'warn',
        code: 'MULTI_STRATUM_AMBIGUOUS',
        measureId: label,
        title: 'Repeated population codes or measure organizers',
        detail: `${measure.organizerCount} organizers were found for ${measure.eMeasureUuid}. Counts are kept separate in populationSets and the scorer will not guess a combined rate.`,
        fixHint: 'Report one organizer per measure, or use a multi-rate aware aggregation before scoring.',
      })
    }

    if (measure.notes.length > 0) {
      for (const note of measure.notes) {
        if (note.startsWith('Multiple measure organizers')) continue
        findings.push({
          severity: 'warn',
          code: 'MEASURE_NOTE',
          measureId: label,
          title: 'Measure count note',
          detail: note,
          fixHint: 'Check the population observations for this measure.',
        })
      }
    }

    // Count parsing and negative values
    let countsClean = true
    for (const [code, raw] of Object.entries(measure.rawValues)) {
      if (raw === undefined) continue
      if (!/^-?\d+$/.test(raw.trim())) {
        countsClean = false
        findings.push({
          severity: 'fail',
          code: 'NON_INTEGER_COUNT',
          measureId: label,
          title: `Non-integer ${code} count`,
          detail: `${code} value "${raw}" is not an integer.`,
          fixHint: 'Report population counts as whole numbers with xsi:type="INT".',
        })
      }
    }
    for (const [code, value] of Object.entries(measure.populations)) {
      if (value === undefined) continue
      if (value < 0) {
        countsClean = false
        findings.push({
          severity: 'fail',
          code: 'NEGATIVE_COUNT',
          measureId: label,
          title: `Negative ${code} count`,
          detail: `${code} is ${value}. Population counts cannot be negative.`,
          fixHint: 'Correct the population count in the source EHR export.',
        })
      }
    }

    const denom = measure.populations.DENOM
    const numer = measure.populations.NUMER
    const denex = measure.populations.DENEX ?? 0
    const denexcep = measure.populations.DENEXCEP ?? 0

    if (measure.rawValues.DENOM !== undefined && denom === undefined) {
      // Already reported as non-integer; do not emit a duplicate missing message.
    }
    if (denom === undefined) {
      if (measure.rawValues.DENOM === undefined) {
        findings.push({
          severity: 'fail',
          code: 'MISSING_DENOM',
          measureId: label,
          title: 'Denominator (DENOM) is missing',
          detail: `Measure ${label} has no readable DENOM observation.`,
          fixHint: 'Add observation code="DENOM" with an integer value.',
        })
      }
      countsClean = false
    }
    if (numer === undefined) {
      if (measure.rawValues.NUMER === undefined) {
        findings.push({
          severity: 'fail',
          code: 'MISSING_NUMER',
          measureId: label,
          title: 'Numerator (NUMER) is missing',
          detail: `Measure ${label} has no readable NUMER observation.`,
          fixHint: 'Add observation code="NUMER" with an integer value.',
        })
      }
      countsClean = false
    }

    if (denom !== undefined && numer !== undefined && countsClean) {
      const eligible = denom - denex - denexcep

      if (eligible < 0) {
        findings.push({
          severity: 'fail',
          code: 'INVALID_DENOMINATOR',
          measureId: label,
          title: 'Exclusions exceed denominator',
          detail: `DENOM ${denom} - DENEX ${denex} - DENEXCEP ${denexcep} = ${eligible}. Eligible denominator cannot be negative.`,
          fixHint: 'Verify DENEX and DENEXCEP are subsets of DENOM.',
        })
      } else {
        if (numer > eligible) {
          findings.push({
            severity: 'fail',
            code: 'NUMER_EXCEEDS_ELIGIBLE',
            measureId: label,
            title: 'Numerator exceeds eligible denominator',
            detail: `NUMER ${numer} > DENOM - DENEX - DENEXCEP = ${eligible}. The reported rate is impossible.`,
            fixHint: 'Reconcile numerator, exclusion, and exception counts in the EHR export.',
          })
        }

        if (eligible < meta.caseMinimum) {
          findings.push({
            severity: 'warn',
            code: 'CASE_MINIMUM',
            measureId: label,
            title: `Eligible denominator is below the ${meta.caseMinimum}-patient case minimum`,
            detail: `Eligible = ${eligible}. A measure needs at least ${meta.caseMinimum} eligible patients to earn benchmark points.`,
            fixHint:
              'Add eligible patients to the denominator if the EHR query missed them, or use the small-practice 3-point floor for 1-15 clinician practices.',
          })
        } else {
          findings.push({
            severity: 'pass',
            code: 'CASE_MINIMUM_OK',
            measureId: label,
            title: `Eligible denominator meets the ${meta.caseMinimum}-patient case minimum`,
            detail: `Eligible = ${eligible} (DENOM ${denom} - DENEX ${denex} - DENEXCEP ${denexcep}).`,
            fixHint: 'No action needed.',
          })
        }
      }
    }

    if (record.benchmarkStatus === 'no-benchmark') {
      findings.push({
        severity: 'warn',
        code: 'NO_BENCHMARK',
        measureId: label,
        title: 'No CMS 2026 EHR benchmark for this eCQM',
        detail: `${label} is in the CMS ${year} eCQM list but has no electronicHealthRecord benchmark in benchmarks/${year}.json. A performance-period benchmark may become available; the estimate is provisional.`,
        fixHint: 'Choose a measure with an EHR benchmark, or rely on the small-practice 3-point floor if eligible.',
      })
    }

    if (record.isCapped) {
      findings.push({
        severity: 'pass',
        code: 'TOPPED_OUT_CAPPED',
        measureId: label,
        title: 'Topped-out 7-point cap applies',
        detail: `${label} is topped out by program (isToppedOutByProgram=true) and the cap is not removed for electronicHealthRecord. Maximum is 7.0 points.`,
        fixHint: 'Do not expect more than 7.0 points from this measure.',
      })
    }

    if (record.isInverse) {
      findings.push({
        severity: 'pass',
        code: 'INVERSE_MEASURE',
        measureId: label,
        title: 'Inverse measure',
        detail: `${label} is an inverse measure: a lower rate earns a higher score.`,
        fixHint: 'Close gaps by reducing the numerator, not increasing it.',
      })
    }
  }

  for (const [uuid, count] of seenUuids) {
    if (count > 1) {
      const record = data.measures[uuid]
      findings.push({
        severity: 'warn',
        code: 'DUPLICATE_MEASURE',
        measureId: record ? `${record.measureId} ${record.cmsId ?? ''}`.trim() : uuid,
        title: 'Measure appears more than once',
        detail: `eMeasureUuid ${uuid} appears in ${count} organizer groups.`,
        fixHint: 'Report each eCQM once per submission.',
      })
    }
  }

  /* ------------------- Quality Outcome / High-Priority rule ----------------- */

  if (parsed.measures.length > 0) {
    const distinct = new Set(parsed.measures.map((m) => m.eMeasureUuid.toUpperCase()))
    findings.push({
      severity: 'warn',
      code: 'QUALITY_SUFFICIENCY_UNVERIFIED',
      title: 'Quality reporting sufficiency is unverified',
      detail: `This file contains ${distinct.size} distinct ${distinct.size === 1 ? 'measure' : 'measures'}. Traditional MIPS generally requires six including an outcome, or a high-priority measure when no outcome is applicable, or a complete specialty set. Other submissions and specialty-set eligibility are not established here.`,
      fixHint: 'Review the full submission, applicable outcome measures, and specialty-set requirements.',
    })
    const isMeasureSlotEligible = (measure: ParsedMeasure) =>
      !measure.ambiguous && getRatePercent(measure.populations) !== null
    const eligibleKnownRecords = parsed.measures
      .filter(isMeasureSlotEligible)
      .map((m) => data.measures[m.eMeasureUuid])
      .filter((r): r is MeasureRecord => Boolean(r))
    const outcomeRecord = eligibleKnownRecords.find((r) => isOutcomeMeasureType(r.measureType))
    const hpRecord = eligibleKnownRecords.find((r) => r.isHighPriority)

    if (outcomeRecord) {
      findings.push({
        severity: 'pass',
        code: 'QUALITY_OUTCOME_OR_HP_PRESENT',
        title: 'Required Outcome/High-Priority measure is present',
        detail: `${outcomeRecord.measureId}${outcomeRecord.cmsId ? ` ${outcomeRecord.cmsId}` : ''} (${outcomeRecord.measureType}) satisfies the CMS Outcome/High-Priority requirement.`,
        fixHint: 'No action needed.',
      })
    } else if (hpRecord) {
      findings.push({
        severity: 'pass',
        code: 'QUALITY_OUTCOME_OR_HP_PRESENT',
        title: 'High-Priority measure satisfies the required Quality slot',
        detail: `No Outcome measure was submitted; ${hpRecord.measureId}${hpRecord.cmsId ? ` ${hpRecord.cmsId}` : ''} may satisfy the required slot if no outcome measure is applicable.`,
        fixHint: 'No action needed.',
      })
    } else {
      findings.push({
        severity: 'warn',
        code: 'QUALITY_OUTCOME_OR_HP_PRESENT',
        title: 'Missing Outcome or High-Priority Quality measure',
        detail: 'None of the submitted Quality eCQMs is an Outcome or High-Priority measure. At most 5 measures count and the missing required slot scores 0 against the 60-point denominator.',
        fixHint: 'Add at least one Outcome measure (preferred) or High-Priority measure to fill all 6 Quality slots.',
      })
    }
  }

  /* ---------------------- Promoting Interoperability (PI) ------------------- */

  if (parsed.piSectionPresent) {
    findings.push({
      severity: 'pass',
      code: 'PI_SECTION_PRESENT',
      title: 'Promoting Interoperability (PI) section is present',
      detail: `Found ${parsed.piMeasures.length} PI measure organizer(s) under templateId ${CMS_TEMPLATE_ROOTS.piSection}.`,
      fixHint: 'No action needed.',
    })

    if (!parsed.ehrCertificationId) {
      findings.push({
        severity: 'fail',
        code: 'PI_CEHRT_ID_MISSING',
        title: 'CEHRT ID is required for Promoting Interoperability',
        detail: 'PI section is present, but no CMS EHR Certification ID was found in the document header.',
        fixHint: 'Add your 15-character CMS EHR Certification ID before submitting PI.',
      })
    }

    const piMinDays = options.piIaData?._meta.piReportingPeriodMinDays ?? PI_MIN_REPORTING_DAYS
    const piDays = reportingDaysBetween(parsed.piReportingPeriod)
    if (piDays === null) {
      findings.push({
        severity: 'warn',
        code: 'PI_REPORTING_PERIOD',
        title: 'PI section reporting period is missing',
        detail: `No Reporting Parameters Act (${CMS_TEMPLATE_ROOTS.reportingParametersAct}) with valid low/high dates was found inside the PI section. CMS requires at least ${piMinDays} continuous days.`,
        fixHint: `Add a Reporting Parameters Act covering at least ${piMinDays} continuous days inside the PI section.`,
      })
    } else if (piDays < piMinDays || reportingPeriodInYear(parsed.piReportingPeriod, year) === false) {
      findings.push({
        severity: 'fail',
        code: 'PI_REPORTING_PERIOD',
        title: `PI reporting period must cover ${piMinDays} days within ${year}`,
        detail: `PI reporting period covers ${piDays} continuous days (${parsed.piReportingPeriod?.low}–${parsed.piReportingPeriod?.high}). CMS requires at least ${piMinDays} continuous days within ${year}.`,
        fixHint: `Extend the PI reporting period to at least ${piMinDays} continuous days.`,
      })
    } else {
      findings.push({
        severity: 'pass',
        code: 'PI_REPORTING_PERIOD',
        title: `PI reporting period meets the ${piMinDays}-day minimum`,
        detail: `Covers ${piDays} continuous days (${parsed.piReportingPeriod?.low}–${parsed.piReportingPeriod?.high}).`,
        fixHint: 'No action needed.',
      })
    }

    for (const m of parsed.piMeasures) {
      if (m.kind === 'proportion' && (m.numerator == null || m.denominator == null ||
        getRatePercent({ NUMER: m.numerator, DENOM: m.denominator }) === null)) {
        findings.push({
          severity: 'fail', code: 'PI_COUNTS_INVALID', measureId: m.measureId,
          title: 'PI proportion cannot be calculated',
          detail: `${m.measureId} needs valid whole counts and a positive denominator.`,
          fixHint: 'Review the counts and any applicable exclusion.',
        })
      }
      if (m.kind === 'boolean' && m.rawValue !== undefined && m.rawValue !== 'Y' && m.rawValue !== 'N') {
        findings.push({
          severity: 'warn',
          code: 'PI_NON_CANONICAL_VALUE',
          measureId: m.measureId,
          title: 'PI attestation value is not strictly Y or N',
          detail: `${m.measureId} reported "${m.rawValue}". CMS QRDA-III expects uppercase "Y" or "N" for Measure Performed attestations.`,
          fixHint: 'Export Measure Performed values strictly as uppercase "Y" or "N".',
        })
      }
    }

    if (options.piIaData) {
      const piResult = scorePi(parsed.piMeasures, options.piIaData, {
        sectionPresent: parsed.piSectionPresent,
        reportingPeriod: parsed.piReportingPeriod,
        ehrCertificationId: parsed.ehrCertificationId,
      })

      for (const unknownId of piResult.unknownIds) {
        findings.push({
          severity: 'warn',
          code: 'PI_UNKNOWN_MEASURE',
          measureId: unknownId,
          title: 'Unknown PI measure ID',
          detail: `${unknownId} is not listed in the CMS ${year} PI measure catalog.`,
          fixHint: 'Verify the externalDocument/id/@extension matches a CMS 2026 PI measure ID.',
        })
      }

      for (const base of ['PI_PHCDRR_1', 'PI_PHCDRR_3']) {
        if (piResult.excludedIds.includes(base)) continue
        const levels = parsed.piMeasures.filter(m => m.valueBool && [base + '_PRE', base + '_PROD'].includes(m.measureId))
        if (levels.length > 1 || (levels.length === 0 && parsed.piMeasures.some(m => m.measureId === base && m.valueBool))) {
          findings.push({
            severity: levels.length > 1 ? 'fail' : 'warn',
            code: 'PI_ENGAGEMENT_LEVEL', measureId: base,
            title: 'Check public health engagement level',
            detail: `${base} has ${levels.length} active engagement levels. Verify the applicable level separately from the answer.`,
            fixHint: 'Check pre-production or validated production evidence for this reporting year.',
          })
        }
      }
      if (piResult.hasHieConflict) {
        findings.push({
          severity: 'fail',
          code: 'PI_HIE_CONFLICT',
          title: 'Multiple mutually exclusive HIE pathways reported',
          detail: `More than one HIE option was submitted; only ${piResult.hiePathway} is scored to avoid double-counting.`,
          fixHint: 'Submit only one HIE option (Option A: PI_HIE_1 + PI_HIE_4, Option B: PI_HIE_5, or Option C: PI_HIE_6).',
        })
      }

      if (piResult.failedRequiredIds.length > 0) {
        findings.push({
          severity: 'fail',
          code: 'PI_REQUIRED_MEASURE_FAILED',
          title: 'Required PI measure or attestation not met',
          detail: `These required PI items failed or were answered N: ${piResult.failedRequiredIds.join(', ')}. CMS assigns 0 points to the entire PI category if a required attestation or measure fails.`,
          fixHint: 'Verify each required PI attestation and count before submission.',
        })
      }

      if (piResult.missingRequiredIds.length > 0) {
        findings.push({
          severity: 'warn',
          code: 'PI_REQUIRED_MEASURE_MISSING',
          title: 'Required PI measure(s) or attestation(s) missing',
          detail: `Missing from the PI section: ${piResult.missingRequiredIds.join(', ')}. Earned raw points (${piResult.rawEarnedPoints} + ${piResult.bonusPoints} bonus) would drop to effective score 0 if submitted incomplete.`,
          fixHint: 'Include all required PI measures, mandatory attestations (PI_PPHI_1, PI_PPHI_2, PI_INFBLO_1), or valid exclusions.',
        })
      }
    }
  }

  /* ----------------------- Improvement Activities (IA) ---------------------- */

  if (parsed.iaSectionPresent) {
    findings.push({
      severity: 'pass',
      code: 'IA_SECTION_PRESENT',
      title: 'Improvement Activities (IA) section is present',
      detail: `Found ${parsed.iaMeasures.length} IA organizer(s) under templateId ${CMS_TEMPLATE_ROOTS.iaSection}.`,
      fixHint: 'No action needed.',
    })

    const iaMinDays = iaWindowDays(parsed.iaMeasures, options.piIaData?._meta.iaReportingPeriodMinDays)
    const iaDays = reportingDaysBetween(parsed.iaReportingPeriod)
    if (iaDays === null) {
      findings.push({
        severity: 'warn',
        code: 'IA_REPORTING_PERIOD',
        title: 'IA section reporting period is missing',
        detail: `No Reporting Parameters Act (${CMS_TEMPLATE_ROOTS.reportingParametersAct}) with valid low/high dates was found inside the IA section. CMS requires at least ${iaMinDays} continuous days.`,
        fixHint: `Add a Reporting Parameters Act covering at least ${iaMinDays} continuous days inside the IA section.`,
      })
    } else if (iaDays < iaMinDays || reportingPeriodInYear(parsed.iaReportingPeriod, year) === false) {
      findings.push({
        severity: 'fail',
        code: 'IA_REPORTING_PERIOD',
        title: `IA reporting period must cover ${iaMinDays} days within ${year}`,
        detail: `IA reporting period covers ${iaDays} continuous days (${parsed.iaReportingPeriod?.low}–${parsed.iaReportingPeriod?.high}). CMS generally requires at least ${iaMinDays} continuous days within ${year}; activity-specific rules may differ.`,
        fixHint: `Extend the IA reporting period to at least ${iaMinDays} continuous days.`,
      })
    } else {
      findings.push({
        severity: 'pass',
        code: 'IA_REPORTING_PERIOD',
        title: `IA reporting period meets the ${iaMinDays}-day minimum`,
        detail: `Covers ${iaDays} continuous days (${parsed.iaReportingPeriod?.low}–${parsed.iaReportingPeriod?.high}).`,
        fixHint: 'No action needed.',
      })
    }

    for (const m of parsed.iaMeasures) {
      if (m.rawValue !== undefined && m.rawValue !== 'Y' && m.rawValue !== 'N') {
        findings.push({
          severity: 'warn',
          code: 'IA_NON_CANONICAL_VALUE',
          measureId: m.measureId,
          title: 'IA attestation value is not strictly Y or N',
          detail: `${m.measureId} reported "${m.rawValue}". CMS QRDA-III expects uppercase "Y" or "N" for Measure Performed attestations.`,
          fixHint: 'Export Measure Performed values strictly as uppercase "Y" or "N".',
        })
      }
    }

    const requiredIaCount = options.smallPractice || options.oneActivityStatus ? 1 : 2
    if (options.piIaData) {
      const iaResult = scoreIa(parsed.iaMeasures, options.piIaData, {
        smallPractice: options.smallPractice,
        oneActivityStatus: options.oneActivityStatus,
        sectionPresent: parsed.iaSectionPresent,
        reportingPeriod: parsed.iaReportingPeriod,
      })

      for (const unknownId of iaResult.unknownIds) {
        findings.push({
          severity: 'warn',
          code: 'IA_UNKNOWN_MEASURE',
          measureId: unknownId,
          title: 'Unknown IA activity ID',
          detail: `${unknownId} is not listed in the CMS ${year} IA catalog.`,
          fixHint: 'Verify the externalDocument/id/@extension matches a CMS 2026 Improvement Activity ID.',
        })
      }

      findings.push(
        iaResult.meetsRequirement
          ? {
              severity: 'pass',
              code: 'IA_ACTIVITY_COUNT',
              title: 'IA attested activity count meets requirement',
              detail: `${iaResult.attestedCount} of ${iaResult.requiredCount} required activity(ies) attested Y.`,
              fixHint: 'No action needed.',
            }
          : {
              severity: 'warn',
              code: 'IA_ACTIVITY_COUNT',
              title: 'IA attested activity count is below requirement',
              detail: `${iaResult.attestedCount} of ${iaResult.requiredCount} required activity(ies) attested Y.`,
              fixHint: 'Check the documentation and applicable activity requirement.',
            },
      )
    } else {
      const iaById = new Map(parsed.iaMeasures.map((m) => [m.measureId, m]))
      const attestedIds = new Set(
        [...iaById.values()].filter((m) => m.valueBool === true).map((m) => m.measureId),
      )
      findings.push(
        attestedIds.size >= requiredIaCount
          ? {
              severity: 'pass',
              code: 'IA_ACTIVITY_COUNT',
              title: 'IA attested activity count meets requirement',
              detail: `${attestedIds.size} of ${requiredIaCount} required activity(ies) attested Y.`,
              fixHint: 'No action needed.',
            }
          : {
              severity: 'warn',
              code: 'IA_ACTIVITY_COUNT',
              title: 'IA attested activity count is below requirement',
              detail: `${attestedIds.size} of ${requiredIaCount} required activity(ies) attested Y.`,
              fixHint: 'Check the documentation and applicable activity requirement.',
            },
      )
    }
  }

  return findings
}

const unsupportedInputs = new Set([
  'NPI_INVALID', 'REPORTING_PERIOD_PARTIAL', 'QRDA3_TEMPLATE_LEGACY', 'HL7_NAMESPACE_MISSING',
  'PI_UNKNOWN_MEASURE', 'IA_UNKNOWN_MEASURE', 'MULTI_STRATUM_AMBIGUOUS', 'EHR_CERT_ID_LEGACY_OID',
  'PI_NON_CANONICAL_VALUE', 'IA_NON_CANONICAL_VALUE',
])

export function blocksModel(finding: ValidationFinding): boolean {
  return finding.severity === 'fail' || unsupportedInputs.has(finding.code)
}

export function summarizeFindings(findings: ValidationFinding[]): {
  pass: number
  warn: number
  fail: number
  blockers: ValidationFinding[]
} {
  let pass = 0
  let warn = 0
  let fail = 0
  const blockers: ValidationFinding[] = []
  for (const f of findings) {
    if (f.severity === 'pass') pass += 1
    else if (f.severity === 'warn') warn += 1
    else {
      fail += 1
      blockers.push(f)
    }
  }
  return { pass, warn, fail, blockers }
}
