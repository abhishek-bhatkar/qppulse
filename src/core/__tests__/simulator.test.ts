import { minimumClosures } from '../optimizer'
import { describe, expect, it } from 'vitest'
import { parseQrda } from '../qrdaParser'
import { scoreIa, scorePi } from '../piIaScorer'
import { DEFAULT_WEIGHTS, SMALL_PRACTICE_WEIGHTS, type ScoringMeasureInput } from '../scorer'
import { applyClosures, rankRoi, simulate } from '../simulator'
import { cmsData, makeData, piIaData, sampleXml, UUID } from './fixtures'

function inputsForSample(fileName: string, raw?: string) {
  const parsed = parseQrda(raw ?? sampleXml(fileName))
  const inputs: ScoringMeasureInput[] = parsed.measures.map((m) => ({
    eMeasureUuid: m.eMeasureUuid,
    populations: m.populations,
    ambiguous: m.ambiguous,
  }))
  const keyByMeasureId = new Map<string, string>()
  parsed.measures.forEach((m, index) => {
    const record = cmsData.measures[m.eMeasureUuid]
    keyByMeasureId.set(record?.measureId ?? 'unknown', `${m.eMeasureUuid}#${index}`)
  })
  return { parsed, inputs, keyByMeasureId }
}

describe('fixed scenario baseline', () => {
  it('compares edited assumptions with the original score', () => {
    const { inputs } = inputsForSample('at-risk-primary-care.xml')
    const original = simulate(inputs, cmsData, {}, { costScore: 20 }).score
    const changed = simulate(inputs, cmsData, {}, { costScore: 80 }, original)
    expect(changed.baseline).toEqual(original)
    expect(changed.score.compositeScore).not.toBe(original.compositeScore)
    expect(changed.compositeDelta).toBeCloseTo(changed.score.compositeScore - original.compositeScore, 4)
  })
})

describe('applyClosures', () => {
  const record005 = cmsData.measures[UUID.m005]
  const record001 = cmsData.measures[UUID.m001]

  it('adds closures to the numerator of a direct measure without mutating input populations', () => {
    const populations = { DENOM: 50, NUMER: 36 }
    const result = applyClosures(populations, 4, record005)

    expect(record005.isInverse).toBe(false)
    expect(result.populations).toEqual({ DENOM: 50, NUMER: 40 })
    expect(result.applied).toBe(4)
    expect(result.requested).toBe(4)
    expect(result.maxClosures).toBe(14)
    expect(result.minClosures).toBe(-36)
    expect(populations).toEqual({ DENOM: 50, NUMER: 36 })
  })

  it('clamps closures to the eligible range [0, eligible] and reports what was applied', () => {
    const maxed = applyClosures({ DENOM: 50, NUMER: 36 }, 100, record005)
    expect(maxed.populations.NUMER).toBe(50)
    expect(maxed.applied).toBe(14)
    expect(maxed.requested).toBe(100)

    const zeroed = applyClosures({ DENOM: 50, NUMER: 36 }, -100, record005)
    expect(zeroed.populations.NUMER).toBe(0)
    expect(zeroed.applied).toBe(-36)
    expect(zeroed.requested).toBe(-100)

    const fractional = applyClosures({ DENOM: 50, NUMER: 36 }, 2.9, record005)
    expect(fractional.applied).toBe(2)
    expect(fractional.populations.NUMER).toBe(38)

    const notFinite = applyClosures({ DENOM: 50, NUMER: 36 }, Number.NaN, record005)
    expect(notFinite.applied).toBe(0)
    expect(notFinite.populations.NUMER).toBe(36)
  })

  it('subtracts closures from the numerator of an inverse measure', () => {
    const result = applyClosures({ DENOM: 20, NUMER: 20 }, 5, record001)

    expect(record001.isInverse).toBe(true)
    expect(result.populations).toEqual({ DENOM: 20, NUMER: 15 })
    expect(result.applied).toBe(5)
    expect(result.maxClosures).toBe(20)
    expect(result.minClosures).toBe(0)

    const maxed = applyClosures({ DENOM: 20, NUMER: 20 }, 999, record001)
    expect(maxed.populations.NUMER).toBe(0)
    expect(maxed.applied).toBe(20)

    // Reverse direction: negative closures undo the inverse improvement.
    const undone = applyClosures({ DENOM: 20, NUMER: 10 }, -4, record001)
    expect(undone.populations.NUMER).toBe(14)
    expect(undone.applied).toBe(-4)
    expect(undone.minClosures).toBe(-10)
  })

  it('respects exclusions and exceptions in the eligible ceiling', () => {
    const result = applyClosures({ DENOM: 50, DENEX: 5, DENEXCEP: 2, NUMER: 30 }, 99, record005)

    expect(result.maxClosures).toBe(13)
    expect(result.applied).toBe(13)
    expect(result.populations).toEqual({ DENOM: 50, DENEX: 5, DENEXCEP: 2, NUMER: 43 })
  })

  it('treats a missing record as a direct measure', () => {
    const result = applyClosures({ DENOM: 10, NUMER: 4 }, 3, undefined)
    expect(result.populations.NUMER).toBe(7)
    expect(result.applied).toBe(3)
  })

  it('returns unchanged populations when the eligible denominator is zero or less, or NUMER is missing', () => {
    const zero = applyClosures({ DENOM: 20, DENEX: 20, NUMER: 0 }, 5, record005)
    expect(zero.applied).toBe(0)
    expect(zero.maxClosures).toBe(0)
    expect(zero.populations).toEqual({ DENOM: 20, DENEX: 20, NUMER: 0 })

    const negative = applyClosures({ DENOM: 10, DENEX: 12, NUMER: 0 }, 5, record005)
    expect(negative.applied).toBe(0)
    expect(negative.maxClosures).toBe(0)

    const missing = applyClosures({ DENOM: 50 }, 5, record005)
    expect(missing.applied).toBe(0)
    expect(missing.populations).toEqual({ DENOM: 50 })
  })

  it('preserves invalid source counts and refuses to simulate them', () => {
    const over = applyClosures({ DENOM: 20, NUMER: 35 }, 5, record005)
    expect(over.populations.NUMER).toBe(35)
    expect(over.applied).toBe(0)
    expect(over.maxClosures).toBe(0)

    const under = applyClosures({ DENOM: 20, NUMER: -4 }, 5, record005)
    expect(under.populations.NUMER).toBe(-4)
    expect(under.applied).toBe(0)
    expect(under.maxClosures).toBe(0)
    expect(under.minClosures).toBe(0)
  })
})

describe('simulate — at-risk primary care sample', () => {
  const { inputs, keyByMeasureId } = inputsForSample('at-risk-primary-care.xml')

  it('reproduces the 71.7 baseline with the expected top six', () => {
    const sim = simulate(inputs, cmsData, {})

    expect(sim.score.compositeScore).toBeCloseTo(71.7, 6)
    expect(sim.score.qualityRawPoints).toBeCloseTo(43.4, 6)
    expect(sim.score.paymentAdjustmentPercent).toBeCloseTo(-0.528, 4)
    expect(sim.score.aboveThreshold).toBe(false)
    expect(sim.baseline.compositeScore).toBeCloseTo(71.7, 6)
    expect(sim.compositeDelta).toBe(0)
    expect(sim.topSixChanged).toBe(false)
    expect(sim.enteredTopSix).toEqual([])
    expect(sim.leftTopSix).toEqual([])

    const topSixByRank = sim.score.measureScores
      .filter((m) => m.inTopSix)
      .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
      .map((m) => m.measureId)
    expect(topSixByRank).toEqual(['236', '005', '374', '134', '130', '001'])

    const byId = new Map(sim.measures.map((m) => [m.measureId, m]))
    expect(byId.get('377')).toMatchObject({ points: 1, inTopSix: false, rank: 7, appliedClosures: 0, maxClosures: 20 })
    expect(byId.get('130')).toMatchObject({ points: 7, isCapped: true, cappedByToppedOut: true, maxClosures: 0 })
    expect(byId.get('001')).toMatchObject({ points: 1, isInverse: true, maxClosures: 20 })
    expect(byId.get('005')?.maxClosures).toBe(4)
    expect(byId.get('134')?.maxClosures).toBe(15)
    expect(byId.get('236')?.maxClosures).toBe(10)
    expect(byId.get('374')?.maxClosures).toBe(11)
    for (const m of sim.measures) expect(m.appliedClosures).toBe(0)
  })

  it('crosses the 75 cliff with one closure on measure 377 (71.7 -> 75.3) and swaps it into the top six', () => {
    const key377 = keyByMeasureId.get('377')!
    const key001 = keyByMeasureId.get('001')!
    const sim = simulate(inputs, cmsData, { [key377]: 1 })

    expect(sim.score.compositeScore).toBeCloseTo(75.3, 6)
    expect(sim.compositeDelta).toBeCloseTo(3.6, 6)
    expect(sim.score.aboveThreshold).toBe(true)
    expect(sim.baseline.aboveThreshold).toBe(false)
    expect(sim.baseline.compositeScore).toBeCloseTo(71.7, 6)
    expect(sim.score.qualityRawPoints).toBeCloseTo(50.6, 6)
    expect(sim.score.qualityCategoryScore).toBeCloseTo((50.6 / 60) * 100, 3)
    expect(sim.score.paymentAdjustmentPercent).toBeNull()

    expect(sim.topSixChanged).toBe(true)
    expect(sim.enteredTopSix).toEqual([key377])
    expect(sim.leftTopSix).toEqual([key001])

    const m377 = sim.measures.find((m) => m.scoreKey === key377)!
    expect(m377).toMatchObject({
      appliedClosures: 1,
      ratePercent: 5,
      numerator: 1,
      eligible: 20,
      points: 8.2,
      inTopSix: true,
      rank: 5,
    })
    expect(m377.basePopulations.NUMER).toBe(0)
    expect(m377.populations.NUMER).toBe(1)

    const m001 = sim.measures.find((m) => m.scoreKey === key001)!
    expect(m001.inTopSix).toBe(false)
    expect(m001.rank).toBe(7)
    expect(m001.points).toBe(1)
  })

  it('reaches 76.0 after two closures and keeps the same top-six swap', () => {
    const key377 = keyByMeasureId.get('377')!
    const sim = simulate(inputs, cmsData, { [key377]: 2 })

    expect(sim.score.compositeScore).toBeCloseTo(76.0, 6)
    expect(sim.compositeDelta).toBeCloseTo(4.3, 6)
    expect(sim.score.qualityRawPoints).toBeCloseTo(52.0, 6)
    expect(sim.enteredTopSix).toEqual([key377])
    expect(sim.leftTopSix).toEqual([keyByMeasureId.get('001')!])
    const m377 = sim.measures.find((m) => m.scoreKey === key377)!
    expect(m377.ratePercent).toBe(10)
    expect(m377.points).toBe(9.6)
    expect(m377.appliedClosures).toBe(2)
  })

  it('clamps over-large adjustments to the maximum available closures', () => {
    const key377 = keyByMeasureId.get('377')!
    const maxed = simulate(inputs, cmsData, { [key377]: 999 })
    const atCap = simulate(inputs, cmsData, { [key377]: 20 })

    expect(maxed.score).toEqual(atCap.score)
    const m377 = maxed.measures.find((m) => m.scoreKey === key377)!
    expect(m377.appliedClosures).toBe(20)
    expect(m377.requestedClosures).toBe(999)
    expect(m377.ratePercent).toBe(100)
    expect(m377.points).toBe(10)
    expect(maxed.score.qualityRawPoints).toBeCloseTo(52.4, 6)
    expect(maxed.score.compositeScore).toBeCloseTo(76.2, 6)
  })

  it('supports negative adjustments that remove closures and lower the score', () => {
    const key005 = keyByMeasureId.get('005')!
    const sim = simulate(inputs, cmsData, { [key005]: -4 })

    const m005 = sim.measures.find((m) => m.scoreKey === key005)!
    expect(m005.appliedClosures).toBe(-4)
    expect(m005.populations.NUMER).toBe(32)
    expect(m005.ratePercent).toBe(80)
    expect(m005.points).toBe(5.1)
    expect(sim.score.compositeScore).toBeLessThan(71.7)
    expect(sim.baseline.compositeScore).toBeCloseTo(71.7, 6)
  })

  it('recomputes the top six when multiple measures change', () => {
    const key377 = keyByMeasureId.get('377')!
    const key001 = keyByMeasureId.get('001')!
    // Fully close inverse measure 001 (20 -> 0 numerator, 10 points) and lift 377 above 7.0.
    const sim = simulate(inputs, cmsData, { [key377]: 1, [key001]: 20 })

    expect(sim.score.aboveThreshold).toBe(true)
    const topSix = sim.score.measureScores
      .filter((m) => m.inTopSix)
      .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
      .map((m) => m.measureId)
    // 001 is back in the top six; 134 and 377 tie at 8.2 points, so measureId order puts 134 at rank 5.
    expect(topSix).toEqual(['001', '236', '005', '374', '134', '377'])
    expect(sim.enteredTopSix).toEqual(expect.arrayContaining([key377]))
    expect(sim.leftTopSix).toEqual(expect.arrayContaining([keyByMeasureId.get('130')!]))
    expect(sim.topSixChanged).toBe(true)
    expect(sim.score.qualityRawPoints).toBeCloseTo(10 + 8.2 + 9.2 + 9.1 + 8.9 + 8.2, 6)
  })

  it('does not mutate inputs or adjustments and is deterministic', () => {
    const key377 = keyByMeasureId.get('377')!
    const inputsBefore = structuredClone(inputs)
    const adjustments = { [key377]: 1 }
    const adjustmentsBefore = { ...adjustments }

    const first = simulate(inputs, cmsData, adjustments)
    const second = simulate(inputs, cmsData, adjustments)

    expect(first).toEqual(second)
    expect(inputs).toEqual(inputsBefore)
    expect(adjustments).toEqual(adjustmentsBefore)
  })

  it('falls back to the 3-point floor for every scored measure when completeness is below 75% and small practice is on', () => {
    const standard = simulate(inputs, cmsData, {}, { completenessPercent: 70 })
    expect(standard.score.compositeScore).toBe(50)
    expect(standard.score.qualityRawPoints).toBe(0)
    expect(standard.measures.every((m) => m.status === 'incomplete-data' && m.points === 0)).toBe(true)

    const small = simulate(inputs, cmsData, {}, { completenessPercent: 70, smallPractice: true })
    expect(small.measures.every((m) => m.status === 'incomplete-data' && m.points === 3)).toBe(true)
    expect(small.score.qualityRawPoints).toBe(18)
    expect(small.score.smallPracticeBonus).toBe(6)
    expect(small.score.qualityTotalWithBonus).toBe(24)
    expect(small.score.qualityCategoryScore).toBe(40)
    expect(small.score.weightsUsed).toEqual(SMALL_PRACTICE_WEIGHTS)
    expect(small.score.piReweighted).toBe(true)
    // (18 + 6) / 60 * 100 = 40; 40*0.4 + 80*0 + 60*0.3 + 70*0.3 = 16 + 0 + 18 + 21 = 55
    expect(small.score.compositeScore).toBeCloseTo(55, 6)
  })

  it('passes scenario weights through to the composite', () => {
    const costOnly = simulate(inputs, cmsData, {}, { weights: { quality: 0, pi: 0, ia: 0, cost: 100 } })
    expect(costOnly.score.weightsNormalized).toBe(false)
    expect(costOnly.score.compositeScore).toBeCloseTo(70, 6)

    const qualityOnly = simulate(inputs, cmsData, {}, { weights: { quality: 100, pi: 0, ia: 0, cost: 0 } })
    expect(qualityOnly.score.compositeScore).toBeCloseTo((43.4 / 60) * 100, 4)
  })
})

describe('simulate — high performer and submission blockers samples', () => {
  it('reproduces the 80.0 high-performer baseline with a full 60 quality points', () => {
    const { inputs, keyByMeasureId } = inputsForSample('high-performer.xml')
    const sim = simulate(inputs, cmsData, {})

    expect(sim.score.compositeScore).toBeCloseTo(80.0, 6)
    expect(sim.score.qualityRawPoints).toBe(60)
    expect(sim.score.qualityCategoryScore).toBe(100)
    expect(sim.score.aboveThreshold).toBe(true)
    expect(sim.score.paymentAdjustmentPercent).toBeNull()

    const topSix = sim.score.measureScores
      .filter((m) => m.inTopSix)
      .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
      .map((m) => m.measureId)
    expect(topSix).toEqual(['001', '005', '008', '236', '318', '374'])

    const byId = new Map(sim.measures.map((m) => [m.measureId, m]))
    expect(byId.get('130')).toMatchObject({ points: 7, inTopSix: false, rank: 8, isCapped: true })
    expect(byId.get('378')).toMatchObject({ points: 10, inTopSix: false, rank: 7, isInverse: true })
    expect(keyByMeasureId.size).toBe(8)
  })

  it('scores the submission blockers sample as-is and surfaces blocked measures', () => {
    const { inputs, keyByMeasureId } = inputsForSample('submission-blockers.xml')
    const sim = simulate(inputs, cmsData, {})

    expect(sim.score.compositeScore).toBeCloseTo(54.55, 6)
    expect(sim.score.qualityRawPoints).toBeCloseTo(9.1, 6)
    expect(sim.score.paymentAdjustmentPercent).toBeCloseTo(-3.272, 4)

    const byId = new Map(sim.measures.map((m) => [m.measureId ?? 'unknown', m]))
    expect(byId.get('134')).toMatchObject({ status: 'invalid-counts', points: 0, ratePercent: null, inTopSix: false })
    expect(byId.get('236')).toMatchObject({ status: 'below-case-minimum', points: 0 })
    expect(byId.get('236')?.ratePercent).toBeCloseTo(83.3333, 3)
    expect(byId.get('005')).toMatchObject({ status: 'scored', points: 9.1, inTopSix: true, rank: 1 })
    expect(byId.get('unknown')).toMatchObject({ status: 'unknown-measure', points: 0, inTopSix: false, rank: 4 })
    expect(sim.measures).toHaveLength(4)
    expect(keyByMeasureId.has('unknown')).toBe(true)
    expect(sim.score.qualityCategoryScore).toBeCloseTo((9.1 / 60) * 100, 3)
  })
})

describe('rankRoi', () => {
  it('ranks measure 377 first at baseline: one closure buys +3.6 composite points', () => {
    const { inputs, keyByMeasureId } = inputsForSample('at-risk-primary-care.xml')
    const roi = rankRoi(inputs, cmsData, {})
    const key377 = keyByMeasureId.get('377')!

    expect(roi.entries).toHaveLength(7)
    expect(roi.best).not.toBeNull()
    const best = roi.best!
    expect(best.scoreKey).toBe(key377)
    expect(best.measureId).toBe('377')
    expect(best.status).toBe('opportunity')
    expect(best.inTopSix).toBe(false)
    expect(best.basePoints).toBe(1)
    expect(best.maxPoints).toBe(10)
    expect(best.recommendedPoints).toBe(8.2)
    expect(best.closuresForHalfPoint).toBe(1)
    expect(best.closuresForOnePoint).toBe(1)
    expect(best.compositeDeltaAtHalfPoint).toBeCloseTo(3.6, 4)
    expect(best.compositeDeltaAtOnePoint).toBeCloseTo(3.6, 4)
    expect(best.compositePerClosure).toBeCloseTo(3.6, 4)
    expect(best.maxClosuresRemaining).toBe(20)
    expect(best.reason).toMatch(/Not currently in the top six/)
    expect(roi.bestReason).toBe('377: 1 closure(s) for +3.6 composite point(s).')
  })

  it('reports already-at-max, half-point, and one-point closure thresholds for each measure', () => {
    const { inputs, keyByMeasureId } = inputsForSample('at-risk-primary-care.xml')
    const roi = rankRoi(inputs, cmsData, {})
    const entry = (id: string) => roi.entries.find((e) => e.scoreKey === keyByMeasureId.get(id))!

    const capped = entry('130')
    expect(capped.status).toBe('already-at-max')
    expect(capped.basePoints).toBe(7)
    expect(capped.maxPoints).toBe(7)
    expect(capped.closuresForHalfPoint).toBeNull()
    expect(capped.closuresForOnePoint).toBeNull()
    expect(capped.reason).toMatch(/7\.0-point topped-out cap/)

    const m005 = entry('005')
    expect(m005.status).toBe('opportunity')
    expect(m005.closuresForHalfPoint).toBe(1)
    expect(m005.closuresForOnePoint).toBeNull()
    expect(m005.compositeDeltaAtHalfPoint).toBeCloseTo(0.35, 4)
    expect(m005.compositePerClosure).toBeCloseTo(0.35, 4)
    expect(m005.maxClosuresRemaining).toBe(4)

    const m134 = entry('134')
    expect(m134.closuresForHalfPoint).toBe(4)
    expect(m134.closuresForOnePoint).toBe(7)
    expect(m134.maxClosuresRemaining).toBe(15)
    expect(m134.compositePerClosure).toBeCloseTo(0.55 / 7, 4)

    const inverse = entry('001')
    expect(inverse.closuresForHalfPoint).toBe(1)
    expect(inverse.closuresForOnePoint).toBe(2)
    expect(inverse.compositeDeltaAtOnePoint).toBeCloseTo(0.6, 4)
  })

  it('drops a capped or maxed measure out of the opportunities after its closures are applied', () => {
    const { inputs, keyByMeasureId } = inputsForSample('at-risk-primary-care.xml')
    const key377 = keyByMeasureId.get('377')!
    const roi = rankRoi(inputs, cmsData, { [key377]: 1 })
    const entry377 = roi.entries.find((e) => e.scoreKey === key377)!
    const entry001 = roi.entries.find((e) => e.scoreKey === keyByMeasureId.get('001'))!

    // After one closure 377 is in the top six at 8.2 points; one more closure adds +0.7 composite.
    expect(entry377.basePoints).toBe(8.2)
    expect(entry377.inTopSix).toBe(true)
    expect(entry377.closuresForOnePoint).toBe(1)
    expect(entry377.compositeDeltaAtOnePoint).toBeCloseTo(0.7, 4)
    expect(roi.best?.scoreKey).toBe(key377)
    expect(roi.bestReason).toBe('377: 1 closure(s) for +0.7 composite point(s).')

    // 001 is outside the top six now, so closing it does not move the composite.
    expect(entry001.inTopSix).toBe(false)
    expect(entry001.compositeDeltaAtOnePoint).toBe(0)
    expect(entry001.compositePerClosure).toBeNull()
    expect(entry001.reason).toMatch(/Composite unchanged/)

    // With 377 fully closed it is at max and the best opportunity moves elsewhere.
    const full = rankRoi(inputs, cmsData, { [key377]: 20 })
    expect(full.entries.find((e) => e.scoreKey === key377)?.status).toBe('already-at-max')
    expect(full.best).not.toBeNull()
    expect(full.best?.scoreKey).not.toBe(key377)
    expect(full.best?.compositePerClosure ?? 0).toBeGreaterThan(0)
  })

  it('returns no opportunity for the high performer because every measure is already at max', () => {
    const { inputs } = inputsForSample('high-performer.xml')
    const roi = rankRoi(inputs, cmsData, {})

    expect(roi.best).toBeNull()
    expect(roi.bestReason).toBe('No remaining care-gap closure changes the composite score.')
    expect(roi.entries).toHaveLength(8)
    expect(roi.entries.every((e) => e.status === 'already-at-max')).toBe(true)
    expect(roi.entries.every((e) => e.compositePerClosure === null)).toBe(true)
    const capped = roi.entries.find((e) => e.measureId === '130')
    expect(capped?.reason).toBe('Already at the 7.0-point topped-out cap for this measure.')
  })

  it('classifies blocked measures in the submission blockers sample and still finds 005 as best', () => {
    const { inputs, keyByMeasureId } = inputsForSample('submission-blockers.xml')
    const roi = rankRoi(inputs, cmsData, {})
    const entry = (id: string) => roi.entries.find((e) => e.measureId === id || e.scoreKey === keyByMeasureId.get(id))!

    expect(entry('134').status).toBe('not-scoreable')
    expect(entry('236').status).toBe('below-case-minimum')
    expect(entry('236').maxClosuresRemaining).toBe(3)
    expect(entry('236').reason).toMatch(/below 20/)

    const unknown = roi.entries.find((e) => e.measureId === null)
    expect(unknown?.status).toBe('not-scoreable')
    expect(unknown?.reason).toMatch(/not in the CMS benchmark file/)

    const m005 = entry('005')
    expect(m005.status).toBe('opportunity')
    expect(m005.closuresForHalfPoint).toBe(1)
    expect(m005.closuresForOnePoint).toBeNull()
    expect(m005.compositeDeltaAtHalfPoint).toBeCloseTo(0.35, 4)

    expect(roi.best?.measureId).toBe('005')
    expect(roi.bestReason).toBe('005: 1 closure(s) for +0.35 composite point(s).')
  })

  it('marks a measure as cannot-reach-half-point when the remaining closures add less than 0.5 points', () => {
    const d100 = `00000000-0000-4000-8000-000000000100`
    const data = makeData([
      {
        measureId: '900',
        eMeasureUuid: d100,
        cmsId: 'CMS900v1',
        title: 'Synthetic near-max measure',
      },
    ])
    // Flat benchmark: p90 = 90 means rate 95 earns 10; use a custom ramp where 93 is just below p90.
    const custom = makeData([
      {
        measureId: '901',
        eMeasureUuid: '00000000-0000-4000-8000-000000000901',
        cmsId: 'CMS901v1',
        title: 'Synthetic capped ceiling measure',
        percentiles: {
          '1': 0,
          '10': 10,
          '20': 20,
          '30': 30,
          '40': 40,
          '50': 50,
          '60': 60,
          '70': 70,
          '80': 80,
          '90': 95,
          '99': 100,
        },
      },
    ])
    const inputs: ScoringMeasureInput[] = [
      { eMeasureUuid: '00000000-0000-4000-8000-000000000901', populations: { DENOM: 100, NUMER: 92 } },
    ]
    // rate 92 -> Decile 9 [80,95): 9 + 12/15 = 9.8; one or more closures up to 100 reach 10 (+0.2 max).
    const roi = rankRoi(inputs, custom, {})
    const entry = roi.entries[0]
    expect(entry.basePoints).toBe(9.8)
    expect(entry.maxPoints).toBe(10)
    expect(entry.closuresForHalfPoint).toBeNull()
    expect(entry.closuresForOnePoint).toBeNull()
    expect(entry.status).toBe('cannot-reach-one-point-half')
    expect(entry.compositePerClosure).toBeNull()
    expect(entry.reason).toMatch(/under 0\.5/)
    expect(roi.best).toBeNull()
    expect(roi.bestReason).toBe('No remaining care-gap closure changes the composite score.')
    expect(d100).toBeTruthy()
    expect(data.measures[d100]).toBeDefined()
  })

  it('returns no opportunity for a no-benchmark measure and marks it no-benchmark', () => {
    const uuid = '00000000-0000-4000-8000-000000000902'
    const data = makeData([{ measureId: '902', eMeasureUuid: uuid, cmsId: 'CMS902v1', percentiles: null }])
    const roi = rankRoi([{ eMeasureUuid: uuid, populations: { DENOM: 100, NUMER: 95 } }], data, {})

    expect(roi.entries[0].status).toBe('no-benchmark')
    expect(roi.entries[0].maxPoints).toBe(0)
    expect(roi.best).toBeNull()
    expect(roi.bestReason).toBe('No remaining care-gap closure changes the composite score.')
  })

  it('works with the real 005 benchmark near its ceiling', () => {
    const roi = rankRoi([{ eMeasureUuid: UUID.m005, populations: { DENOM: 100, NUMER: 93 } }], cmsData, {})
    const entry = roi.entries[0]

    expect(entry.basePoints).toBe(9.9)
    expect(entry.maxPoints).toBe(10)
    expect(entry.maxClosuresRemaining).toBe(7)
    expect(entry.status).toBe('cannot-reach-one-point-half')
    expect(roi.best).toBeNull()
  })

  it('applies the effective top-six weights when ranking composite gain', () => {
    const { inputs } = inputsForSample('at-risk-primary-care.xml')
    const base = rankRoi(inputs, cmsData, {})
    const qualityHeavy = rankRoi(inputs, cmsData, {}, { weights: { quality: 100, pi: 0, ia: 0, cost: 0 } })

    // 377's gain is driven by the Quality category, so a quality-only mix increases its composite gain.
    expect(qualityHeavy.best?.scoreKey).toBe(base.best?.scoreKey)
    expect(qualityHeavy.best?.compositeDeltaAtOnePoint).toBeGreaterThan(base.best?.compositeDeltaAtOnePoint ?? 0)
    // 377 jumps from 1.0 to 8.2 raw quality points (+7.2) on one closure. With quality weight 100%,
    // that is 7.2 / 60 * 100 = 12.0 composite points.
    expect(qualityHeavy.best?.compositeDeltaAtOnePoint).toBeCloseTo(12, 4)

    const costOnly = rankRoi(inputs, cmsData, {}, { weights: { quality: 0, pi: 100, ia: 0, cost: 0 } })
    expect(costOnly.best).toBeNull()
    expect(costOnly.entries.every((e) => e.compositePerClosure === null)).toBe(true)
  })

  it('applies the +6 bonus and 60-point cap accurately in simulate and rankRoi', () => {
    const data = makeData([
      { measureId: '501', eMeasureUuid: '50000000-0000-4000-8000-000000000501', measureType: 'outcome', isHighPriority: true },
      { measureId: '502', eMeasureUuid: '50000000-0000-4000-8000-000000000502' },
      { measureId: '503', eMeasureUuid: '50000000-0000-4000-8000-000000000503' },
      { measureId: '504', eMeasureUuid: '50000000-0000-4000-8000-000000000504' },
      { measureId: '505', eMeasureUuid: '50000000-0000-4000-8000-000000000505' },
      { measureId: '506', eMeasureUuid: '50000000-0000-4000-8000-000000000506' },
    ])
    // Case 1: raw total = 53.5 -> with +6 bonus = 59.5 (0.5 headroom before the 60 cap).
    // Closing 501 from 3.5 (25%) to 4.5 (35%) adds +1.0 raw, but only +0.5 effective before cap:
    // 0.5 / 60 * 100 * 0.40 = 0.3333 composite pts (NOT 0.6667!).
    const nearCapInputs: ScoringMeasureInput[] = [
      { eMeasureUuid: '50000000-0000-4000-8000-000000000501', populations: { DENOM: 100, NUMER: 25 } }, // 3.5
      { eMeasureUuid: '50000000-0000-4000-8000-000000000502', populations: { DENOM: 100, NUMER: 90 } }, // 10
      { eMeasureUuid: '50000000-0000-4000-8000-000000000503', populations: { DENOM: 100, NUMER: 90 } }, // 10
      { eMeasureUuid: '50000000-0000-4000-8000-000000000504', populations: { DENOM: 100, NUMER: 90 } }, // 10
      { eMeasureUuid: '50000000-0000-4000-8000-000000000505', populations: { DENOM: 100, NUMER: 90 } }, // 10
      { eMeasureUuid: '50000000-0000-4000-8000-000000000506', populations: { DENOM: 100, NUMER: 90 } }, // 10
    ]
    const nearCapSim = simulate(
      nearCapInputs,
      data,
      { '50000000-0000-4000-8000-000000000501#0': 10 },
      { smallPractice: true },
    )
    expect(nearCapSim.baseline.qualityRawPoints).toBe(53.5)
    expect(nearCapSim.baseline.qualityTotalWithBonus).toBe(59.5)
    expect(nearCapSim.score.qualityRawPoints).toBe(54.5)
    expect(nearCapSim.score.qualityTotalWithBonus).toBe(60)
    expect(nearCapSim.compositeDelta).toBeCloseTo((0.5 / 60) * 40, 4)

    const nearCapRoi = rankRoi(nearCapInputs, data, {}, { smallPractice: true })
    expect(nearCapRoi.best?.measureId).toBe('501')
    expect(nearCapRoi.best?.compositeDeltaAtHalfPoint).toBeCloseTo((0.5 / 60) * 40, 4)
    expect(nearCapRoi.best?.compositeDeltaAtOnePoint).toBeCloseTo((0.5 / 60) * 40, 4)

    // Case 2: raw total = 56 -> with +6 bonus already capped at 60/60; closing gaps yields 0 composite delta.
    const alreadyCappedInputs: ScoringMeasureInput[] = [
      { eMeasureUuid: '50000000-0000-4000-8000-000000000501', populations: { DENOM: 100, NUMER: 50 } }, // 6
      ...nearCapInputs.slice(1),
    ]
    const cappedRoi = rankRoi(alreadyCappedInputs, data, {}, { smallPractice: true })
    expect(cappedRoi.best).toBeNull()
    expect(cappedRoi.entries[0].compositeDeltaAtOnePoint).toBe(0)
    expect(cappedRoi.entries[0].compositePerClosure).toBeNull()
    expect(cappedRoi.entries[0].reason).toMatch(/already capped at 60\/60 points/)
  })

  it('keeps standard weights and applies +6 bonus and 1-activity IA on complete-with-pi-ia.xml in small-practice mode', () => {
    const { parsed, inputs } = inputsForSample('complete-with-pi-ia.xml')
    const pi = scorePi(parsed.piMeasures, piIaData, {
      sectionPresent: parsed.piSectionPresent,
      reportingPeriod: parsed.piReportingPeriod,
    })
    const iaStd = scoreIa(parsed.iaMeasures, piIaData, {
      smallPractice: false,
      sectionPresent: parsed.iaSectionPresent,
      reportingPeriod: parsed.iaReportingPeriod,
    })
    const iaSmall = scoreIa(parsed.iaMeasures, piIaData, {
      smallPractice: true,
      sectionPresent: parsed.iaSectionPresent,
      reportingPeriod: parsed.iaReportingPeriod,
    })
    const piSubmitted = parsed.piSectionPresent && parsed.piMeasures.length > 0

    const stdSim = simulate(inputs, cmsData, {}, { piScore: pi.effectiveScore, iaScore: iaStd.score, piSubmitted })
    const smallSim = simulate(
      inputs,
      cmsData,
      {},
      { smallPractice: true, piScore: pi.effectiveScore, iaScore: iaSmall.score, piSubmitted },
    )

    expect(iaSmall.requiredCount).toBe(1)
    expect(smallSim.score.smallPracticeBonus).toBe(6)
    expect(smallSim.score.qualityRawPoints).toBe(stdSim.score.qualityRawPoints)
    expect(smallSim.score.qualityTotalWithBonus).toBeCloseTo(
      Math.min(60, stdSim.score.qualityRawPoints + 6),
      4,
    )
    expect(smallSim.score.weightsUsed).toEqual(DEFAULT_WEIGHTS)
    expect(smallSim.score.piReweighted).toBe(false)
    expect(smallSim.score.piReweightReason).toBe('small-practice-pi-submitted')
  })
})

describe('minimum additional care gaps', () => {
  const { inputs, keyByMeasureId } = inputsForSample('at-risk-primary-care.xml')
  const key = keyByMeasureId.get('377')!
  const search = { inputs, data: cmsData, adjustments: {}, options: {} }

  it('includes the seventh measure and verifies the projected score', () => {
    expect(minimumClosures(search)).toMatchObject({
      status: 'found', count: 1, projected: 75.3, adjustments: { [key]: 1 },
    })
  })

  it('preserves previous closures and handles met and unreachable targets', () => {
    const edited = { ...search, adjustments: { [key]: 1 } }
    expect(minimumClosures(edited).status).toBe('met')
    expect(minimumClosures({ ...edited, options: { threshold: 76 } })).toMatchObject({
      status: 'found', count: 1, adjustments: { [key]: 2 },
    })
    expect(minimumClosures({ ...search, options: { threshold: 100 } }).status).toBe('unreachable')
  })

  it('matches exhaustive search for a target requiring multiple measures', () => {
    const options = { threshold: 77 }
    const plan = minimumClosures({ ...search, options })
    if (plan.status !== 'found') throw new Error(plan.status)
    expect(plan.steps.length).toBeGreaterThan(1)
    expect(simulate(inputs, cmsData, plan.adjustments, options).score.compositeScore).toBe(plan.projected)
    const keys = simulate(inputs, cmsData, {}).measures.map(m => m.scoreKey)
    function check(start: number, remaining: number, edits: Record<string, number>) {
      if (!remaining) {
        expect(simulate(inputs, cmsData, edits, options).score.aboveThreshold).toBe(false)
        return
      }
      for (let i = start; i < keys.length; i++) {
        const k = keys[i]
        check(i, remaining - 1, { ...edits, [k]: (edits[k] ?? 0) + 1 })
      }
    }
    expect(plan.count).toBeLessThan(8)
    check(0, plan.count - 1, {})
  })
})
