import { describe, expect, it } from 'vitest'
import { parseQrda } from '../qrdaParser'
import { sampleXml, UUID } from './fixtures'

const XSI = 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"'
const UUID_A = '11111111-1111-4111-8111-111111111111'

function reportParametersSection(): string {
  return `<component><section><templateId root="2.16.840.1.113883.10.20.27.2.1"/><entry><act><effectiveTime><low value="20260101"/><high value="20261231"/></effectiveTime></act></entry></section></component>`
}

function directObs(code: string, value: string | number): string {
  return `<component><observation><code code="${code}"/><value xsi:type="INT" value="${value}"/></observation></component>`
}

function organizer(uuid: string | null, inner: string): string {
  const reference = uuid
    ? `<reference><externalDocument><id root="2.16.840.1.113883.4.738" extension="${uuid}"/></externalDocument></reference>`
    : ''
  return `<component><section><templateId root="2.16.840.1.113883.10.20.27.2.3"/><entry><organizer><templateId root="2.16.840.1.113883.10.20.27.3.1"/>${reference}${inner}</organizer></entry></section></component>`
}

function doc(
  body: string,
  opts: { period?: boolean; reportParams?: boolean; cert?: string | null } = {},
): string {
  const { period = true, reportParams = false, cert = '0015E00DEMO0001' } = opts
  const periodXml = period
    ? '<documentationOf><serviceEvent><effectiveTime><low value="20260101"/><high value="20261231"/></effectiveTime></serviceEvent></documentationOf>'
    : ''
  const certXml =
    cert === null
      ? ''
      : `<participant typeCode="DEV"><associatedEntity><id root="2.16.840.1.113883.3.72.1.1" extension="${cert}"/></associatedEntity></participant>`
  return `<?xml version="1.0" encoding="UTF-8"?><ClinicalDocument xmlns="urn:hl7-org:v3" ${XSI}><templateId root="2.16.840.1.113883.10.20.27.1.1"/>${periodXml}${certXml}<component><structuredBody>${reportParams ? reportParametersSection() : ''}${body}</structuredBody></component></ClinicalDocument>`
}

describe('parseQrda — synthetic CMS-style samples', () => {
  it('parses the at-risk primary care sample with real CMS UUIDs and nested observations', () => {
    const parsed = parseQrda(sampleXml('at-risk-primary-care.xml'))

    expect(parsed.ok).toBe(true)
    expect(parsed.error).toBeUndefined()
    expect(parsed.rootLocalName).toBe('ClinicalDocument')
    expect(parsed.namespaceUri).toBe('urn:hl7-org:v3')
    expect(parsed.ehrCertificationId).toBe('0015E00DEMO0001')
    expect(parsed.reportingPeriod).toEqual({ low: '20260101', high: '20261231' })
    expect(parsed.qrdaTemplateIds).toContain('2.16.840.1.113883.10.20.27.1.1')
    expect(parsed.sectionTemplateIds).toEqual(
      expect.arrayContaining(['2.16.840.1.113883.10.20.27.2.1', '2.16.840.1.113883.10.20.27.2.3']),
    )
    expect(parsed.warnings).toEqual([])
    expect(parsed.measures).toHaveLength(7)

    const measureIds = parsed.measures.map((m) => m.eMeasureUuid)
    expect(measureIds).toEqual([
      UUID.m001,
      UUID.m005,
      UUID.m130,
      UUID.m134,
      UUID.m236,
      UUID.m377,
      UUID.m438,
    ])

    const diabetes = parsed.measures[0]
    expect(diabetes.organizerCount).toBe(1)
    expect(diabetes.ambiguous).toBe(false)
    expect(diabetes.populations).toEqual({ IPOP: 20, DENOM: 20, NUMER: 20, DENEX: 0, DENEXCEP: 0 })
    expect(diabetes.rawValues).toEqual({ IPOP: '20', DENOM: '20', NUMER: '20', DENEX: '0', DENEXCEP: '0' })

    const bp = parsed.measures.find((m) => m.eMeasureUuid === UUID.m134)
    expect(bp?.populations).toEqual({ IPOP: 50, DENOM: 50, NUMER: 35, DENEX: 0, DENEXCEP: 0 })
  })

  it('parses the submission blockers sample including the unknown UUID', () => {
    const parsed = parseQrda(sampleXml('submission-blockers.xml'))

    expect(parsed.ok).toBe(true)
    expect(parsed.ehrCertificationId).toBeNull()
    expect(parsed.warnings).toEqual([])
    expect(parsed.measures).toHaveLength(4)

    const byId = new Map(parsed.measures.map((m) => [m.eMeasureUuid, m]))
    expect(byId.get(UUID.m134)?.populations).toMatchObject({ DENOM: 30, NUMER: 35 })
    expect(byId.get(UUID.m236)?.populations).toMatchObject({ DENOM: 18, NUMER: 15 })
    expect(byId.get(UUID.m005)?.populations).toMatchObject({ DENOM: 40, NUMER: 36 })

    const unknown = byId.get('AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE')
    expect(unknown).toBeDefined()
    expect(unknown?.rawUuid).toBe('AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE')
  })

  it('parses the high performer sample with all eight measures', () => {
    const parsed = parseQrda(sampleXml('high-performer.xml'))

    expect(parsed.ok).toBe(true)
    expect(parsed.ehrCertificationId).toBe('0015E00DEMO0001')
    expect(parsed.warnings).toEqual([])
    expect(parsed.measures).toHaveLength(8)
    expect(parsed.measures.map((m) => m.eMeasureUuid)).toEqual(
      expect.arrayContaining([UUID.m001, UUID.m005, UUID.m009, UUID.m130, UUID.m143, UUID.m236, UUID.m318, UUID.m438]),
    )
    for (const measure of parsed.measures) {
      expect(measure.ambiguous).toBe(false)
      expect(measure.organizerCount).toBe(1)
      expect(measure.populations.DENOM).toBeTypeOf('number')
      expect(measure.populations.NUMER).toBeTypeOf('number')
    }
  })
})

describe('parseQrda — observation and organizer forms', () => {
  it('reads direct observation form, including attribute and child <value> variants', () => {
    const xml = doc(
      organizer(
        UUID_A,
        directObs('IPOP', 100) +
          directObs('DENOM', 100) +
          directObs('NUMER', 80) +
          '<component><observation code="DENEX"><value value="5"/></observation></component>' +
          '<component><observation><code code="DENEXCEP"/><value xsi:type="INT" value="2"/></observation></component>',
      ),
    )
    const parsed = parseQrda(xml)

    expect(parsed.ok).toBe(true)
    expect(parsed.warnings).toEqual([])
    expect(parsed.measures).toHaveLength(1)
    const measure = parsed.measures[0]
    expect(measure.eMeasureUuid).toBe(UUID_A)
    expect(measure.populations).toEqual({ IPOP: 100, DENOM: 100, NUMER: 80, DENEX: 5, DENEXCEP: 2 })
    expect(measure.rawValues).toEqual({
      IPOP: '100',
      DENOM: '100',
      NUMER: '80',
      DENEX: '5',
      DENEXCEP: '2',
    })
    expect(measure.notes).toEqual([])
  })

  it('normalizes a lowercase UUID to uppercase', () => {
    const lower = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
    const xml = doc(organizer(lower, directObs('DENOM', 30) + directObs('NUMER', 20)))
    const measure = parseQrda(xml).measures[0]

    expect(measure.eMeasureUuid).toBe('AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE')
    expect(measure.rawUuid).toBe(lower)
  })

  it('keeps multiple organizers with the same UUID separate and flags ambiguity', () => {
    const xml = doc(
      organizer(UUID_A, directObs('DENOM', 10) + directObs('NUMER', 5)) +
        organizer(UUID_A.toLowerCase(), directObs('DENOM', 20) + directObs('NUMER', 10)),
    )
    const parsed = parseQrda(xml)

    expect(parsed.measures).toHaveLength(1)
    const measure = parsed.measures[0]
    expect(measure.organizerCount).toBe(2)
    expect(measure.ambiguous).toBe(true)
    expect(measure.populations).toEqual({ DENOM: 10, NUMER: 5 })
    expect(measure.populationSets).toEqual([
      { DENOM: 10, NUMER: 5 },
      { DENOM: 20, NUMER: 10 },
    ])
    expect(measure.notes.join(' ')).toMatch(/Multiple measure organizers \(2\)/)
  })

  it('uses the last duplicate observation code within one organizer and adds a warning', () => {
    const xml = doc(organizer(UUID_A, directObs('DENOM', 10) + directObs('DENOM', 20) + directObs('NUMER', 5)))
    const parsed = parseQrda(xml)

    expect(parsed.measures[0].populations.DENOM).toBe(20)
    expect(parsed.warnings).toContain('Duplicate DENOM observation in one measure organizer; the last value is used.')
  })

  it('keeps non-integer count text out of numeric populations and notes it', () => {
    const xml = doc(organizer(UUID_A, directObs('DENOM', 50) + directObs('NUMER', '12.5')))
    const measure = parseQrda(xml).measures[0]

    expect(measure.populations.DENOM).toBe(50)
    expect(measure.populations.NUMER).toBeUndefined()
    expect(measure.rawValues.NUMER).toBe('12.5')
    expect(measure.notes.join(' ')).toMatch(/NUMER value "12\.5" is not an integer/)
  })

  it('parses negative integers as numbers so the validator can flag them', () => {
    const xml = doc(organizer(UUID_A, directObs('DENOM', -4) + directObs('NUMER', 1)))
    const measure = parseQrda(xml).measures[0]

    expect(measure.populations.DENOM).toBe(-4)
    expect(measure.rawValues.DENOM).toBe('-4')
  })

  it('skips a measure organizer that has no externalDocument eMeasureUuid', () => {
    const parsed = parseQrda(doc(organizer(null, directObs('DENOM', 10) + directObs('NUMER', 5))))

    expect(parsed.measures).toEqual([])
    expect(parsed.warnings.some((w) => w.includes('without externalDocument/id'))).toBe(true)
    expect(parsed.warnings.some((w) => w.startsWith('No QRDA-III measure organizers'))).toBe(true)
  })

  it('survives prefixed HL7 documents by matching local names', () => {
    const xml = `<hl7:ClinicalDocument xmlns:hl7="urn:hl7-org:v3" ${XSI}><hl7:templateId root="2.16.840.1.113883.10.20.27.1.1"/><hl7:documentationOf><hl7:serviceEvent><hl7:effectiveTime><hl7:low value="20260101"/><hl7:high value="20261231"/></hl7:effectiveTime></hl7:serviceEvent></hl7:documentationOf></hl7:ClinicalDocument>`
    const parsed = parseQrda(xml)

    expect(parsed.ok).toBe(true)
    expect(parsed.rootLocalName).toBe('ClinicalDocument')
    expect(parsed.namespaceUri).toBe('urn:hl7-org:v3')
    expect(parsed.qrdaTemplateIds).toEqual(['2.16.840.1.113883.10.20.27.1.1'])
    expect(parsed.reportingPeriod).toEqual({ low: '20260101', high: '20261231' })
    expect(parsed.measures).toEqual([])
    expect(parsed.warnings.join(' ')).toMatch(/No QRDA-III measure organizers/)
  })
})

describe('parseQrda — reporting period, certification ID, and errors', () => {
  it('falls back to the Reporting Parameters section when documentationOf is absent', () => {
    const xml = doc(organizer(UUID_A, directObs('DENOM', 30) + directObs('NUMER', 20)), {
      period: false,
      reportParams: true,
    })
    const parsed = parseQrda(xml)

    expect(parsed.ok).toBe(true)
    expect(parsed.reportingPeriod).toEqual({ low: '20260101', high: '20261231' })
    expect(parsed.warnings).toContain(
      'Reporting period came from the Reporting Parameters section because documentationOf/serviceEvent/effectiveTime was absent.',
    )
  })

  it('returns a null certification ID when the DEV participant is missing', () => {
    const xml = doc(organizer(UUID_A, directObs('DENOM', 30) + directObs('NUMER', 20)), { cert: null })
    expect(parseQrda(xml).ehrCertificationId).toBeNull()
  })

  it('reports malformed XML as a structured XML_MALFORMED error instead of throwing', () => {
    const parsed = parseQrda('<ClinicalDocument xmlns="urn:hl7-org:v3"><unclosed>')

    expect(parsed.ok).toBe(false)
    expect(parsed.error?.code).toBe('XML_MALFORMED')
    expect(parsed.error?.message).toMatch(/not well-formed/i)
    expect(parsed.error?.detail).toBeTruthy()
    expect(parsed.measures).toEqual([])
  })

  it('reports empty or whitespace-only input as XML_EMPTY', () => {
    for (const input of ['', '   \n\t ']) {
      const parsed = parseQrda(input)
      expect(parsed.ok).toBe(false)
      expect(parsed.error?.code).toBe('XML_EMPTY')
    }
    expect(parseQrda(undefined as unknown as string).error?.code).toBe('XML_EMPTY')
  })

  it('parses a non-ClinicalDocument root and lets the validator flag it later', () => {
    const parsed = parseQrda('<foo><bar/></foo>')

    expect(parsed.ok).toBe(true)
    expect(parsed.rootLocalName).toBe('foo')
    expect(parsed.namespaceUri).toBeNull()
    expect(parsed.measures).toEqual([])
    expect(parsed.warnings.some((w) => w.startsWith('No QRDA-III measure organizers'))).toBe(true)
  })

  it('strips a UTF-8 BOM before parsing', () => {
    const xml = '\uFEFF' + doc(organizer(UUID_A, directObs('DENOM', 30) + directObs('NUMER', 20)))
    const parsed = parseQrda(xml)

    expect(parsed.ok).toBe(true)
    expect(parsed.measures).toHaveLength(1)
  })
})
