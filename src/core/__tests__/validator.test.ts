import { describe, expect, it } from 'vitest'
import { parseQrda } from '../qrdaParser'
import type { ParsedQrda, Severity, ValidationFinding } from '../types'
import { summarizeFindings, validateQrda } from '../validator'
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
  omitQrda?: boolean
  omitReportParams?: boolean
  omitPeriod?: boolean
}

function validDoc(body: string, options: DocOptions = {}): string {
  const { low = '20260101', high = '20261231', cert = '0015E00DEMO0001' } = options
  const period = options.omitPeriod
    ? ''
    : `<documentationOf><serviceEvent><effectiveTime><low value="${low}"/><high value="${high}"/></effectiveTime></serviceEvent></documentationOf>`
  const certXml =
    cert === null
      ? ''
      : `<participant typeCode="DEV"><associatedEntity><id root="2.16.840.1.113883.3.72.1.1" extension="${cert}"/></associatedEntity></participant>`
  const qrda = options.omitQrda ? '' : '<templateId root="2.16.840.1.113883.10.20.27.1.1"/>'
  const reportParams = options.omitReportParams
    ? ''
    : `<component><section><templateId root="2.16.840.1.113883.10.20.27.2.1"/><entry><act><effectiveTime><low value="20260101"/><high value="20261231"/></effectiveTime></act></entry></section></component>`
  return `<?xml version="1.0" encoding="UTF-8"?><ClinicalDocument xmlns="urn:hl7-org:v3" ${XSI}>${qrda}${period}${certXml}<component><structuredBody>${reportParams}${body}</structuredBody></component></ClinicalDocument>`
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
  it('passes the at-risk sample with zero blockers and only the completeness question as a warning', () => {
    const parsed = parseQrda(sampleXml('at-risk-primary-care.xml'))
    const findings = validateQrda(parsed, cmsData)
    const summary = summarizeFindings(findings)

    expect(summary.fail).toBe(0)
    expect(summary.blockers).toEqual([])
    expect(summary.warn).toBe(1)
    expect(find(findings, 'warn', 'COMPLETENESS_UNVERIFIED')).toBeDefined()
    expect(find(findings, 'pass', 'EHR_CERT_ID_PRESENT')).toBeDefined()
    expect(find(findings, 'pass', 'REPORTING_PERIOD_FULL_YEAR')).toBeDefined()
    expect(find(findings, 'pass', 'TOPPED_OUT_CAPPED', '130')).toBeDefined()
    expect(find(findings, 'pass', 'INVERSE_MEASURE', '001')).toBeDefined()
    expect(find(findings, 'pass', 'CASE_MINIMUM_OK', '005')).toBeDefined()
  })

  it('treats an explicit completeness assumption as pass at 75% or above and fail below 75%', () => {
    const parsed = parseQrda(sampleXml('at-risk-primary-care.xml'))

    const ok = validateQrda(parsed, cmsData, { completenessPercent: 100 })
    expect(find(ok, 'pass', 'DATA_COMPLETENESS_OK')).toBeDefined()
    expect(find(ok, 'warn', 'COMPLETENESS_UNVERIFIED')).toBeUndefined()
    expect(summarizeFindings(ok).fail).toBe(0)
    expect(summarizeFindings(ok).warn).toBe(0)

    const edge = validateQrda(parsed, cmsData, { completenessPercent: 75 })
    expect(find(edge, 'pass', 'DATA_COMPLETENESS_OK')).toBeDefined()

    const low = validateQrda(parsed, cmsData, { completenessPercent: 74 })
    expect(find(low, 'fail', 'DATA_COMPLETENESS_LOW')).toBeDefined()
    expect(find(low, 'fail', 'DATA_COMPLETENESS_LOW')?.detail).toContain('74%')
  })

  it('finds exactly four blockers in the submission blockers sample', () => {
    const parsed = parseQrda(sampleXml('submission-blockers.xml'))
    const findings = validateQrda(parsed, cmsData)
    const summary = summarizeFindings(findings)

    expect(summary.fail).toBe(4)
    expect(summary.warn).toBe(1)
    expect(summary.blockers.map((b) => b.code)).toEqual([
      'EHR_CERT_ID_MISSING',
      'NUMER_EXCEEDS_ELIGIBLE',
      'CASE_MINIMUM',
      'UNKNOWN_ECQM',
    ])
    expect(find(findings, 'fail', 'NUMER_EXCEEDS_ELIGIBLE', '134')?.detail).toContain('NUMER 35')
    expect(find(findings, 'fail', 'CASE_MINIMUM', '236')?.detail).toContain('Eligible = 18')
    expect(find(findings, 'fail', 'UNKNOWN_ECQM', 'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE')?.detail).toContain(
      'not in the CMS 2026 eCQM benchmark file',
    )
    expect(find(findings, 'warn', 'COMPLETENESS_UNVERIFIED')).toBeDefined()
    expect(find(findings, 'pass', 'CASE_MINIMUM_OK', '005')).toBeDefined()
    expect(find(findings, 'pass', 'CASE_MINIMUM_OK', '134')).toBeDefined()
  })

  it('passes the high performer sample with no blockers and no warnings at 100% assumed completeness', () => {
    const parsed = parseQrda(sampleXml('high-performer.xml'))
    const findings = validateQrda(parsed, cmsData, { completenessPercent: 100 })
    const summary = summarizeFindings(findings)

    expect(summary.fail).toBe(0)
    expect(summary.warn).toBe(0)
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
})
