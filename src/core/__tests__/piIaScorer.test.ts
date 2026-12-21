import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  activeEngagementLevelFor,
  applyIaWhatIf,
  applyPiWhatIf,
  piExclusionIdFor,
  reportingDaysBetween,
  scoreIa,
  scorePi,
} from '../piIaScorer'
import { parseQrda } from '../qrdaParser'
import { simulate } from '../simulator'
import type { ParsedIaMeasure, ParsedPiMeasure } from '../types'
import { summarizeFindings, validateQrda } from '../validator'
import { cmsData, piIaData, sampleXml } from './fixtures'

function piBool(measureId: string, valueBool: boolean | null): ParsedPiMeasure {
  return {
    measureId,
    title: null,
    kind: 'boolean',
    valueBool,
    organizerTemplateRoot: '2.16.840.1.113883.10.20.27.3.29',
    organizerTemplateExtension: '2016-09-01',
  }
}

function piProp(measureId: string, numerator: number, denominator: number): ParsedPiMeasure {
  return {
    measureId,
    title: null,
    kind: 'proportion',
    numerator,
    denominator,
    organizerTemplateRoot: '2.16.840.1.113883.10.20.27.3.28',
    organizerTemplateExtension: '2017-06-01',
  }
}

function iaAct(measureId: string, valueBool: boolean | null): ParsedIaMeasure {
  return {
    measureId,
    title: null,
    valueBool,
    organizerTemplateRoot: '2.16.840.1.113883.10.20.27.3.33',
    organizerTemplateExtension: '2016-09-01',
  }
}

function completePiSet(): ParsedPiMeasure[] {
  return [
    piProp('PI_EP_1', 170, 200), // 8.5 / 10
    piBool('PI_EP_2', true), // 10 / 10
    piBool('PI_HIE_5', true), // 30 / 30
    piProp('PI_PEA_1', 380, 500), // 19 / 25
    piBool('PI_PHCDRR_1_PROD', true), // 12.5
    piBool('PI_PHCDRR_3', true), // 12.5 (25 total)
    piBool('PI_PHCDRR_4', true), // +5 bonus
    piBool('PI_PPHI_1', true), // gate
    piBool('PI_PPHI_2', true), // gate
    piBool('PI_INFBLO_1', true), // gate
  ]
}

describe('PI & IA metadata snapshot', () => {
  it('contains CMS 2026 PI and IA records with weights removed for IA', () => {
    expect(piIaData._meta.measureYear).toBe(2026)
    expect(piIaData._meta.counts.piCount).toBe(37)
    expect(piIaData._meta.counts.iaCount).toBe(95)
    expect(piIaData._meta.iaWeightsRemoved).toBe(true)
    expect(piIaData.piMeasures.PI_EP_1.metricType).toBe('proportion')
    expect(piIaData.piMeasures.PI_PHCDRR_4.isBonus).toBe(true)
    expect(piIaData.iaMeasures.IA_EPA_3.metricType).toBe('boolean')
  })
})

describe('parseQrda — PI & IA sections', () => {
  it('parses complete-with-pi-ia.xml cleanly with section-level reporting periods', () => {
    const parsed = parseQrda(sampleXml('complete-with-pi-ia.xml'))

    expect(parsed.ok).toBe(true)
    expect(parsed.measures).toHaveLength(7)
    expect(parsed.piSectionPresent).toBe(true)
    expect(parsed.piReportingPeriod).toEqual({ low: '20260101', high: '20260630' })
    expect(parsed.piMeasures).toHaveLength(10)
    expect(parsed.piMeasures.find((m) => m.measureId === 'PI_EP_1')).toMatchObject({
      kind: 'proportion',
      numerator: 170,
      denominator: 200,
    })
    expect(parsed.piMeasures.find((m) => m.measureId === 'PI_EP_2_EX_1')).toMatchObject({
      kind: 'boolean',
      valueBool: true,
    })
    expect(parsed.piMeasures.find((m) => m.measureId === 'PI_PHCDRR_1_PROD')).toMatchObject({
      kind: 'boolean',
      valueBool: true,
    })
    expect(parsed.piMeasures.find((m) => m.measureId === 'PI_PPHI_2')).toMatchObject({
      kind: 'boolean',
      valueBool: true,
    })

    expect(parsed.iaSectionPresent).toBe(true)
    expect(parsed.iaReportingPeriod).toEqual({ low: '20260101', high: '20260430' })
    expect(parsed.iaMeasures.map((m) => [m.measureId, m.valueBool])).toEqual([
      ['IA_EPA_3', true],
      ['IA_CC_10', true],
    ])
  })

  it('keeps PI/IA flags false for Quality-only samples', () => {
    const parsed = parseQrda(sampleXml('at-risk-primary-care.xml'))
    expect(parsed.piSectionPresent).toBe(false)
    expect(parsed.piMeasures).toEqual([])
    expect(parsed.iaSectionPresent).toBe(false)
    expect(parsed.iaMeasures).toEqual([])
  })

  const cmsLatestPath = '/tmp/qpp-conversion-tool/qrda-files/valid-QRDA-III-latest.xml'
  it.skipIf(!existsSync(cmsLatestPath))('parses real CMS fixture valid-QRDA-III-latest.xml', () => {
    const parsed = parseQrda(readFileSync(cmsLatestPath, 'utf8'))

    expect(parsed.ok).toBe(true)
    expect(parsed.piSectionPresent).toBe(true)
    expect(parsed.piReportingPeriod).toEqual({ low: '20250201', high: '20250531' })
    expect(parsed.piMeasures).toHaveLength(1)
    expect(parsed.piMeasures[0]).toMatchObject({
      measureId: 'PI_PEA_1',
      kind: 'proportion',
      numerator: 600,
      denominator: 800,
      performanceRate: 0.75,
    })

    expect(parsed.iaSectionPresent).toBe(true)
    expect(parsed.iaReportingPeriod).toEqual({ low: '20260101', high: '20260430' })
    expect(parsed.iaMeasures.map((m) => [m.measureId, m.valueBool])).toEqual([
      ['IA_EPA_3', true],
      ['IA_CC_10', true],
    ])
  })
})

describe('reportingDaysBetween', () => {
  it('counts inclusive calendar days, accepts timestamps, and rejects calendar rollovers', () => {
    expect(reportingDaysBetween({ low: '20260101', high: '20260630' })).toBe(181)
    expect(reportingDaysBetween({ low: '20260101000000', high: '20260630235959' })).toBe(181)
    expect(reportingDaysBetween({ low: '20260101', high: '20260430' })).toBe(120)
    expect(reportingDaysBetween({ low: '20260101', high: '20260101' })).toBe(1)
    expect(reportingDaysBetween({ low: '20260630', high: '20260101' })).toBeNull()
    expect(reportingDaysBetween({ low: '20260230', high: '20260630' })).toBeNull()
    expect(reportingDaysBetween({ low: '20260101', high: '20260431' })).toBeNull()
    expect(reportingDaysBetween(undefined)).toBeNull()
  })
})

describe('scorePi', () => {
  it('scores complete-with-pi-ia.xml accurately (91.0 base + 5 bonus = 96.0, composite 81.7)', () => {
    const parsed = parseQrda(sampleXml('complete-with-pi-ia.xml'))
    const result = scorePi(parsed.piMeasures, piIaData, {
      sectionPresent: parsed.piSectionPresent,
      reportingPeriod: parsed.piReportingPeriod,
    })

    expect(result.sectionPresent).toBe(true)
    expect(result.rawEarnedPoints).toBe(91)
    expect(result.bonusPoints).toBe(5)
    expect(result.effectiveScore).toBe(96)
    expect(result.zeroScoreRisk).toBe(false)
    expect(result.excludedIds).toEqual(['PI_EP_2'])
    expect(result.missingRequiredIds).toEqual([])
    expect(result.failedRequiredIds).toEqual([])
    expect(result.hiePathway).toBe('option-b')
    expect(result.hasHieConflict).toBe(false)
    expect(result.reportingDays).toBe(181)
    expect(result.meetsMinDays).toBe(true)
    expect(result.items.find((i) => i.measureId === 'PI_EP_1')).toMatchObject({
      maxPoints: 20,
      earnedPoints: 17,
    })
    expect(result.items.find((i) => i.measureId === 'PI_PHCDRR_1_PROD')).toMatchObject({
      maxPoints: 12.5,
      earnedPoints: 12.5,
    })

    const ia = scoreIa(parsed.iaMeasures, piIaData, {
      sectionPresent: parsed.iaSectionPresent,
      reportingPeriod: parsed.iaReportingPeriod,
    })
    const composite = simulate(
      parsed.measures.map((m) => ({
        eMeasureUuid: m.eMeasureUuid,
        populations: m.populations,
        ambiguous: m.ambiguous,
      })),
      cmsData,
      {},
      {
        piScore: result.effectiveScore,
        iaScore: ia.score,
        costScore: 70,
        piSubmitted: true,
      },
    )
    expect(composite.score.compositeScore).toBe(81.7)
  })

  it('distinguishes raw earned points from effective score 0 when a mandatory attestation is missing or false', () => {
    const missingSafer = completePiSet().filter((m) => m.measureId !== 'PI_PPHI_2')
    const missingRes = scorePi(missingSafer, piIaData)
    expect(missingRes.rawEarnedPoints).toBe(92.5)
    expect(missingRes.bonusPoints).toBe(5)
    expect(missingRes.effectiveScore).toBe(0)
    expect(missingRes.zeroScoreRisk).toBe(true)
    expect(missingRes.missingRequiredIds).toEqual(['PI_PPHI_2'])

    const falseSra = completePiSet().map((m) => (m.measureId === 'PI_PPHI_1' ? piBool('PI_PPHI_1', false) : m))
    const falseRes = scorePi(falseSra, piIaData)
    expect(falseRes.rawEarnedPoints).toBe(92.5)
    expect(falseRes.effectiveScore).toBe(0)
    expect(falseRes.zeroScoreRisk).toBe(true)
    expect(falseRes.failedRequiredIds).toEqual(['PI_PPHI_1'])
  })

  it('handles proportion denominator=0, numerator=0, negative numerator, and numerator>denominator safely', () => {
    const zeroDenom = completePiSet().map((m) => (m.measureId === 'PI_EP_1' ? piProp('PI_EP_1', 0, 0) : m))
    const z = scorePi(zeroDenom, piIaData)
    expect(z.items.find((i) => i.measureId === 'PI_EP_1')).toMatchObject({
      status: 'zero-denominator',
      earnedPoints: 0,
      ratePercent: null,
    })
    expect(z.zeroScoreRisk).toBe(true)
    expect(z.effectiveScore).toBe(0)
    expect(z.failedRequiredIds).toEqual(['PI_EP_1'])

    const zeroNumer = completePiSet().map((m) => (m.measureId === 'PI_EP_1' ? piProp('PI_EP_1', 0, 200) : m))
    const zn = scorePi(zeroNumer, piIaData)
    expect(zn.zeroScoreRisk).toBe(true)
    expect(zn.effectiveScore).toBe(0)
    expect(zn.failedRequiredIds).toEqual(['PI_EP_1'])

    const negNumer = completePiSet().map((m) => (m.measureId === 'PI_EP_1' ? piProp('PI_EP_1', -5, 200) : m))
    const nn = scorePi(negNumer, piIaData)
    expect(nn.zeroScoreRisk).toBe(true)
    expect(nn.effectiveScore).toBe(0)
    expect(nn.items.find((i) => i.measureId === 'PI_EP_1')?.earnedPoints).toBe(0)

    const peaZero = completePiSet().map((m) => (m.measureId === 'PI_PEA_1' ? piProp('PI_PEA_1', 0, 100) : m))
    const pz = scorePi(peaZero, piIaData)
    expect(pz.zeroScoreRisk).toBe(true)
    expect(pz.effectiveScore).toBe(0)
    expect(pz.failedRequiredIds).toEqual(['PI_PEA_1'])

    const over = completePiSet().map((m) => (m.measureId === 'PI_EP_1' ? piProp('PI_EP_1', 250, 200) : m))
    const o = scorePi(over, piIaData)
    expect(o.effectiveScore).toBe(0)
    expect(o.items.find((i) => i.measureId === 'PI_EP_1')).toMatchObject({
      status: 'missing-value',
      earnedPoints: 0,
      ratePercent: null,
    })
  })

  it('attributes Public Health objective points to _PROD rows (preferring bare, then _PROD, then _PRE)', () => {
    const prodSet = [
      ...completePiSet().filter((m) => m.measureId !== 'PI_PHCDRR_1_PROD' && m.measureId !== 'PI_PHCDRR_3'),
      piBool('PI_PHCDRR_1_PRE', true),
      piBool('PI_PHCDRR_1_PROD', true),
      piBool('PI_PHCDRR_3_PROD', true),
    ]
    const result = scorePi(prodSet, piIaData)
    expect(result.zeroScoreRisk).toBe(false)
    expect(result.rawEarnedPoints).toBe(92.5)
    expect(result.effectiveScore).toBe(97.5)
    expect(result.items.find((i) => i.measureId === 'PI_PHCDRR_1_PROD')).toMatchObject({
      maxPoints: 12.5,
      earnedPoints: 12.5,
    })
    expect(result.items.find((i) => i.measureId === 'PI_PHCDRR_1_PRE')).toMatchObject({
      maxPoints: 0,
      earnedPoints: 0,
    })
    expect(result.items.find((i) => i.measureId === 'PI_PHCDRR_3_PROD')).toMatchObject({
      maxPoints: 12.5,
      earnedPoints: 12.5,
    })
    const sumDisplayed = result.items.reduce((sum, i) => sum + i.earnedPoints, 0)
    expect(sumDisplayed).toBe(result.rawEarnedPoints + result.bonusPoints)
  })

  it('does not double-count mutually exclusive HIE pathways and humanizes notes', () => {
    const conflicted = [
      ...completePiSet(),
      piProp('PI_HIE_1', 100, 100),
      piProp('PI_HIE_4', 100, 100),
      piBool('PI_HIE_6', true),
    ]
    const result = scorePi(conflicted, piIaData)

    expect(result.hasHieConflict).toBe(true)
    expect(result.hiePathway).toBe('option-c')
    expect(result.rawEarnedPoints).toBe(92.5)
    expect(result.items.find((i) => i.measureId === 'PI_HIE_1')?.status).toBe('not-selected-pathway')
    expect(result.items.find((i) => i.measureId === 'PI_HIE_5')?.status).toBe('not-selected-pathway')
    expect(result.items.find((i) => i.measureId === 'PI_HIE_6')?.earnedPoints).toBe(30)
    expect(result.items.find((i) => i.measureId === 'PI_HIE_1')?.note).toContain('TEFCA')
    expect(result.notes.join(' ')).not.toMatch(/option-[abc]/i)
  })

  it('caps PI bonus points at 5 across multiple bonus measures', () => {
    const withThreeBonus = [
      ...completePiSet(),
      piBool('PI_PHCDRR_2', true),
      piBool('PI_PHCDRR_5', true),
    ]
    const result = scorePi(withThreeBonus, piIaData)
    expect(result.bonusPoints).toBe(5)
    expect(result.items.filter((i) => i.status === 'bonus-earned')).toHaveLength(1)
    expect(result.items.filter((i) => i.status === 'bonus-capped')).toHaveLength(2)
  })

  it('redistributes excluded EP and Public Health weights', () => {
    const excluded = [
      piBool('PI_LVPP_1', true), // excludes PI_EP_1 (+10 to HIE -> 40)
      piBool('PI_EP_2_EX_1', true), // excludes PI_EP_2 (+10 to HIE -> 50)
      piBool('PI_HIE_5', true), // 50 / 50
      piProp('PI_PEA_1', 100, 100), // 25 + 25 = 50 / 50
      piBool('PI_PHCDRR_1_EX_1', true),
      piBool('PI_PHCDRR_3_EX_1', true),
      piBool('PI_PPHI_1', true),
      piBool('PI_PPHI_2', true),
      piBool('PI_INFBLO_1', true),
    ]
    const result = scorePi(excluded, piIaData)
    expect(result.zeroScoreRisk).toBe(false)
    expect(result.rawEarnedPoints).toBe(100)
    expect(result.effectiveScore).toBe(100)
    expect(result.excludedIds).toEqual(['PI_EP_1', 'PI_EP_2', 'PI_PHCDRR_1', 'PI_PHCDRR_3'])
  })

  it('tracks unknown PI measure IDs without crashing and uses plain phrasing', () => {
    const result = scorePi([...completePiSet(), piBool('PI_FAKE_99', true)], piIaData)
    expect(result.unknownIds).toEqual(['PI_FAKE_99'])
    expect(result.items.find((i) => i.measureId === 'PI_FAKE_99')?.note).toBe(
      'Measure ID is not in the CMS 2026 list.',
    )
  })
})

describe('scoreIa', () => {
  it('requires 2 activities for standard practices and 1 for small practices', () => {
    const one = [iaAct('IA_EPA_3', true)]
    const standard = scoreIa(one, piIaData, { smallPractice: false })
    expect(standard).toMatchObject({ attestedCount: 1, requiredCount: 2, score: 50, meetsRequirement: false })

    const small = scoreIa(one, piIaData, { smallPractice: true })
    expect(small).toMatchObject({ attestedCount: 1, requiredCount: 1, score: 100, meetsRequirement: true })
  })

  it('blocks duplicate activity IDs and ignores unknown or N activities', () => {
    const result = scoreIa(
      [iaAct('IA_EPA_3', true), iaAct('IA_EPA_3', true), iaAct('IA_CC_10', false), iaAct('IA_FAKE_1', true)],
      piIaData,
    )
    expect(result.attestedCount).toBe(1)
    expect(result.score).toBe(0)
    expect(result.unknownIds).toEqual(['IA_FAKE_1'])
    expect(result.evidenceStatus).toBe('blocked')

    const overridden = scoreIa([iaAct('IA_EPA_3', true), iaAct('IA_EPA_3', false)], piIaData)
    expect(overridden.attestedCount).toBe(0)
    expect(overridden.score).toBe(0)
  })
})

describe('validateQrda — PI, IA, and Outcome/HP checks', () => {
  it('flags evidence gaps in the full sample despite assumed completeness', () => {
    const parsed = parseQrda(sampleXml('complete-with-pi-ia.xml'))
    const findings = validateQrda(parsed, cmsData, { completenessPercent: 100, piIaData })
    const summary = summarizeFindings(findings)

    expect(summary.fail).toBe(0)
    expect(findings.filter(f => f.severity === 'warn').map(f => f.code)).toEqual(expect.arrayContaining(['COMPLETENESS_UNVERIFIED', 'QUALITY_SUFFICIENCY_UNVERIFIED', 'PI_ENGAGEMENT_LEVEL']))
    expect(findings.some((f) => f.code === 'QUALITY_OUTCOME_OR_HP_PRESENT' && f.severity === 'pass')).toBe(true)
    expect(findings.some((f) => f.code === 'PI_SECTION_PRESENT' && f.severity === 'pass')).toBe(true)
    expect(findings.some((f) => f.code === 'PI_REPORTING_PERIOD' && f.severity === 'pass')).toBe(true)
    expect(findings.some((f) => f.code === 'IA_SECTION_PRESENT' && f.severity === 'pass')).toBe(true)
    expect(findings.some((f) => f.code === 'IA_REPORTING_PERIOD' && f.severity === 'pass')).toBe(true)
    expect(findings.some((f) => f.code === 'IA_ACTIVITY_COUNT' && f.severity === 'pass')).toBe(true)
  })

  it('emits no PI or IA findings for Quality-only files', () => {
    const parsed = parseQrda(sampleXml('at-risk-primary-care.xml'))
    const findings = validateQrda(parsed, cmsData, { completenessPercent: 100, piIaData })
    expect(findings.some((f) => f.code.startsWith('PI_') || f.code.startsWith('IA_'))).toBe(false)
  })

  it('warns on short PI/IA periods, unknown IDs, missing required PI items, and missing Outcome/HP', () => {
    const parsed = parseQrda(sampleXml('complete-with-pi-ia.xml'))
    const mutated = {
      ...parsed,
      ehrCertificationId: null,
      measures: parsed.measures.filter((m) => cmsData.measures[m.eMeasureUuid]?.measureType === 'process' && !cmsData.measures[m.eMeasureUuid]?.isHighPriority),
      piReportingPeriod: { low: '20260101', high: '20260331' },
      piMeasures: [...parsed.piMeasures.filter((m) => m.measureId !== 'PI_PPHI_2'), piBool('PI_UNKNOWN_1', true)],
      iaReportingPeriod: { low: '20260101', high: '20260201' },
      iaMeasures: [iaAct('IA_EPA_3', true), iaAct('IA_UNKNOWN_1', true)],
    }

    const findings = validateQrda(mutated, cmsData, { completenessPercent: 100, piIaData })
    expect(findings.some((f) => f.code === 'QUALITY_OUTCOME_OR_HP_PRESENT' && f.severity === 'warn')).toBe(true)
    expect(findings.some((f) => f.code === 'PI_CEHRT_ID_MISSING' && f.severity === 'fail')).toBe(true)
    expect(findings.some((f) => f.code === 'PI_REPORTING_PERIOD' && f.severity === 'fail')).toBe(true)
    expect(findings.some((f) => f.code === 'PI_UNKNOWN_MEASURE' && f.severity === 'warn')).toBe(true)
    expect(findings.some((f) => f.code === 'PI_REQUIRED_MEASURE_MISSING' && f.severity === 'warn')).toBe(true)
    expect(findings.some((f) => f.code === 'IA_REPORTING_PERIOD' && f.severity === 'fail')).toBe(true)
    expect(findings.some((f) => f.code === 'IA_UNKNOWN_MEASURE' && f.severity === 'warn')).toBe(true)
    expect(findings.some((f) => f.code === 'IA_ACTIVITY_COUNT' && f.severity === 'warn')).toBe(true)
  })

  it('fails on PI_HIE_CONFLICT and warns on non-canonical PI/IA Y/N values', () => {
    const parsed = parseQrda(sampleXml('complete-with-pi-ia.xml'))
    const mutated = {
      ...parsed,
      piMeasures: [
        ...parsed.piMeasures.map((m) =>
          m.measureId === 'PI_EP_2_EX_1' ? { ...m, rawValue: 'y' } : m,
        ),
        piBool('PI_HIE_6', true),
      ],
      iaMeasures: parsed.iaMeasures.map((m) =>
        m.measureId === 'IA_EPA_3' ? { ...m, rawValue: 'TRUE' } : m,
      ),
    }

    const findings = validateQrda(mutated, cmsData, { completenessPercent: 100, piIaData })
    expect(findings.some((f) => f.code === 'PI_HIE_CONFLICT' && f.severity === 'fail')).toBe(true)
    expect(
      findings.some(
        (f) => f.code === 'PI_NON_CANONICAL_VALUE' && f.severity === 'warn' && f.measureId === 'PI_EP_2_EX_1',
      ),
    ).toBe(true)
    expect(
      findings.some(
        (f) => f.code === 'IA_NON_CANONICAL_VALUE' && f.severity === 'warn' && f.measureId === 'IA_EPA_3',
      ),
    ).toBe(true)
  })
})

describe('Active Engagement helpers & pure PI/IA what-if engine', () => {
  it('detects Active Engagement Level 1 (_PRE), Level 2 (_PROD), and bare IDs', () => {
    expect(activeEngagementLevelFor('PI_PHCDRR_1_PRE')).toBe('level-1')
    expect(activeEngagementLevelFor('PI_PHCDRR_1_PROD')).toBe('level-2')
    expect(activeEngagementLevelFor('PI_PHCDRR_1')).toBeNull()
    expect(activeEngagementLevelFor('PI_EP_1')).toBeNull()

    expect(piExclusionIdFor('PI_EP_1')).toBe('PI_LVPP_1')
    expect(piExclusionIdFor('PI_EP_2')).toBe('PI_EP_2_EX_1')
    expect(piExclusionIdFor('PI_PHCDRR_1_PROD')).toBe('PI_PHCDRR_1_EX_1')
    expect(piExclusionIdFor('PI_PHCDRR_3_PRE')).toBe('PI_PHCDRR_3_EX_1')
    expect(piExclusionIdFor('PI_PEA_1')).toBeNull()
  })

  it('toggles mandatory SRA Y -> N to trigger zeroScoreRisk without mutating input arrays', () => {
    const parsed = parseQrda(sampleXml('complete-with-pi-ia.xml'))
    const snapshot = structuredClone(parsed.piMeasures)

    const applied = applyPiWhatIf(parsed.piMeasures, {
      attestations: { PI_PPHI_1: false },
      exclusions: {},
    })

    expect(applied.hasChanges).toBe(true)
    expect(applied.simulatedIds).toEqual(['PI_PPHI_1'])
    expect(parsed.piMeasures).toEqual(snapshot)

    const scored = scorePi(applied.measures, piIaData, {
      sectionPresent: true,
      reportingPeriod: parsed.piReportingPeriod,
    })
    expect(scored.zeroScoreRisk).toBe(true)
    expect(scored.effectiveScore).toBe(0)
    expect(scored.failedRequiredIds).toEqual(['PI_PPHI_1'])
  })

  it('removes exclusion redistribution when PI_EP_2_EX_1 is toggled Y -> N and scores 97.5 once PI_EP_2 is attested', () => {
    const parsed = parseQrda(sampleXml('complete-with-pi-ia.xml'))
    const removedExcl = applyPiWhatIf(parsed.piMeasures, {
      attestations: {},
      exclusions: { PI_EP_2_EX_1: false },
    })

    expect(removedExcl.hasChanges).toBe(true)
    expect(removedExcl.simulatedIds).toEqual(['PI_EP_2_EX_1'])
    const withoutEp2 = scorePi(removedExcl.measures, piIaData, {
      sectionPresent: true,
      reportingPeriod: parsed.piReportingPeriod,
    })
    expect(withoutEp2.excludedIds).toEqual([])
    expect(withoutEp2.items.find((i) => i.measureId === 'PI_EP_1')).toMatchObject({
      maxPoints: 10,
      earnedPoints: 8.5,
    })
    expect(withoutEp2.missingRequiredIds).toEqual(['PI_EP_2'])
    expect(withoutEp2.zeroScoreRisk).toBe(true)

    const withEp2 = applyPiWhatIf(parsed.piMeasures, {
      attestations: { PI_EP_2: true },
      exclusions: { PI_EP_2_EX_1: false },
    })
    const rescored = scorePi(withEp2.measures, piIaData, {
      sectionPresent: true,
      reportingPeriod: parsed.piReportingPeriod,
    })
    expect(rescored.zeroScoreRisk).toBe(false)
    expect(rescored.effectiveScore).toBe(97.5)
  })

  it('adds missing mandatory gate PI_PPHI_1=true to clear zeroScoreRisk and ignores no-op overrides', () => {
    const missingGate = completePiSet().filter((m) => m.measureId !== 'PI_PPHI_1')
    const baseScore = scorePi(missingGate, piIaData)
    expect(baseScore.zeroScoreRisk).toBe(true)
    expect(baseScore.effectiveScore).toBe(0)

    const fixed = applyPiWhatIf(missingGate, {
      attestations: { PI_PPHI_1: true },
      exclusions: { PI_LVPP_1: false }, // missing exclusion set false should not append
    })
    expect(fixed.hasChanges).toBe(true)
    expect(fixed.simulatedIds).toEqual(['PI_PPHI_1'])
    expect(fixed.measures.some((m) => m.measureId === 'PI_LVPP_1')).toBe(false)

    const fixedScore = scorePi(fixed.measures, piIaData)
    expect(fixedScore.zeroScoreRisk).toBe(false)
    expect(fixedScore.effectiveScore).toBe(97.5)

    const noop = applyPiWhatIf(completePiSet(), {
      attestations: { PI_PPHI_1: true },
      exclusions: {},
    })
    expect(noop.hasChanges).toBe(false)
    expect(noop.simulatedIds).toEqual([])
  })

  it('toggles IA activities without mutation and supports extraAttestedCount without inventing CMS IDs', () => {
    const base = [iaAct('IA_EPA_3', true), iaAct('IA_CC_10', false)]
    const snapshot = structuredClone(base)

    const toggled = applyIaWhatIf(base, {
      activities: { IA_EPA_3: false },
      extraSimulatedCount: 0,
    })
    expect(base).toEqual(snapshot)
    expect(toggled.hasChanges).toBe(true)
    expect(toggled.simulatedIds).toEqual(['IA_EPA_3'])
    expect(scoreIa(toggled.measures, piIaData).score).toBe(0)

    const withOneExtra = applyIaWhatIf(base, {
      activities: {},
      extraSimulatedCount: 1,
    })
    expect(withOneExtra.measures).toHaveLength(2)
    expect(withOneExtra.extraCount).toBe(1)
    const oneRes = scoreIa(withOneExtra.measures, piIaData, {
      extraAttestedCount: withOneExtra.extraCount,
    })
    expect(oneRes.attestedCount).toBe(2)
    expect(oneRes.score).toBe(100)
    expect(oneRes.items).toHaveLength(2)
    expect(oneRes.notes.some((n) => n.includes('extra simulated activity'))).toBe(true)

    const withTwoExtra = scoreIa([iaAct('IA_EPA_3', false)], piIaData, {
      extraAttestedCount: 3,
    })
    expect(withTwoExtra.attestedCount).toBe(3)
    expect(withTwoExtra.score).toBe(100)
    expect(withTwoExtra.items).toHaveLength(1)
    expect(withTwoExtra.notes.some((n) => n.includes('3 extra simulated activities'))).toBe(true)
  })
})


describe('2026 CMS PI update', () => {
  it('accepts yes or no for electronic case reporting, but not omission or a missing value', () => {
    const base = completePiSet().filter((m) => m.measureId !== 'PI_PHCDRR_3')
    const yes = scorePi([...base, piBool('PI_PHCDRR_3', true)], piIaData)
    const no = scorePi([...base, piBool('PI_PHCDRR_3', false)], piIaData)
    expect(no.effectiveScore).toBe(yes.effectiveScore)
    expect(no.items.reduce((sum, item) => sum + item.earnedPoints, 0)).toBe(no.rawEarnedPoints + no.bonusPoints)
    expect(scorePi(base, piIaData).missingRequiredIds).toContain('PI_PHCDRR_3')
    expect(scorePi([...base, piBool('PI_PHCDRR_3', null)], piIaData).failedRequiredIds).toContain('PI_PHCDRR_3')
    expect(scorePi([...base, piBool('PI_PHCDRR_3_EX_1', true)], piIaData).missingRequiredIds).not.toContain('PI_PHCDRR_3')
  })

  it.each(['PI_ONCDIR_1', 'PI_ONCACB_1'])('blocks removed attestation %s regardless of value', (id) => {
    const parsed = parseQrda(sampleXml('complete-with-pi-ia.xml'))
    for (const value of [true, false, null]) {
      const findings = validateQrda({ ...parsed, piMeasures: [...parsed.piMeasures, piBool(id, value)] }, cmsData, { piIaData })
      expect(findings).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'PI_REMOVED_ATTESTATION', severity: 'fail', measureId: id })]))
    }
  })
})

describe('PI and IA evidence gates', () => {
  it('blocks known short and out-of-year windows, including leap-year boundaries', () => {
    const pi179 = { low: '20260101', high: '20260628' }
    const pi180 = { low: '20260101', high: '20260629' }
    expect(scorePi(completePiSet(), piIaData, { reportingPeriod: pi179 }).evidenceStatus).toBe('blocked')
    expect(scorePi(completePiSet(), piIaData, { reportingPeriod: pi179 }).effectiveScore).toBe(0)
    expect(scorePi(completePiSet(), piIaData, { reportingPeriod: pi180 }).evidenceStatus).toBe('provisional')
    expect(scorePi(completePiSet(), piIaData, { reportingPeriod: { low: '20250701', high: '20260630' } }).evidenceStatus).toBe('blocked')
    expect(reportingDaysBetween({ low: '20240228', high: '20240301' })).toBe(3)
    const activities = [iaAct('IA_EPA_3', true), iaAct('IA_EPA_4', true)]
    expect(scoreIa(activities, piIaData, { reportingPeriod: { low: '20260101', high: '20260330' } })).toMatchObject({ score: 0, meetsRequirement: false, evidenceStatus: 'blocked' })
    expect(scoreIa(activities, piIaData, { reportingPeriod: { low: '20260101', high: '20260331' } }).evidenceStatus).toBe('provisional')
  })

  it('distinguishes known missing certification from unknown and unverified evidence', () => {
    expect(scorePi(completePiSet(), piIaData, { ehrCertificationId: null })).toMatchObject({ effectiveScore: 0, evidenceStatus: 'blocked' })
    expect(scorePi(completePiSet(), piIaData).evidenceStatus).toBe('provisional')
    expect(scorePi(completePiSet(), piIaData, { ehrCertificationId: 'test' }).evidenceStatus).toBe('provisional')
  })
})

it('distinguishes engagement evidence from the electronic case reporting answer', () => {
  const bare = completePiSet().map(m => m.measureId === 'PI_PHCDRR_1_PROD' ? piBool('PI_PHCDRR_1', true) : m)
  expect(scorePi(bare, piIaData).failedRequiredIds).toContain('PI_PHCDRR_1')
  const answer = completePiSet().map(m => m.measureId === 'PI_PHCDRR_3' ? piBool('PI_PHCDRR_3', false) : m)
  expect(scorePi(answer, piIaData).items.find(m => m.measureId === 'PI_PHCDRR_3')?.status).toBe('reported-no')
})

it('uses the humanitarian activity window only for that activity and respects one-activity status', () => {
  const options = { oneActivityStatus: true, reportingPeriod: { low: '20260101', high: '20260301' } }
  expect(scoreIa([iaAct('IA_ERP_2', true)], piIaData, options)).toMatchObject({ score: 100, requiredCount: 1 })
  expect(scoreIa([iaAct('IA_CC_10', true)], piIaData, options).evidenceStatus).toBe('blocked')
})
