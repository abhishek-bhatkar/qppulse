import type {
  PiActiveEngagementLevel,
  ReadinessFlag,
  ReadinessReport,
  ValidationFinding,
} from '../core/types'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const POP_LABELS: Record<string, string> = {
  IPOP: 'eligible population',
  IPP: 'eligible population',
  DENOM: 'eligible patients',
  NUMER: 'cases meeting the numerator definition',
  DENEX: 'exclusions',
  DENEXCEP: 'exceptions',
}

const MEASURE_TYPE_LABELS: Record<string, string> = {
  process: 'Process',
  outcome: 'Outcome',
  intermediateOutcome: 'Outcome',
  patientReportedOutcome: 'Patient-reported outcome',
  efficiency: 'Efficiency',
  structure: 'Structure',
  patientSafety: 'Patient safety',
}

const STATUS_LABELS: Record<string, string> = {
  'no-benchmark': 'No benchmark',
  'below-case-minimum': 'Under 20 patients',
  'incomplete-data': 'Completeness low',
  'ambiguous-multi-strata': 'Multiple entries',
  'unknown-measure': 'Unrecognized measure',
  'zero-denominator': 'No eligible patients',
  'invalid-counts': 'Check counts',
}

export function measureTypeLabel(type: string | null): string | null {
  if (!type) return null
  if (MEASURE_TYPE_LABELS[type]) return MEASURE_TYPE_LABELS[type]
  const lower = type.charAt(0).toLowerCase() + type.slice(1)
  if (MEASURE_TYPE_LABELS[lower]) return MEASURE_TYPE_LABELS[lower]
  const spaced = type.replace(/([a-z])([A-Z])/g, '$1 $2')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase()
}

export function measureStatusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status.replaceAll('-', ' ')
}

function formatDateToken(token: string): string | null {
  const match = /^(\d{4})(\d{2})(\d{2})/.exec(token.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const ms = Date.UTC(year, month - 1, day)
  if (!Number.isFinite(ms)) return null
  const check = new Date(ms)
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null
  }
  return `${MONTHS[month - 1]} ${day}, ${year}`
}

/** Format YYYYMMDD (or YYYYMMDDHHMMSS) dates as "Jan 1 – Dec 31, 2026". */
export function formatReportingPeriod(low: string | undefined, high: string | undefined): string {
  if (!low || !high) return 'Not reported'
  const start = formatDateToken(low)
  const end = formatDateToken(high)
  if (!start || !end) return `${low} – ${high}`
  const startYear = low.trim().slice(0, 4)
  const endYear = high.trim().slice(0, 4)
  if (startYear === endYear) {
    return `${start.replace(`, ${startYear}`, '')} – ${end}`
  }
  return `${start} – ${end}`
}

/** Replace data-file field names with reader-friendly words for UI and exports. */
export function humanizeDataNote(note: string): string {
  return note
    .replace(/eMeasureUuids?/g, (match) => (match.endsWith('s') ? 'measure UUIDs' : 'measure UUID'))
    .replace(/isCoreMeasure(?:=true)?/g, 'core measure')
}

/** Make technical parser or validator detail readable while keeping its meaning. */
export function humanizeTechnicalDetail(detail: string): string {
  return humanizeDataNote(humanizeCodeText(detail))
}

function humanizeCodeText(text: string): string {
  return text.replace(
    /\b(IPOP|IPP|DENEXCEP|DENEX|DENOM|NUMER)\b/g,
    (match) => POP_LABELS[match] ?? match,
  )
}

export function humanizeParserWarning(warning: string): string {
  const duplicate = warning.match(
    /^Duplicate (\w+) observation in one measure organizer; the last value is used\./,
  )
  if (duplicate) {
    const label = POP_LABELS[duplicate[1]] ?? duplicate[1]
    return `This measure reports ${label} more than once. The last value is used.`
  }
  if (warning.startsWith('Measure organizer found without externalDocument')) {
    return 'One measure entry was skipped because it has no measure ID.'
  }
  if (warning.startsWith('No QRDA-III measure organizers')) {
    return 'No measure results were found in this file.'
  }
  if (warning.startsWith('Reporting period came from')) {
    return 'The reporting period was read from the Reporting Parameters section.'
  }
  const noInteger = warning.match(/^(\w+) observation has no readable integer value\.$/)
  if (noInteger) {
    const label = POP_LABELS[noInteger[1]] ?? noInteger[1]
    return `${label.charAt(0).toUpperCase() + label.slice(1)} has no readable whole number.`
  }
  const notInteger = warning.match(/^(\w+) value "(.+)" is not an integer\.$/)
  if (notInteger) {
    const label = POP_LABELS[notInteger[1]] ?? notInteger[1]
    return `${label.charAt(0).toUpperCase() + label.slice(1)} value "${notInteger[2]}" is not a whole number.`
  }
  if (warning.startsWith('No population observations')) {
    return 'No patient counts were found in this measure entry.'
  }
  if (warning.startsWith('Multiple measure organizers')) {
    return 'This measure appears more than once with multiple patient groups. Counts are kept separate and not added together.'
  }
  return humanizeCodeText(warning)
}

export interface DisplayFinding extends ValidationFinding {
  /** Original technical detail, kept for tooltips and vendor notes. */
  rawDetail: string
}

function numberMatch(pattern: RegExp, text: string): string | null {
  const match = text.match(pattern)
  return match ? match[1] : null
}

const PROGRAM_LABELS: Record<string, string> = {
  MIPS: 'MIPS',
  MIPS_INDIV: 'MIPS Individual',
  MIPS_GROUP: 'MIPS Group',
  MIPS_VIRTUALGROUP: 'MIPS Virtual Group',
  MIPS_APMENTITY: 'MIPS APM Entity',
  MIPS_SUBGROUP: 'MIPS Subgroup',
  MIPS_APP1_INDIV: 'APP Individual',
  MIPS_APP1_GROUP: 'APP Group',
  MIPS_APP1_APMENTITY: 'APP APM Entity',
  APP_PLUS_INDIV: 'APP Plus Individual',
  APP_PLUS_GROUP: 'APP Plus Group',
  APP_PLUS_APMENTITY: 'APP Plus APM Entity',
}

export function programNameLabel(raw: string): string {
  return PROGRAM_LABELS[raw.toUpperCase()] ?? raw
}

export function activeEngagementLabel(
  level: PiActiveEngagementLevel,
): { label: string; title: string } | null {
  if (level === 'level-1') {
    return {
      label: 'Level 1',
      title: 'Level 1: Pre-production and Validation (CMS 1-year limit)',
    }
  }
  if (level === 'level-2') {
    return {
      label: 'Level 2',
      title: 'Level 2: Validated Data Production',
    }
  }
  return null
}

export function hiePathwayLabel(pathway: string): string | null {
  switch (pathway) {
    case 'option-a':
      return 'Option A · Referral loops'
    case 'option-b':
      return 'Option B · Bi-directional HIE'
    case 'option-c':
      return 'Option C · TEFCA exchange'
    default:
      return null
  }
}

export function piMeasureStatusLabel(status: string): string {
  switch (status) {
    case 'scored':
      return 'Scored'
    case 'reported-no':
      return 'Reported No (accepted)'
    case 'attested-yes':
      return 'Met'
    case 'attested-no':
      return 'Not met'
    case 'excluded':
      return 'Excluded'
    case 'bonus-earned':
      return 'Bonus earned'
    case 'bonus-capped':
      return 'Bonus capped'
    case 'bonus-not-earned':
      return 'Not claimed'
    case 'zero-denominator':
      return 'No patients'
    case 'missing-value':
      return 'Missing value'
    case 'unknown-measure':
      return 'Unrecognized'
    case 'not-selected-pathway':
      return 'Other option'
    default:
      return status.replaceAll('-', ' ')
  }
}

export function iaMeasureStatusLabel(status: string): string {
  switch (status) {
    case 'attested-yes':
      return 'Attested'
    case 'attested-no':
      return 'Not attested'
    case 'missing-value':
      return 'Missing value'
    case 'unknown-measure':
      return 'Unrecognized'
    default:
      return status.replaceAll('-', ' ')
  }
}

export function humanizeFinding(finding: ValidationFinding): DisplayFinding {
  const rawDetail = finding.detail
  const base = { ...finding, rawDetail }
  const clear = (title: string, detail: string, fixHint: string): DisplayFinding => ({
    ...base,
    title,
    detail,
    fixHint,
  })

  switch (finding.code) {
    case 'XML_MALFORMED':
    case 'XML_EMPTY':
    case 'XML_NO_ROOT':
    case 'PARSER_UNAVAILABLE':
      return clear(
        'File could not be read as XML',
        'The file is damaged or is not a valid XML export from your EHR. Re-export it and try again.',
        'Re-export the QRDA-III file from your EHR, then upload it again.',
      )
    case 'XML_WELL_FORMED':
      return clear(
        'File opens as valid XML',
        humanizeCodeText(rawDetail.replace('measure organizer group(s)', 'measure entries')),
        'No action needed.',
      )
    case 'ROOT_CLINICAL_DOCUMENT':
      return clear(
        'File is a standard QRDA-III report',
        'Uses the CMS QRDA-III document format.',
        'No action needed.',
      )
    case 'ROOT_NOT_CLINICAL_DOCUMENT':
      return clear(
        'File is not a QRDA-III report',
        'This file is not an EHR quality report in QRDA-III format.',
        'Re-export the report as QRDA Category III from your EHR.',
      )
    case 'HL7_NAMESPACE':
      return clear(
        'Document format version is valid',
        'Uses the standard HL7 QRDA-III format.',
        'No action needed.',
      )
    case 'HL7_NAMESPACE_MISSING':
      return clear(
        'Document format tag is missing',
        'The file does not declare the standard HL7 QRDA-III format.',
        'Ask your EHR vendor to re-export the file in standard QRDA-III format.',
      )
    case 'QRDA3_TEMPLATE':
      return clear(
        'QRDA-III document template found',
        'The file identifies itself as a CMS QRDA-III report.',
        'No action needed.',
      )
    case 'QRDA3_TEMPLATE_LEGACY':
      return clear(
        'File uses an older QRDA-III format',
        'This file uses an earlier CMS QRDA-III report version instead of the 2026 version.',
        'Ask your EHR vendor to export the report using the 2026 CMS QRDA-III format.',
      )
    case 'QRDA3_TEMPLATE_MISSING':
      return clear(
        'QRDA-III document template is missing',
        'The file does not declare the standard CMS QRDA-III template.',
        'Re-export the report from your EHR using the QRDA-III option.',
      )
    case 'MEASURE_SECTION_PRESENT':
      return clear(
        'Measure results section found',
        'The file includes the measure results section.',
        'No action needed.',
      )
    case 'MEASURE_SECTION_MISSING':
      return clear(
        'Measure results section is missing',
        'The file does not include a measure results section.',
        'Re-export the full QRDA-III report with measure results included.',
      )
    case 'REPORTING_PARAMETERS_PRESENT':
      return clear(
        'Reporting period section found',
        'The file includes a reporting period section.',
        'No action needed.',
      )
    case 'REPORTING_PARAMETERS_MISSING':
      return clear(
        'Reporting period section is missing',
        'CMS needs this section to read your reporting period.',
        'Ask your EHR vendor to include the reporting period section.',
      )
    case 'EHR_CERT_ID_MISSING':
      return clear(
        'Missing EHR Certification ID',
        'CMS rejects QRDA-III files without the 15-character EHR Certification ID.',
        'Add the 15-character CMS EHR Certification ID issued to your certified EHR product.',
      )
    case 'EHR_CERT_ID_FORMAT': {
      const cert = finding.detail.match(/Found "([^"]*)"/)?.[1] ?? ''
      const length = numberMatch(/\((\d+) characters\)/, finding.detail) ?? String(cert.length)
      return clear(
        'EHR Certification ID format is wrong',
        `Found "${cert}" (${length} characters). It must be 15 letters or numbers.`,
        'Copy the 15-character CMS EHR Certification ID exactly as issued.',
      )
    }
    case 'PROGRAM_NAME_PRESENT': {
      const raw = finding.detail.match(/programName=(.+?)\.?$/)?.[1] ?? ''
      return clear(
        'Reporting program is listed',
        raw ? `Listed as ${programNameLabel(raw)}.` : 'The file lists a valid CMS 2026 reporting program.',
        'No action needed.',
      )
    }
    case 'PROGRAM_NAME_MISSING':
      return clear(
        'Reporting program is missing',
        'CMS requires your reporting program (such as MIPS Individual or Group) in the file header.',
        'Ask your EHR vendor to include the reporting program in the QRDA-III export.',
      )
    case 'PROGRAM_NAME_INVALID': {
      const raw = finding.detail.match(/Found "([^"]*)"/)?.[1] ?? ''
      return clear(
        'Reporting program is not recognized',
        raw
          ? `"${raw}" is not a recognized CMS 2026 reporting program.`
          : 'The listed reporting program is not recognized for CMS 2026.',
        'Ask your EHR vendor to set a valid CMS 2026 reporting program.',
      )
    }
    case 'EHR_CERT_ID_LEGACY_OID':
      return clear(
        'EHR Certification ID uses an older tag',
        'The certification ID was found, but it is stored under an older EHR tag instead of the 2026 CMS format.',
        'Ask your EHR vendor to update the certification ID tag to the 2026 CMS QRDA-III format.',
      )
    case 'EHR_CERT_ID_PRESENT': {
      const cert = finding.detail.match(/Certification ID (\S+)/)?.[1] ?? ''
      return clear(
        'EHR Certification ID is present',
        cert ? `Certification ID ${cert} (15 characters).` : 'Valid 15-character Certification ID found.',
        'No action needed.',
      )
    }
    case 'REPORTING_PERIOD_MISSING':
      return clear(
        'Reporting period is missing',
        'The file does not state the dates covered by this report.',
        'Have your EHR vendor include the full-year reporting period.',
      )
    case 'REPORTING_PERIOD_FORMAT':
      return clear(
        'Reporting period dates are not valid',
        'Dates must be 8 digits in YYYYMMDD format (for example 20260101).',
        'Ask your EHR vendor to correct the reporting period dates.',
      )
    case 'REPORTING_PERIOD_FULL_YEAR': {
      const year = numberMatch(/(\d{4})/, finding.title) ?? ''
      const low = numberMatch(/low=(\d{8})/, finding.detail)
      const high = numberMatch(/high=(\d{8})/, finding.detail)
      return clear(
        `Reporting period covers the full year ${year}`.trim(),
        `Covers ${formatReportingPeriod(low ?? undefined, high ?? undefined)}.`,
        'No action needed.',
      )
    }
    case 'REPORTING_PERIOD_PARTIAL': {
      const year = numberMatch(/(\d{4})/, finding.title) ?? ''
      const low = numberMatch(/low=(\d{8})/, finding.detail)
      const high = numberMatch(/high=(\d{8})/, finding.detail)
      return clear(
        `Reporting period is not the full year ${year}`.trim(),
        `The file reports ${formatReportingPeriod(low ?? undefined, high ?? undefined)} instead of Jan 1 – Dec 31, ${year}.`,
        'Confirm the reporting period covers the full calendar year, or attach the required partial-period justification.',
      )
    }
    case 'DATA_COMPLETENESS_LOW':
      return clear(
        'Data completeness is below the CMS minimum',
        humanizeCodeText(rawDetail),
        finding.fixHint,
      )
    case 'DATA_COMPLETENESS_OK':
      return clear(
        'Assumed data completeness meets the CMS minimum',
        humanizeCodeText(rawDetail),
        'No action needed.',
      )
    case 'COMPLETENESS_UNVERIFIED': {
      const threshold = numberMatch(/(\d+)%/, finding.detail) ?? '75'
      return clear(
        'Confirm data completeness in your EHR',
        `QRDA-III files show the measure denominator, not your full eligible patient population. CMS requires at least ${threshold}% data completeness.`,
        'Compare the reported denominator with the all-payer eligible population before submission.',
      )
    }
    case 'PARSER_NOTE':
      return clear('File layout note', humanizeParserWarning(rawDetail), 'Review the measure entries in this file.')
    case 'NO_MEASURES':
      return clear(
        'No quality measures found in this file',
        'This file has no measure results that CMS can score.',
        'Export the complete QRDA-III report from your EHR and include at least one measure.',
      )
    case 'UNKNOWN_ECQM': {
      const year = numberMatch(/CMS (\d{4})/, finding.detail) ?? '2026'
      return clear(
        'Unrecognized measure',
        `This measure is not in the CMS ${year} quality measure list. It may be from a different year.`,
        `Ask your EHR vendor to confirm the measure is in the CMS ${year} eCQM list, then re-export.`,
      )
    }
    case 'MULTI_STRATUM_AMBIGUOUS':
      return clear(
        'Measure appears more than once',
        'This measure has multiple entries in the file. Counts are kept separate and not scored.',
        'Report each measure once, or ask your EHR vendor to confirm the correct patient group.',
      )
    case 'MEASURE_NOTE':
      return clear(
        'Check the patient counts for this measure',
        humanizeParserWarning(rawDetail),
        'Review the patient counts in your EHR.',
      )
    case 'NON_INTEGER_COUNT': {
      const code = numberMatch(/^(\w+) value/, finding.detail)
      const label = code ? (POP_LABELS[code] ?? code) : 'patient count'
      const raw = finding.detail.match(/value "([^"]*)"/)?.[1] ?? ''
      return clear(
        'Patient count is not a whole number',
        `The ${label} value "${raw}" is not a whole number.`,
        'Report patient counts as whole numbers from your EHR.',
      )
    }
    case 'NEGATIVE_COUNT': {
      const code = numberMatch(/^(\w+) is/, finding.detail)
      const label = code ? (POP_LABELS[code] ?? code) : 'patient count'
      const value = numberMatch(/is (-?\d+)/, finding.detail) ?? ''
      return clear(
        'Patient count cannot be negative',
        `The ${label} count is ${value}. Patient counts cannot be negative.`,
        'Correct the patient count in your EHR export.',
      )
    }
    case 'MISSING_DENOM':
      return clear(
        'Eligible patient count is missing',
        'This measure has no eligible patient count.',
        'Have your EHR include the eligible patient count for this measure.',
      )
    case 'MISSING_NUMER':
      return clear(
        'Numerator count is missing',
        'This measure has no count of patients who met the measure.',
        'Have your EHR include the numerator count for this measure.',
      )
    case 'INVALID_DENOMINATOR':
      return clear(
        'Exclusions are larger than eligible patients',
        'After exclusions and exceptions, the eligible patient count cannot be negative.',
        'Check that exclusions and exceptions are part of the eligible patient count.',
      )
    case 'NUMER_EXCEEDS_ELIGIBLE': {
      const numer = numberMatch(/NUMER (\d+)/, finding.detail)
      const eligible = numberMatch(/=\s*(-?\d+)/, finding.detail)
      const detail =
        numer !== null && eligible !== null
          ? `${numer} reported exceeds ${eligible} eligible patients.`
          : 'The number of numerator cases is higher than the number of eligible patients.'
      return clear(
        'Numerator cases exceed eligible patients',
        detail,
        'Check the patient counts in your EHR export. Numerator cases cannot exceed eligible patients.',
      )
    }
    case 'CASE_MINIMUM': {
      const min = numberMatch(/the (\d+)-patient/, finding.title) ?? '20'
      const eligible = numberMatch(/Eligible = (\d+)/, finding.detail) ?? ''
      return clear(
        `Only ${eligible || 'too few'} eligible patients (minimum is ${min})`,
        `A measure needs at least ${min} eligible patients to earn benchmark points.`,
        'Verify the eligible population against the specification and check small-practice status.',
      )
    }
    case 'CASE_MINIMUM_OK': {
      const min = numberMatch(/the (\d+)-patient/, finding.title) ?? '20'
      const eligible = numberMatch(/Eligible = (\d+)/, finding.detail) ?? ''
      return clear(
        `Eligible patients meet the ${min}-patient minimum`,
        `Eligible patients: ${eligible || 'meets the minimum'}.`,
        'No action needed.',
      )
    }
    case 'NO_BENCHMARK': {
      const year = numberMatch(/(\d{4})/, finding.title) ?? '2026'
      return clear(
        `No ${year} EHR benchmark for this measure`,
        'The snapshot has no historical EHR benchmark. CMS may establish a performance-period benchmark.',
        'Check the applicable performance-period benchmark and any small-practice scoring rules.',
      )
    }
    case 'TOPPED_OUT_CAPPED':
      return clear(
        'Score is capped at 7.0 points',
        'CMS caps this measure at 7.0 points this year.',
        'Plan for a 7.0-point maximum from this measure.',
      )
    case 'INVERSE_MEASURE':
      return clear(
        'Lower rate earns a higher score',
        'This is a lower-is-better measure: a lower patient rate earns a higher score.',
        'For this inverse measure a lower numerator improves the modeled rate. Verify the measure definition.',
      )
    case 'DUPLICATE_MEASURE': {
      const count = numberMatch(/appears in (\d+) organizer groups/, finding.detail) ?? 'more than once'
      return clear(
        'Measure appears more than once',
        count === 'more than once'
          ? 'This measure appears more than once in the file.'
          : `This measure appears ${count} times in the file.`,
        'Include each measure once per submission.',
      )
    }
    case 'QUALITY_OUTCOME_OR_HP_PRESENT': {
      if (finding.severity === 'warn') {
        return clear(
          'Missing outcome or high-priority measure',
          'None of the quality measures in this file is an outcome or high-priority measure. At most 5 measures count, and the 6th slot scores 0.',
          'Add at least one outcome measure (preferred) or high-priority measure to unlock all 6 quality slots.',
        )
      }
      if (finding.title.includes('High-Priority')) {
        const match = finding.detail.match(/; (.+?) satisfies the required slot/)
        const who = match ? `Measure ${match[1]}` : 'A high-priority measure'
        return clear(
          'High-priority measure fills the required slot',
          `No outcome measure is in this file, so ${who} fills the required outcome / high-priority slot.`,
          'No action needed.',
        )
      }
      const match = finding.detail.match(/^(.+?) \(([^)]+)\) satisfies/)
      const who = match ? `Measure ${match[1]}` : 'An outcome measure'
      const kind = match ? (measureTypeLabel(match[2])?.toLowerCase() ?? 'outcome') : 'outcome'
      return clear(
        'Outcome measure fills the required slot',
        `${who} (${kind}) satisfies the required outcome / high-priority quality slot.`,
        'No action needed.',
      )
    }
    case 'PI_SECTION_PRESENT': {
      const count = numberMatch(/Found (\d+) PI measure/, finding.detail)
      return clear(
        'EHR Use (PI) section found',
        count
          ? `Found ${count} Promoting Interoperability ${count === '1' ? 'measure' : 'measures'} in this file.`
          : 'This file includes a Promoting Interoperability section.',
        'No action needed.',
      )
    }
    case 'PI_CEHRT_ID_MISSING':
      return clear(
        'EHR Certification ID required for PI',
        'This file includes an EHR Use (PI) section, but no 15-character EHR Certification ID was found.',
        'Add your 15-character CMS EHR Certification ID before submitting Promoting Interoperability.',
      )
    case 'PI_REPORTING_PERIOD': {
      const dates = finding.detail.match(/\((\d{8})–(\d{8})\)/)
      const days = numberMatch(/(\d+) continuous days/, finding.detail)
      const minDays = numberMatch(/at least (\d+) continuous days/, finding.detail) ?? '180'
      const formattedRange = dates ? formatReportingPeriod(dates[1], dates[2]) : null
      if (finding.severity === 'pass') {
        return clear(
          `PI reporting period meets ${minDays}-day minimum`,
          formattedRange
            ? `${formattedRange}${days ? ` (${days} continuous days)` : ''}.`
            : `Covers at least ${minDays} continuous days.`,
          'No action needed.',
        )
      }
      if (!dates) {
        return clear(
          'PI reporting period is missing',
          `No valid date range was found inside the PI section. CMS requires at least ${minDays} continuous days.`,
          `Ask your EHR vendor to add a PI reporting period covering at least ${minDays} continuous days.`,
        )
      }
      return clear(
        `Review the PI reporting period`,
        `${formattedRange} is ${days ?? 'fewer'} continuous days. CMS requires at least ${minDays} continuous days.`,
        `Extend the PI reporting period to at least ${minDays} continuous days.`,
      )
    }
    case 'PI_UNKNOWN_MEASURE':
      return clear(
        'Unrecognized PI measure',
        finding.measureId
          ? `${finding.measureId} is not in the CMS 2026 Promoting Interoperability measure list.`
          : 'A PI measure ID in this file is not in the CMS 2026 list.',
        'Ask your EHR vendor to confirm the PI measure ID matches the CMS 2026 specification.',
      )
    case 'PI_HIE_CONFLICT': {
      const chosen = finding.detail.match(/only (option-[abc]) is scored/)?.[1]
      const chosenLabel = chosen ? hiePathwayLabel(chosen) : 'one option'
      return clear(
        'More than one HIE option reported',
        `Multiple mutually exclusive health information exchange options are in this file: Referral Loops HIE, Bi-Directional HIE, and TEFCA. Only ${chosenLabel} is scored to avoid double-counting.`,
        'Submit only one HIE option: Referral Loops HIE (PI_HIE_1 + PI_HIE_4), Bi-Directional HIE (PI_HIE_5), or TEFCA (PI_HIE_6).',
      )
    }
    case 'PI_REQUIRED_MEASURE_FAILED': {
      const list = finding.detail.match(/answered N: ([^.]+)\./)?.[1] ?? ''
      return clear(
        'Required PI check not met',
        `CMS assigns 0 points to the entire EHR Use (PI) category when a required item fails${list ? `: ${list}.` : '.'}`,
        'Verify each required PI attestation and count in your EHR before submission.',
      )
    }
    case 'PI_REQUIRED_MEASURE_MISSING': {
      const list = finding.detail.match(/PI section: ([^.]+)\./)?.[1] ?? ''
      const rawEarned = finding.detail.match(/raw points \(([^)]+)\)/)?.[1] ?? ''
      const earned = rawEarned.replace(/\bbonus$/, 'pts bonus')
      return clear(
        'Required PI item missing',
        `Missing from the PI section: ${list || 'one or more required items'}.${earned ? ` ${earned} earned before this check would score 0 if submitted incomplete.` : ''}`,
        'Include every required PI measure, mandatory attestation (Security Risk Analysis, SAFER Guide, Information Blocking), or a valid exclusion.',
      )
    }
    case 'IA_SECTION_PRESENT': {
      const count = numberMatch(/Found (\d+) IA organizer/, finding.detail)
      return clear(
        'Improvement Activities (IA) section found',
        count
          ? `Found ${count} Improvement ${count === '1' ? 'Activity' : 'Activities'} in this file.`
          : 'This file includes an Improvement Activities section.',
        'No action needed.',
      )
    }
    case 'IA_REPORTING_PERIOD': {
      const dates = finding.detail.match(/\((\d{8})–(\d{8})\)/)
      const days = numberMatch(/(\d+) continuous days/, finding.detail)
      const minDays = numberMatch(/(\d+)-day/, finding.title) ?? numberMatch(/at least (\d+) continuous days/, finding.detail) ?? '90'
      const formattedRange = dates ? formatReportingPeriod(dates[1], dates[2]) : null
      if (finding.severity === 'pass') {
        return clear(
          `IA reporting period meets ${minDays}-day minimum`,
          formattedRange
            ? `${formattedRange}${days ? ` (${days} continuous days)` : ''}.`
            : `Covers at least ${minDays} continuous days.`,
          'No action needed.',
        )
      }
      if (!dates) {
        return clear(
          'IA reporting period is missing',
          `No valid date range was found inside the IA section. CMS requires at least ${minDays} continuous days.`,
          `Ask your EHR vendor to add an IA reporting period covering at least ${minDays} continuous days.`,
        )
      }
      return clear(
        `Review the IA reporting period`,
        `${formattedRange} is ${days ?? 'fewer'} continuous days. CMS requires at least ${minDays} continuous days.`,
        `Extend the IA reporting period to at least ${minDays} continuous days.`,
      )
    }
    case 'IA_UNKNOWN_MEASURE':
      return clear(
        'Unrecognized IA activity',
        finding.measureId
          ? `${finding.measureId} is not in the CMS 2026 Improvement Activities list.`
          : 'An IA activity ID in this file is not in the CMS 2026 list.',
        'Ask your EHR vendor to confirm the activity ID matches the CMS 2026 list.',
      )
    case 'IA_ACTIVITY_COUNT': {
      const counts = finding.detail.match(/^(\d+) of (\d+) required/)
      const attested = counts ? counts[1] : null
      const required = counts ? counts[2] : '2'
      if (finding.severity === 'pass') {
        return clear(
          'Improvement Activities count met',
          attested
            ? `${attested} of ${required} required ${required === '1' ? 'activity' : 'activities'} attested Yes.`
            : 'Required number of Improvement Activities attested Yes.',
          'No action needed.',
        )
      }
      return clear(
        'More Improvement Activities needed',
        attested
          ? `Only ${attested} of ${required} required ${required === '1' ? 'activity is' : 'activities are'} attested Yes.`
          : 'Fewer than the required number of Improvement Activities are attested Yes.',
        `Verify the performance dates and evidence for each reported activity.`,
      )
    }
    default:
      return clear(humanizeCodeText(finding.title), humanizeCodeText(finding.detail), finding.fixHint)
  }
}

function stripPolicyCaveats(text: string): string {
  return text
    .replace(/\s*This is a general reminder, not derived from the fetched data file\.\s*/gi, ' ')
    .replace(/\s*Verify against (?:the )?current CMS[^.]*\.\s*/gi, ' ')
    .trim()
}

export interface DisplayFlag {
  severity: ReadinessFlag['severity']
  title: string
  detail: string
  code: string
}

export function humanizeReadinessFlag(
  flag: ReadinessFlag,
  report?: Pick<ReadinessReport, 'measureYear' | 'nextYear' | 'counts' | 'coreMeasuresInSample'>,
): DisplayFlag {
  const raw = flag.detail
  const yearMatch = flag.title.match(/(\d{4})/)
  const nextYear = report?.nextYear ?? (yearMatch ? Number(yearMatch[1]) : 2027)
  const measureYear = report?.measureYear ?? nextYear - 1
  const base = { severity: flag.severity, code: flag.code }

  if (flag.code === 'NEXT_YEAR_MEASURES_FETCHED') {
    return {
      ...base,
      title: `${nextYear} CMS measure list loaded`,
      detail: raw.replace(/^The fetched file lists /, 'The published list has '),
    }
  }
  if (flag.code === 'NEXT_YEAR_MEASURES_UNAVAILABLE') {
    return {
      ...base,
      title: `${nextYear} CMS measure list is not available`,
      detail: `Check back after CMS publishes the ${nextYear} measure list.`,
    }
  }
  if (flag.code === 'NEXT_YEAR_ECQM_UUIDS_NOT_PUBLISHED') {
    return {
      ...base,
      title: `${nextYear} list does not include measure UUIDs`,
      detail: `The ${nextYear} snapshot lacks UUIDs, so QPPulse matches measures by CMS measure ID.`,
    }
  }
  if (flag.code === 'NEXT_YEAR_BENCHMARKS_AVAILABLE') {
    return {
      ...base,
      title: `${nextYear} CMS benchmarks are available`,
      detail: `The ${nextYear} benchmark file is included in the CMS data.`,
    }
  }
  if (flag.code === 'NEXT_YEAR_BENCHMARKS_UNAVAILABLE') {
    return {
      ...base,
      title: `${nextYear} benchmarks are absent from this snapshot`,
      detail: `This snapshot cannot estimate ${nextYear} scoring thresholds.`,
    }
  }
  if (flag.code === 'CORE_MEASURE_FLAGS_PUBLISHED') {
    const count = report?.counts.coreMeasures2027 ?? numberMatch(/^(\d+)/, flag.title) ?? ''
    return {
      ...base,
      title: `${count} quality measures are marked core for ${nextYear}`,
      detail: `The ${nextYear} CMS list marks ${count} quality measures as core measures.`,
    }
  }
  if (flag.code.startsWith('REMOVED_IN_')) {
    return {
      ...base,
      title: flag.title.replace(/is not in the fetched \d{4} measures file/, `is not in the ${nextYear} CMS measure list`),
      detail: `This measure is listed for ${measureYear} but not in the ${nextYear} CMS measure list. This is a file comparison, not an official CMS removal notice.`,
    }
  }
  if (flag.code.startsWith('CMS_ID_UPDATED_')) {
    return {
      ...base,
      title: flag.title,
      detail: raw,
    }
  }
  if (flag.code === 'SAMPLE_CORE_MEASURES') {
    const count = report?.coreMeasuresInSample.length ?? Number(numberMatch(/^(\d+)/, flag.title) ?? 0)
    const list = raw
      .split(', ')
      .filter(Boolean)
      .map((part) => {
        const [id, cms] = part.split(' ')
        return `Measure ${id}${cms ? ` (${cms})` : ''}`
      })
      .join(', ')
    return {
      ...base,
      title: `${count} measure${count === 1 ? '' : 's'} in this file ${count === 1 ? 'is a' : 'are'} ${nextYear} core measure${count === 1 ? '' : 's'}`,
      detail: list || raw,
    }
  }
  if (flag.code === 'SAMPLE_MEASURES_PRESENT_IN_NEXT') {
    const count = numberMatch(/^(\d+)/, raw) ?? ''
    return {
      ...base,
      title: `All measures in this file are in the ${nextYear} CMS list`,
      detail: `${count} measure${count === '1' ? '' : 's'} matched to the ${nextYear} list by CMS measure ID.`,
    }
  }

  const policyDetails: Record<string, { title: string; detail: string }> = {
    POLICY_CORE_MEASURE_REQUIREMENT: {
      title: 'MIPS Core Measure requirement',
      detail:
        'CMS has described replacing the outcome / high-priority measure requirement with a MIPS Core Measure requirement for most MIPS participants beginning in performance year 2027.',
    },
    POLICY_SMALL_PRACTICE_EXEMPTION: {
      title: 'Small-practice exemption',
      detail:
        'Small practices (15 or fewer clinicians) are described as exempt from the 2027 core measure requirement.',
    },
    POLICY_TOPPED_OUT_CORE_CAP: {
      title: 'Topped-out core measure cap protection',
      detail:
        'CMS has described exempting topped-out MIPS core measures (topped out for 2 or more consecutive performance periods) from the 7-point cap so they can earn up to 10 points.',
    },
  }
  if (policyDetails[flag.code]) {
    return { ...base, ...policyDetails[flag.code] }
  }

  if (flag.source === 'policy-reminder') {
    return {
      ...base,
      title: flag.title.replace(/^General CMS \d{4} reminder:\s*/i, ''),
      detail: stripPolicyCaveats(humanizeCodeText(raw)),
    }
  }

  return {
    ...base,
    title: humanizeCodeText(flag.title)
      .replace(/eMeasureUuid/g, 'measure UUID')
      .replace(/measureId/g, 'measure ID')
      .replace(/isCoreMeasure(?:=true)?/g, 'core measure'),
    detail: humanizeCodeText(raw)
      .replace(/measures\/\d{4}\/measures-data\.json/g, 'the CMS measure list')
      .replace(/benchmarks\/\d{4}\.json/g, 'the CMS benchmark file')
      .replace(/CMSgov\/qpp-measures-data/g, 'CMS measure data')
      .replace(/eMeasureUuid/g, 'measure UUID')
      .replace(/measureId/g, 'measure ID')
      .replace(/isCoreMeasure(?:=true)?/g, 'core measure'),
  }
}

export function friendlyReadinessSummary(report: ReadinessReport): string {
  if (!report.hasNextYearData) return 'The next-year measure list is unavailable in this snapshot.'
  const { nextYear, counts, sampleImpact, removedInSample, coreMeasuresInSample, hasNextYearBenchmarks } =
    report
  const present = sampleImpact.filter((s) => s.status === 'present-in-next').length
  const removed = removedInSample.length
  const parts: string[] = [
    `The ${nextYear} CMS list has ${counts.quality2027} quality measures (${counts.coreMeasures2027} marked core).`,
  ]
  if (sampleImpact.length > 0) {
    const removedClause =
      removed > 0 ? ` and ${removed} ${removed === 1 ? 'is' : 'are'} not` : ''
    parts.push(
      `In this file, ${present} of ${sampleImpact.length} measure${sampleImpact.length === 1 ? '' : 's'} ${present === 1 ? 'is' : 'are'} in the ${nextYear} list${removedClause}.`,
    )
    if (coreMeasuresInSample.length > 0) {
      parts.push(
        `${coreMeasuresInSample.length} ${coreMeasuresInSample.length === 1 ? 'is a' : 'are'} ${nextYear} core measure${coreMeasuresInSample.length === 1 ? '' : 's'}.`,
      )
    }
  } else {
    parts.push('No measures were read from this file to compare.')
  }
  parts.push(
    hasNextYearBenchmarks
      ? `${nextYear} benchmarks are available.`
      : `${nextYear} benchmarks are absent from this snapshot.`,
  )
  return parts.join(' ')
}
