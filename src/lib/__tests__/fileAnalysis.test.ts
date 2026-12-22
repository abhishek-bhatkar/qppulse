import { expect, it } from 'vitest'
import { cmsData, piIaData, sampleXml } from '../../core/__tests__/fixtures'
import { parseQrda } from '../../core/qrdaParser'
import { fileAnalysisText, reportedSections } from '../fileAnalysis'

it('keeps estimates and identifiers out of the uploaded file report', () => {
  const parsed = parseQrda(sampleXml('at-risk-primary-care.xml'))
  const sections = reportedSections(parsed, cmsData, piIaData)
  const report = fileAnalysisText(parsed, sections, [], 'Not run on this upload')
  expect(report).toContain('Not run on this upload')
  expect(report).toContain('Numerator 40 · Denominator 50 · Rate 80.0%')
  expect(report).toContain('Promoting Interoperability\nNot provided')
  expect(report).toContain('Improvement Activities\nNot provided')
  expect(report).not.toMatch(/baseline|projected|estimated|71\.7/i)
  for (const id of [parsed.tin, parsed.npi, parsed.ehrCertificationId]) {
    if (id) expect(report).not.toContain(id)
  }
})

it('reports PI fractions and IA responses without scoring them', () => {
  const parsed = parseQrda(sampleXml('complete-with-pi-ia.xml'))
  const sections = reportedSections(parsed, cmsData, piIaData)
  const report = fileAnalysisText(parsed, sections, [], 'Failed · Synthetic sample')
  expect(report).toContain('Failed · Synthetic sample')
  expect(report).toContain('380 / 500 · 76.0%')
  expect(report).toMatch(/IA_EPA_3.*: Yes/)
})

it('withholds rates for ambiguous or impossible counts', () => {
  const parsed = parseQrda(sampleXml('at-risk-primary-care.xml'))
  parsed.measures[0].ambiguous = true
  parsed.measures[1].populations = { NUMER: 11, DENOM: 10 }
  const [quality] = reportedSections(parsed, cmsData, piIaData)
  expect(quality.rows[0].value).toContain('Multiple populations')
  expect(quality.rows[1].value).toContain('Rate unavailable')
})
