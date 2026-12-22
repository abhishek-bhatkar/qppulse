import { expect, it } from 'vitest'
import { cmsData, sampleXml } from './fixtures'
import expected from './verified-quality.json'
import { parseQrda } from '../qrdaParser'
import { prepareQppJson } from '../qppJson'
import { validateQrda } from '../validator'
import { validateStructure } from '../qrdaStructure'

const xml = sampleXml('verified-quality.xml')
const structure = validateStructure(xml)
function convert(source: string, endToEnd = true, checks = structure) {
  const parsed = parseQrda(source)
  return prepareQppJson(parsed, cmsData, validateQrda(parsed, cmsData), checks, endToEnd)
}

it('matches the CMS command-line converter for all seven measurements', () => {
  expect(structure.errors).toEqual([])
  const result = convert(xml)
  expect(result.blockers).toEqual([])
  expect(JSON.parse(JSON.stringify(result.payload))).toEqual(expected)
  expect(convert(xml, false).payload?.measurementSets[0].measurements.every(m => !m.value.isEndToEndReported)).toBe(true)
})

it('withholds the entire export for invalid counts, identities, periods, programs or population IDs', () => {
  for (const [from, to] of [
    ['value="800"', 'value="4000"'], ['1234567893', '1234567890'], ['20261231', '20251231'],
    ['MIPS_INDIV', 'MIPS_GROUP'], ['FECE5EB1', '12345678'], ['2026C7817H3DCM9', '2026X7817H3DCM9'],
  ]) {
    const changed = xml.replaceAll(from, to)
    expect(changed).not.toBe(xml)
    expect(convert(changed).payload, from).toBeNull()
  }
})

it.each(['at-risk-primary-care', 'complete-with-pi-ia', 'high-performer', 'submission-blockers'])(
  'blocks the structurally invalid %s demo', name => {
    const source = sampleXml(name + '.xml')
    const invalid = validateStructure(source)
    expect(invalid.errors.length).toBeGreaterThan(0)
    expect(convert(source, true, invalid).payload).toBeNull()
  },
)

it('requires an explicit reporting answer and accounts for every organizer', () => {
  const parsed = parseQrda(xml)
  expect(prepareQppJson(parsed, cmsData, [], structure, null).payload).toBeNull()
  expect(convert(xml, true, { ...structure, organizerCount: 8 }).payload).toBeNull()
  const tin = '<id root="2.16.840.1.113883.4.2" extension="123456789"/>'
  const ambiguous = xml.replace(tin, tin + tin)
  expect(convert(ambiguous, true, validateStructure(ambiguous)).payload).toBeNull()
})
