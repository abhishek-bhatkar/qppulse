import { describe, expect, it } from 'vitest'
import { parseQrda } from '../qrdaParser'
import type { ParsedQrda, Severity, ValidationFinding } from '../types'
import { isSupportedProgram, summarizeFindings, validateQrda } from '../validator'
import { cmsData, sampleXml, UUID } from './fixtures'

const XSI = 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"'

function directObs(code: string, value: string | number): string {
  return `<component><observation><code code="${code}"/><value xsi:type="INT" value="${value}"/></observation></component>`
}

function org(
  uuid: string,
  counts: Partial<Record<'IPOP' | 'DENOM' | 'NUMER' | 'DENEX' | 'DENEXCEP', string | number>>,
): string {
  const observations = (Object.entries(counts) as Array<[string, string | number]>)
    .map(([code, value]) => directObs(code, value))
    .join('')
  return `<component><section><templateId root="2.16.840.1.113883.10.20.27.2.3"/><entry><organizer><templateId root="2.16.840.1.113883.10.20.27.3.1"/><reference><externalDocument><id root="2.16.840.1.113883.4.738" extension="${uuid}"/></externalDocument></reference>${observations}</organizer></entry></section></component>`
}

interface DocOptions {
  low?: string
  high?: string
  cert?: string | null
  certRoot?: string
  certTypeCode?: string
  certClassCode?: string
  programName?: string | null
  docTemplate?: string
  omitQrda?: boolean
  omitReportParams?: boolean
  omitPeriod?: boolean
}

function validDoc(body: string, options: DocOptions = {}): string {
  const {
    low = '20260101',
    high = '20261231',
    cert = '0015E00DEMO0001',
    certRoot = '2.16.840.1.113883.3.2074.1',
    certTypeCode = 'OTH',
    certClassCode = 'PROG',
    programName = 'MIPS_INDIV',
    docTemplate = '<templateId root="2.16.840.1.113883.10.20.27.1.2" extension="2025-05-01"/>',
  } = options
  const period = options.omitPeriod
    ? ''
    : `<documentationOf><serviceEvent><effectiveTime><low value="${low}"/><high value="${high}"/></effectiveTime></serviceEvent></documentationOf>`
  const programXml =
    programName === null
      ? ''
      : `<informationRecipient><intendedRecipient><id root="2.16.840.1.113883.3.249.7" extension="${programName}"/></intendedRecipient></informationRecipient>`
  const certXml =
    cert === null
      ? ''
      : `<participant typeCode="${certTypeCode}"><associatedEntity classCode="${certClassCode}"><id root="${certRoot}" extension="${cert}"/></associatedEntity></participant>`
  const qrda = options.omitQrda ? '' : docTemplate
  const reportParams = options.omitReportParams
    ? ''
    : `<component><section><templateId root="2.16.840.1.113883.10.20.27.2.1"/><entry><act><effectiveTime><low value="20260101"/><high value="20261231"/></effectiveTime></act></entry></section></component>`
  return `<?xml version="1.0" encoding="UTF-8"?><ClinicalDocument xmlns="urn:hl7-org:v3" ${XSI}>${qrda}${programXml}${period}${certXml}<component><structuredBody>${reportParams}${body}</structuredBody></component></ClinicalDocument>`
}

function parseValid(body: string, options: DocOptions = {}): ParsedQrda {
  const parsed = parseQrda(validDoc(body, options))
  expect(parsed.ok).toBe(true)
  return parsed
}

function find(
  findings: ValidationFinding[],
  severity: Severity,
  code: string,
  measureIdIncludes?: string,
): ValidationFinding | undefined {
  return findings.find(
    (f) =>
      f.severity === severity &&
      f.code === code &&
      (measureIdIncludes === undefined || (f.measureId ?? '').includes(measureIdIncludes)),
  )
}

describe('validateQrda — samples', () => {
  it('passes the at-risk sample with only a completeness warning', () => {
    const parsed = parseQrda(sampleXml('at-risk-primary-care.xml'))
    const findings = validateQrda(parsed, cmsData)
    const summary = summarizeFindings(findings)

    expect(summary.fail).toBe(0)
    expect(summary.blockers).toEqual([])
    expect(findings.filter(f => f.severity === 'warn').map(f => f.code)).toEqual(['COMPLETENESS_UNVERIFIED'])
    expect(find(findings, 'warn', 'COMPLETENESS_UNVERIFIED')).toBeDefined()
    expect(find(findings, 'pass', 'EHR_CERT_ID_PRESENT')).toBeDefined()
    expect(find(findings, 'pass', 'PROGRAM_NAME_PRESENT')).toBeDefined()
    expect(find(findings, 'pass', 'QRDA3_TEMPLATE')).toBeDefined()
    expect(find(findings, 'pass', 'REPORTING_PERIOD_FULL_YEAR')).toBeDefined()
    expect(find(findings, 'pass', 'TOPPED_OUT_CAPPED', '130')).toBeDefined()
    expect(find(findings, 'pass', 'INVERSE_MEASURE', '001')).toBeDefined()
    expect(find(findings, 'pass', 'CASE_MINIMUM_OK', '005')).toBeDefined()
  })

  it('does not treat a modeled completeness percentage as evidence', () => {
    const parsed = parseQrda(sampleXml('at-risk-primary-care.xml'))
    for (const completenessPercent of [74.99, 75, 100]) {
      const findings = validateQrda(parsed, cmsData, { completenessPercent })
      expect(find(findings, 'warn', 'COMPLETENESS_UNVERIFIED')).toBeDefined()
      expect(find(findings, 'pass', 'DATA_COMPLETENESS_OK')).toBeUndefined()
    }
  })

  it('finds exactly four blockers in the submission blockers sample', () => {
    const parsed = parseQrda(sampleXml('submission-blockers.xml'))
    const findings = validateQrda(parsed, cmsData)
    const summary = summarizeFindings(findings)

    expect(summary.fail).toBe(3)
    expect(summary.warn).toBe(3)
    expect(summary.blockers.map((b) => b.code)).toEqual([
      'EHR_CERT_ID_MISSING',
      'NUMER_EXCEEDS_ELIGIBLE',
      'UNKNOWN_ECQM',
    ])
    expect(find(findings, 'fail', 'NUMER_EXCEEDS_ELIGIBLE', '134')?.detail).toContain('NUMER 35')
    expect(find(findings, 'warn', 'CASE_MINIMUM', '236')?.detail).toContain('Eligible = 18')
    expect(find(findings, 'fail', 'UNKNOWN_ECQM', 'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE')?.detail).toContain(
      'not in the CMS 2026 eCQM benchmark file',
    )
    expect(find(findings, 'warn', 'COMPLETENESS_UNVERIFIED')).toBeDefined()
    expect(find(findings, 'pass', 'CASE_MINIMUM_OK', '005')).toBeDefined()
    expect(find(findings, 'pass', 'CASE_MINIMUM_OK', '134')).toBeDefined()
  })

  it('allows more than six measures in the high performer sample', () => {
    const parsed = parseQrda(sampleXml('high-performer.xml'))
    const findings = validateQrda(parsed, cmsData, { completenessPercent: 100 })
    const summary = summarizeFindings(findings)

    expect(summary.fail).toBe(0)
    expect(findings.filter(f => f.severity === 'warn').map(f => f.code)).toEqual(['COMPLETENESS_UNVERIFIED'])
    expect(summary.pass).toBeGreaterThan(10)
    expect(find(findings, 'pass', 'TOPPED_OUT_CAPPED', '130')).toBeDefined()
    expect(find(findings, 'warn', 'NO_BENCHMARK')).toBeUndefined()
  })
})

describe('validateQrda — file-level checks', () => {
  it('returns a single XML blocker when the parser failed', () => {
    const parsed = parseQrda('<not-closed>')
    const findings = validateQrda(parsed, cmsData)

    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ severity: 'fail', code: 'XML_MALFORMED' })
  })

  it('flags a root element that is not ClinicalDocument and missing QRDA templates', () => {
    const parsed = parseQrda('<foo><bar/></foo>')
    const findings = validateQrda(parsed, cmsData)

    expect(find(findings, 'pass', 'XML_WELL_FORMED')).toBeDefined()
    expect(find(findings, 'fail', 'ROOT_NOT_CLINICAL_DOCUMENT')).toBeDefined()
    expect(find(findings, 'warn', 'HL7_NAMESPACE_MISSING')).toBeDefined()
    expect(find(findings, 'fail', 'QRDA3_TEMPLATE_MISSING')).toBeDefined()
    expect(find(findings, 'fail', 'MEASURE_SECTION_MISSING')).toBeDefined()
    expect(find(findings, 'warn', 'REPORTING_PARAMETERS_MISSING')).toBeDefined()
    expect(find(findings, 'fail', 'EHR_CERT_ID_MISSING')).toBeDefined()
    expect(find(findings, 'fail', 'REPORTING_PERIOD_MISSING')).toBeDefined()
    expect(find(findings, 'warn', 'COMPLETENESS_UNVERIFIED')).toBeDefined()
    expect(find(findings, 'fail', 'NO_MEASURES')).toBeDefined()
  })

  it('flags a QRDA-III templateId that is missing from an otherwise valid document', () => {
    const parsed = parseValid(org(UUID.m005, { DENOM: 40, NUMER: 30 }), { omitQrda: true })
    const findings = validateQrda(parsed, cmsData, { completenessPercent: 100 })

    expect(find(findings, 'fail', 'QRDA3_TEMPLATE_MISSING')).toBeDefined()
    expect(find(findings, 'pass', 'EHR_CERT_ID_PRESENT')).toBeDefined()
    expect(find(findings, 'pass', 'ROOT_CLINICAL_DOCUMENT')).toBeDefined()
  })

  it('flags a certification ID with the wrong format', () => {
    const parsed = parseValid(org(UUID.m005, { DENOM: 40, NUMER: 30 }), { cert: 'TOO-SHORT' })
    const findings = validateQrda(parsed, cmsData, { completenessPercent: 100 })

    expect(find(findings, 'fail', 'EHR_CERT_ID_FORMAT')).toBeDefined()
    expect(find(findings, 'pass', 'EHR_CERT_ID_PRESENT')).toBeUndefined()
  })

  it('flags a missing certification ID', () => {
    const parsed = parseValid(org(UUID.m005, { DENOM: 40, NUMER: 30 }), { cert: null })
    const findings = validateQrda(parsed, cmsData, { completenessPercent: 100 })

    expect(find(findings, 'fail', 'EHR_CERT_ID_MISSING')).toBeDefined()
  })

  it('warns on a partial reporting period and fails on a malformed one', () => {
    const partial = parseValid(org(UUID.m005, { DENOM: 40, NUMER: 30 }), { high: '20260630' })
    const partialFindings = validateQrda(partial, cmsData, { completenessPercent: 100 })
    expect(find(partialFindings, 'warn', 'REPORTING_PERIOD_PARTIAL')).toBeDefined()
    expect(find(partialFindings, 'fail', 'REPORTING_PERIOD_MISSING')).toBeUndefined()

    const badFormat = parseValid(org(UUID.m005, { DENOM: 40, NUMER: 30 }), { low: '2026-01-01' })
    const badFindings = validateQrda(badFormat, cmsData, { completenessPercent: 100 })
    expect(find(badFindings, 'fail', 'REPORTING_PERIOD_FORMAT')).toBeDefined()
  })

  it('warns on legacy .27.1.1 template or .27.1.2 without 2025-05-01 extension', () => {
    const legacy = parseValid(org(UUID.m005, { DENOM: 40, NUMER: 30 }), {
      docTemplate: '<templateId root="2.16.840.1.113883.10.20.27.1.1" extension="2024-05-01"/>',
    })
    const legacyFindings = validateQrda(legacy, cmsData, { completenessPercent: 100 })
    expect(find(legacyFindings, 'warn', 'QRDA3_TEMPLATE_LEGACY')).toBeDefined()
    expect(find(legacyFindings, 'fail', 'QRDA3_TEMPLATE_MISSING')).toBeUndefined()

    const wrongExt = parseValid(org(UUID.m005, { DENOM: 40, NUMER: 30 }), {
      docTemplate: '<templateId root="2.16.840.1.113883.10.20.27.1.2" extension="2024-05-01"/>',
    })
    const wrongExtFindings = validateQrda(wrongExt, cmsData, { completenessPercent: 100 })
    expect(find(wrongExtFindings, 'warn', 'QRDA3_TEMPLATE_LEGACY')?.detail).toContain('2024-05-01')
  })

  it('warns when CEHRT ID uses legacy .3.72.1.1 OID', () => {
    const parsed = parseValid(org(UUID.m005, { DENOM: 40, NUMER: 30 }), {
      certRoot: '2.16.840.1.113883.3.72.1.1',
      certTypeCode: 'DEV',
      certClassCode: 'RGPR',
    })
    const findings = validateQrda(parsed, cmsData, { completenessPercent: 100 })

    expect(find(findings, 'pass', 'EHR_CERT_ID_PRESENT')).toBeDefined()
    expect(find(findings, 'warn', 'EHR_CERT_ID_LEGACY_OID')).toBeDefined()
  })

  it('validates programName for valid, missing, and invalid values', () => {
    const valid = parseValid(org(UUID.m005, { DENOM: 40, NUMER: 30 }), { programName: 'MIPS_GROUP' })
    expect(find(validateQrda(valid, cmsData, { completenessPercent: 100 }), 'pass', 'PROGRAM_NAME_PRESENT')).toBeDefined()

    const validLower = parseValid(org(UUID.m005, { DENOM: 40, NUMER: 30 }), { programName: 'mips_indiv' })
    expect(find(validateQrda(validLower, cmsData, { completenessPercent: 100 }), 'pass', 'PROGRAM_NAME_PRESENT')).toBeDefined()

    const missing = parseValid(org(UUID.m005, { DENOM: 40, NUMER: 30 }), { programName: null })
    expect(find(validateQrda(missing, cmsData, { completenessPercent: 100 }), 'warn', 'PROGRAM_NAME_MISSING')).toBeDefined()

    const invalid = parseValid(org(UUID.m005, { DENOM: 40, NUMER: 30 }), { programName: 'NOT_A_PROGRAM' })
    expect(find(validateQrda(invalid, cmsData, { completenessPercent: 100 }), 'fail', 'PROGRAM_NAME_INVALID')?.detail).toContain(
      'NOT_A_PROGRAM',
    )
  })

  it('warns when the Reporting Parameters section template is missing', () => {
    const parsed = parseValid(org(UUID.m005, { DENOM: 40, NUMER: 30 }), { omitReportParams: true })
    const findings = validateQrda(parsed, cmsData, { completenessPercent: 100 })

    expect(find(findings, 'warn', 'REPORTING_PARAMETERS_MISSING')).toBeDefined()
  })
})

describe('validateQrda — measure-level checks', () => {
  it('warns when an eCQM has no CMS benchmark (measure 102)', () => {
    const parsed = parseValid(org(UUID.m102, { DENOM: 100, NUMER: 90 }))
    const findings = validateQrda(parsed, cmsData, { completenessPercent: 100 })

    const warning = find(findings, 'warn', 'NO_BENCHMARK', '102')
    expect(warning).toBeDefined()
    expect(warning?.detail).toContain('no electronicHealthRecord benchmark')
    expect(find(findings, 'fail', 'CASE_MINIMUM')).toBeUndefined()
  })

  it('flags negative, non-integer, and missing counts', () => {
    const negative = parseValid(org(UUID.m005, { DENOM: 40, NUMER: -3 }))
    const negativeFindings = validateQrda(negative, cmsData, { completenessPercent: 100 })
    expect(find(negativeFindings, 'fail', 'NEGATIVE_COUNT', '005')?.detail).toContain('NUMER is -3')

    const nonInteger = parseValid(org(UUID.m005, { DENOM: 40, NUMER: 'abc' }))
    const nonIntegerFindings = validateQrda(nonInteger, cmsData, { completenessPercent: 100 })
    expect(find(nonIntegerFindings, 'fail', 'NON_INTEGER_COUNT', '005')?.detail).toContain('"abc"')

    const missing = parseValid(org(UUID.m005, {}))
    const missingFindings = validateQrda(missing, cmsData, { completenessPercent: 100 })
    expect(find(missingFindings, 'fail', 'MISSING_DENOM', '005')).toBeDefined()
    expect(find(missingFindings, 'fail', 'MISSING_NUMER', '005')).toBeDefined()
    expect(find(missingFindings, 'warn', 'MEASURE_NOTE', '005')).toBeDefined()
  })

  it('flags exclusions that exceed the denominator', () => {
    const parsed = parseValid(org(UUID.m005, { DENOM: 10, DENEX: 12, DENEXCEP: 1, NUMER: 0 }))
    const findings = validateQrda(parsed, cmsData, { completenessPercent: 100 })

    const finding = find(findings, 'fail', 'INVALID_DENOMINATOR', '005')
    expect(finding).toBeDefined()
    expect(finding?.detail).toContain('DENOM 10 - DENEX 12 - DENEXCEP 1 = -3')
  })

  it('warns when multiple organizers share one UUID', () => {
    const parsed = parseValid(
      org(UUID.m005, { DENOM: 40, NUMER: 30 }) + org(UUID.m005, { DENOM: 50, NUMER: 45 }),
    )
    const findings = validateQrda(parsed, cmsData, { completenessPercent: 100 })

    const warning = find(findings, 'warn', 'MULTI_STRATUM_AMBIGUOUS', '005')
    expect(warning).toBeDefined()
    expect(warning?.detail).toContain('2 organizers')
  })

  it('summarizeFindings counts each severity and lists blockers', () => {
    const findings: ValidationFinding[] = [
      { severity: 'pass', code: 'A', title: 'a', detail: '', fixHint: '' },
      { severity: 'warn', code: 'B', title: 'b', detail: '', fixHint: '' },
      { severity: 'fail', code: 'C', title: 'c', detail: '', fixHint: '' },
      { severity: 'fail', code: 'D', title: 'd', detail: '', fixHint: '' },
      { severity: 'pass', code: 'E', title: 'e', detail: '', fixHint: '' },
    ]
    const summary = summarizeFindings(findings)

    expect(summary.pass).toBe(2)
    expect(summary.warn).toBe(1)
    expect(summary.fail).toBe(2)
    expect(summary.blockers.map((b) => b.code)).toEqual(['C', 'D'])
  })

  it('excludes unscoreable Outcome/HP measures from QUALITY_OUTCOME_OR_HP_PRESENT', () => {
    const parsed = parseValid(
      org(UUID.m005, { DENOM: 40, NUMER: 30 }) + org(UUID.m001, { DENOM: 0, NUMER: 0 }),
    )
    const findings = validateQrda(parsed, cmsData, { completenessPercent: 100 })
    const outcomeCheck = findings.find((f) => f.code === 'QUALITY_OUTCOME_OR_HP_PRESENT')
    expect(outcomeCheck?.severity).toBe('warn')
  })
})


describe('supported reporting context', () => {
  it('accepts only a parsed Traditional individual, not MVP or other programs', () => {
    const xml = validDoc(org(UUID.m001, { DENOM: 30, NUMER: 20 }))
    expect(isSupportedProgram(parseQrda(xml))).toBe(true)
    expect(isSupportedProgram(parseQrda(xml.replace('MIPS_INDIV', 'MIPS_GROUP')))).toBe(false)
    expect(isSupportedProgram(parseQrda(xml.replace('</ClinicalDocument>', '<participant typeCode="TRC"><associatedEntity classCode="PROG"><id root="2.16.840.1.113883.3.249.5.6" extension="M0001"/></associatedEntity></participant></ClinicalDocument>')))).toBe(false)
  })
  it('flags wrong year and malformed individual identifiers', () => {
    const parsed = parseValid(org(UUID.m001, { DENOM: 30, NUMER: 20 }), { low: '20250101', high: '20251231' })
    const findings = validateQrda({ ...parsed, tin: '12', npi: 'ABC' }, cmsData)
    expect(findings.map(f => f.code)).toEqual(expect.arrayContaining(['REPORTING_PERIOD_WRONG_YEAR', 'TIN_INVALID', 'NPI_INVALID']))
  })
  it('rejects removed PI attestations regardless of value', () => {
    const parsed = parseValid(org(UUID.m001, { DENOM: 30, NUMER: 20 }))
    for (const measureId of ['PI_ONCDIR_1', 'PI_ONCACB_1']) {
      const findings = validateQrda({ ...parsed, piMeasures: [{ measureId, title: null, kind: 'boolean', valueBool: false, organizerTemplateRoot: '', organizerTemplateExtension: null }] }, cmsData)
      expect(findings.some(f => f.code === 'PI_REMOVED_ATTESTATION' && f.severity === 'fail')).toBe(true)
    }
  })
  it('withholds repeated population codes as ambiguous', () => {
    const body = org(UUID.m001, { DENOM: 30, NUMER: 20 }).replace('</organizer>', `${directObs('NUMER', 19)}</organizer>`)
    expect(parseValid(body).measures[0].ambiguous).toBe(true)
  })
})

it('rejects impossible dates, distinguishes invalid NPI checksums and routes SSP PI separately', () => {
  const parsed = parseQrda(sampleXml('at-risk-primary-care.xml'))
  const invalid = validateQrda({ ...parsed, npi: '1234567891', reportingPeriod: { low: '20260230', high: '20261231' } }, cmsData)
  expect(invalid.map(f => f.code)).toEqual(expect.arrayContaining(['NPI_INVALID', 'REPORTING_PERIOD_FORMAT']))
  const ssp = validateQrda({ ...parsed, programName: 'SSP_PI_GROUP', measures: [] }, cmsData)
  expect(ssp.filter(f => f.severity === 'fail').map(f => f.code)).toEqual(['UNSUPPORTED_PROGRAM'])
})
