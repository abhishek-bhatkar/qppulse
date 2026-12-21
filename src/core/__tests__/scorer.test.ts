import { describe, expect, it } from 'vitest'
import {
  DECILE_MAX,
  DECILE_MIN,
  DEFAULT_SCORING_OPTIONS,
  DEFAULT_WEIGHTS,
  QUALITY_WEIGHT_MAX_POINTS,
  SMALL_PRACTICE_QUALITY_BONUS,
  SMALL_PRACTICE_WEIGHTS,
  TOPPED_OUT_CAP_POINTS,
  cmsPartialPoints,
  getEligible,
  getRatePercent,
  isOutcomeMeasureType,
  normalizeWeights,
  paymentAdjustmentPercent,
  percentileAnchors,
  pointsFromPercentiles,
  resolveEffectiveWeights,
  scoreMeasures,
  type ScoringMeasureInput,
} from '../scorer'
import type { PercentileMap, ScoringOptions } from '../types'
import {
  cmsData,
  INVERSE_PERCENTILES,
  LINEAR_PERCENTILES,
  makeData,
  UUID,
  uuidFor,
} from './fixtures'

function input(
  eMeasureUuid: string,
  counts: Partial<Record<'IPOP' | 'DENOM' | 'NUMER' | 'DENEX' | 'DENEXCEP', number>>,
  ambiguous = false,
): ScoringMeasureInput {
  return { eMeasureUuid, populations: counts, ambiguous }
}

function only(score: ReturnType<typeof scoreMeasures>) {
  expect(score.measureScores).toHaveLength(1)
  return score.measureScores[0]
}

describe('CMS rounding helpers', () => {
  it('cmsPartialPoints rounds to tenths and truncates at 0.9', () => {
    expect(cmsPartialPoints(0.217)).toBe(0.2)
    expect(cmsPartialPoints(0.25)).toBe(0.3)
    expect(cmsPartialPoints(0.29)).toBe(0.3)
    expect(cmsPartialPoints(0.4658)).toBe(0.5)
    expect(cmsPartialPoints(0.84)).toBe(0.8)
    expect(cmsPartialPoints(0.855)).toBe(0.9)
    expect(cmsPartialPoints(0.9)).toBe(0.9)
    expect(cmsPartialPoints(0.99)).toBe(0.9)
    expect(cmsPartialPoints(1)).toBe(0.9)
    expect(cmsPartialPoints(0.04)).toBe(0)
    expect(cmsPartialPoints(0)).toBe(0)
    expect(cmsPartialPoints(-0.4)).toBe(0)
    expect(cmsPartialPoints(Number.NaN)).toBe(0)
  })

  it('exposes the decile scan range and percentile anchors', () => {
    expect([DECILE_MIN, DECILE_MAX]).toEqual([10, 90])
    expect(percentileAnchors(LINEAR_PERCENTILES).map((a) => a.key)).toEqual([10, 20, 30, 40, 50, 60, 70, 80, 90])
    expect(percentileAnchors(null)).toEqual([])
    expect(QUALITY_WEIGHT_MAX_POINTS).toBe(60)
    expect(TOPPED_OUT_CAP_POINTS).toBe(7)
  })
})

describe('pointsFromPercentiles — direct measures', () => {
  it('awards 10 at or above the 90th percentile and 1 below the 1st percentile', () => {
    expect(pointsFromPercentiles(90, LINEAR_PERCENTILES, false)).toBe(10)
    expect(pointsFromPercentiles(100, LINEAR_PERCENTILES, false)).toBe(10)
    expect(pointsFromPercentiles(150, LINEAR_PERCENTILES, false)).toBe(10)
    expect(pointsFromPercentiles(-5, LINEAR_PERCENTILES, false)).toBe(1)
  })

  it('follows X + (q - a) / (b - a) across deciles', () => {
    expect(pointsFromPercentiles(10, LINEAR_PERCENTILES, false)).toBe(2)
    expect(pointsFromPercentiles(9.99, LINEAR_PERCENTILES, false)).toBe(1.9)
    expect(pointsFromPercentiles(0, LINEAR_PERCENTILES, false)).toBe(1)
    expect(pointsFromPercentiles(15, LINEAR_PERCENTILES, false)).toBe(2.5)
    expect(pointsFromPercentiles(25, LINEAR_PERCENTILES, false)).toBe(3.5)
    expect(pointsFromPercentiles(45, LINEAR_PERCENTILES, false)).toBe(5.5)
    expect(pointsFromPercentiles(85, LINEAR_PERCENTILES, false)).toBe(9.5)
    expect(pointsFromPercentiles(89.99, LINEAR_PERCENTILES, false)).toBe(9.9)
  })

  it('rounds partial decile fractions to tenths and caps them at 0.9', () => {
    const map: PercentileMap = { '1': 0, '10': 100, '90': 100 }
    // 21.7 sits in Decile 1 at 0.217 of the span -> partial 0.2
    expect(pointsFromPercentiles(21.7, map, false)).toBe(1.2)
    // 90.5 -> Decile 1 fraction 0.905 -> partial capped at 0.9
    expect(pointsFromPercentiles(90.5, map, false)).toBe(1.9)
  })

  it('treats a missing p1 as the 0-rate bound', () => {
    const noP1: PercentileMap = { '10': 10, '20': 20, '90': 90 }
    // 5 is in Decile 1 spanning 0..10 at half the span.
    expect(pointsFromPercentiles(5, noP1, false)).toBe(1.5)
    expect(pointsFromPercentiles(0, noP1, false)).toBe(1)
  })

  it('returns 0 when required anchors or the rate are unusable', () => {
    expect(pointsFromPercentiles(50, null, false)).toBe(0)
    expect(pointsFromPercentiles(Number.NaN, LINEAR_PERCENTILES, false)).toBe(0)
    expect(pointsFromPercentiles(50, { '10': 10 }, false)).toBe(0)
    expect(pointsFromPercentiles(50, { '90': 90 }, false)).toBe(0)
    expect(pointsFromPercentiles(50, { '10': Number.NaN, '90': 90 }, false)).toBe(0)
  })

  it('matches the real CMS 2026 benchmark for measure 005', () => {
    const p = cmsData.measures[UUID.m005].percentiles
    expect(p).not.toBeNull()

    // p80 = 89.54, p90 = 93.33 -> 9 + (90 - 89.54) / (93.33 - 89.54) = 9.121 -> 9.1
    expect(pointsFromPercentiles(90, p, false)).toBe(9.1)
    // Exactly on p70 earns 8.0.
    expect(pointsFromPercentiles(86.19, p, false)).toBe(8.0)
    // Just below p70: 7 + 0.9958 -> partial truncated to 0.9 -> 7.9
    expect(pointsFromPercentiles(86.18, p, false)).toBe(7.9)
    // At p90 earns 10.
    expect(pointsFromPercentiles(93.33, p, false)).toBe(10)
    // Below p1 (50.0) earns the 1-point floor.
    expect(pointsFromPercentiles(49.99, p, false)).toBe(1)
    expect(pointsFromPercentiles(50, p, false)).toBe(1)
  })
})

describe('pointsFromPercentiles — inverse measures', () => {
  it('mirrors the deciles: lower rates are better', () => {
    expect(pointsFromPercentiles(0, INVERSE_PERCENTILES, true)).toBe(10)
    expect(pointsFromPercentiles(20, INVERSE_PERCENTILES, true)).toBe(10)
    expect(pointsFromPercentiles(25, INVERSE_PERCENTILES, true)).toBe(9.5)
    expect(pointsFromPercentiles(21, INVERSE_PERCENTILES, true)).toBe(9.9)
    expect(pointsFromPercentiles(20.5, INVERSE_PERCENTILES, true)).toBe(9.9)
    expect(pointsFromPercentiles(85, INVERSE_PERCENTILES, true)).toBe(3.5)
    expect(pointsFromPercentiles(90, INVERSE_PERCENTILES, true)).toBe(3)
    expect(pointsFromPercentiles(92.5, INVERSE_PERCENTILES, true)).toBe(2.5)
    expect(pointsFromPercentiles(95, INVERSE_PERCENTILES, true)).toBe(2)
    expect(pointsFromPercentiles(97.5, INVERSE_PERCENTILES, true)).toBe(1.5)
    expect(pointsFromPercentiles(100, INVERSE_PERCENTILES, true)).toBe(1)
    expect(pointsFromPercentiles(100.1, INVERSE_PERCENTILES, true)).toBe(1)
  })

  it('clamps out-of-range rates before scoring', () => {
    expect(pointsFromPercentiles(-10, INVERSE_PERCENTILES, true)).toBe(10)
    expect(pointsFromPercentiles(150, INVERSE_PERCENTILES, true)).toBe(1)
  })

  it('returns 0 when anchors are unusable', () => {
    expect(pointsFromPercentiles(50, null, true)).toBe(0)
    expect(pointsFromPercentiles(50, { '10': 10 }, true)).toBe(0)
    expect(pointsFromPercentiles(Number.NaN, INVERSE_PERCENTILES, true)).toBe(0)
  })

  it('matches the real CMS 2026 benchmark for inverse measure 001', () => {
    const p = cmsData.measures[UUID.m001].percentiles
    expect(cmsData.measures[UUID.m001].isInverse).toBe(true)

    // p10 = 12.5 -> best decile; rate 0 also earns 10.
    expect(pointsFromPercentiles(12.5, p, true)).toBe(10)
    expect(pointsFromPercentiles(0, p, true)).toBe(10)
    // 15 -> Decile 9 spans (12.5, 17.18]: 9 + (17.18 - 15) / 4.68 = 9.4658 -> 9.5
    expect(pointsFromPercentiles(15, p, true)).toBe(9.5)
    // 12.51 -> 9 + 0.9979 -> capped partial 0.9 -> 9.9
    expect(pointsFromPercentiles(12.51, p, true)).toBe(9.9)
    // Exactly on p80 = 71.68 is the top of Decile 3: (p70, p80] earns 3.0.
    expect(pointsFromPercentiles(71.68, p, true)).toBe(3)
    // 90 -> Decile 2 spanning (71.68, 93.98]: 2 + 3.98 / 22.3 = 2.1785 -> 2.2
    expect(pointsFromPercentiles(90, p, true)).toBe(2.2)
    // Exactly p90 = 93.98 is the top of Decile 2.
    expect(pointsFromPercentiles(93.98, p, true)).toBe(2)
    // Midpoint of Decile 1 (p90..p99] earns 1.5.
    expect(pointsFromPercentiles((93.98 + 99.49) / 2, p, true)).toBe(1.5)
    // 100 is above p99 = 99.49 -> floor.
    expect(pointsFromPercentiles(100, p, true)).toBe(1)
  })
})

describe('normalizeWeights', () => {
  it('leaves the default 30 / 25 / 15 / 30 mix unchanged', () => {
    const result = normalizeWeights(DEFAULT_WEIGHTS)
    expect(result.weights).toEqual({ quality: 30, pi: 25, ia: 15, cost: 30 })
    expect(result.sum).toBe(100)
    expect(result.normalized).toBe(false)
  })

  it('marks non-100 sums as normalized and keeps raw entered weights', () => {
    const result = normalizeWeights({ quality: 10, pi: 10, ia: 10, cost: 10 })
    expect(result.sum).toBe(40)
    expect(result.normalized).toBe(true)
    expect(result.weights).toEqual({ quality: 10, pi: 10, ia: 10, cost: 10 })
  })

  it('falls back to defaults when every weight is zero or invalid', () => {
    const zero = normalizeWeights({ quality: 0, pi: 0, ia: 0, cost: 0 })
    expect(zero.sum).toBe(0)
    expect(zero.normalized).toBe(true)
    expect(zero.weights).toEqual(DEFAULT_WEIGHTS)

    const invalid = normalizeWeights({ quality: Number.NaN, pi: -5, ia: 0, cost: 0 })
    expect(invalid.weights).toEqual(DEFAULT_WEIGHTS)
    expect(invalid.normalized).toBe(true)
  })

  it('treats negative weights as zero', () => {
    const result = normalizeWeights({ quality: -10, pi: 60, ia: 20, cost: 20 })
    expect(result.weights).toEqual({ quality: 0, pi: 60, ia: 20, cost: 20 })
    expect(result.sum).toBe(100)
  })
})

describe('paymentAdjustmentPercent', () => {
  it('returns neutral at threshold and leaves positive adjustments unknown', () => {
    expect(paymentAdjustmentPercent(75, 75)).toBe(0)
    expect(paymentAdjustmentPercent(100, 75)).toBeNull()
    expect(paymentAdjustmentPercent(87.5, 75)).toBeNull()
    expect(paymentAdjustmentPercent(80, 75)).toBeNull()
    expect(paymentAdjustmentPercent(74, 75)).toBeCloseTo(-0.16, 10)
    expect(paymentAdjustmentPercent(50, 75)).toBe(-4)
    expect(paymentAdjustmentPercent(25, 75)).toBe(-8)
  })

  it('floors at -9 at 25% of the threshold and below', () => {
    expect(paymentAdjustmentPercent(18.75, 75)).toBe(-9)
    expect(paymentAdjustmentPercent(18, 75)).toBe(-9)
    expect(paymentAdjustmentPercent(0, 75)).toBe(-9)
    expect(paymentAdjustmentPercent(-20, 75)).toBe(-9)
    expect(paymentAdjustmentPercent(120, 75)).toBeNull()
  })

  it('scales with a non-default threshold', () => {
    expect(paymentAdjustmentPercent(60, 60)).toBe(0)
    expect(paymentAdjustmentPercent(80, 60)).toBeNull()
    expect(paymentAdjustmentPercent(15, 60)).toBe(-9)
  })
})

describe('getEligible and getRatePercent', () => {
  it('subtracts exclusions and exceptions from the denominator', () => {
    expect(getEligible({ DENOM: 100 })).toBe(100)
    expect(getEligible({ DENOM: 100, DENEX: 5, DENEXCEP: 2 })).toBe(93)
    expect(getEligible({ DENEX: 5 })).toBeNull()
    expect(getEligible({ DENOM: Number.NaN })).toBeNull()
  })

  it('returns null for zero or negative eligible denominators and missing numerators', () => {
    expect(getRatePercent({ DENOM: 100, NUMER: 50 })).toBe(50)
    expect(getRatePercent({ DENOM: 0, NUMER: 0 })).toBeNull()
    expect(getRatePercent({ DENOM: 20, DENEX: 20, NUMER: 0 })).toBeNull()
    expect(getRatePercent({ DENOM: 10, DENEX: 20, NUMER: 0 })).toBeNull()
    expect(getRatePercent({ DENOM: 100 })).toBeNull()
  })

  it('rejects impossible rates', () => {
    expect(getRatePercent({ DENOM: 100, NUMER: 150 })).toBeNull()
    expect(getRatePercent({ DENOM: 100, NUMER: -5 })).toBeNull()
  })
})

describe('scoreMeasures — sample logic and statuses', () => {
  it('uses the documented default scoring options', () => {
    expect(DEFAULT_SCORING_OPTIONS).toEqual({
      weights: { quality: 30, pi: 25, ia: 15, cost: 30 },
      piScore: 80,
      iaScore: 60,
      costScore: 70,
      smallPractice: false,
      completenessPercent: 100,
      threshold: 75,
    })
  })

  it('caps a topped-out measure at 7.0 when the cap is not removed (measure 130)', () => {
    const score = scoreMeasures([input(UUID.m130, { DENOM: 50, NUMER: 50 })], cmsData)

    const m = only(score)
    expect(m.status).toBe('scored')
    expect(m.uncappedPoints).toBe(10)
    expect(m.points).toBe(7)
    expect(m.cappedByToppedOut).toBe(true)
    expect(m.isCapped).toBe(true)
    expect(m.isToppedOut).toBe(true)
    expect(m.notes.join(' ')).toMatch(/7\.0-point cap applied/)
  })

  it('does not cap measure 143 because its 7-point cap is removed for EHR', () => {
    const score = scoreMeasures([input(UUID.m143, { DENOM: 50, NUMER: 50 })], cmsData)

    const m = only(score)
    expect(cmsData.measures[UUID.m143].isToppedOut).toBe(true)
    expect(cmsData.measures[UUID.m143].isCapped).toBe(false)
    expect(m.status).toBe('scored')
    expect(m.isToppedOut).toBe(true)
    expect(m.isCapped).toBe(false)
    expect(m.cappedByToppedOut).toBe(false)
    expect(m.points).toBe(10)
  })

  it('combines the two measures into a 17-point quality total and 58.5 composite', () => {
    const score = scoreMeasures(
      [input(UUID.m130, { DENOM: 50, NUMER: 50 }), input(UUID.m143, { DENOM: 50, NUMER: 50 })],
      cmsData,
    )

    expect(score.qualityRawPoints).toBe(17)
    expect(score.qualityCategoryScore).toBeCloseTo((17 / 60) * 100, 4)
    // 17/60*100*0.30 + 80*0.25 + 60*0.15 + 70*0.30 = 8.5 + 20 + 9 + 21
    expect(score.compositeScore).toBe(58.5)
    expect(score.aboveThreshold).toBe(false)
    expect(score.gapToThreshold).toBe(16.5)
    expect(score.paymentAdjustmentPercent).toBeCloseTo(-2.64, 4)
    expect(score.threshold).toBe(75)
  })

  it('scores an inverse measure correctly from its numerator (measure 001)', () => {
    const bad = only(scoreMeasures([input(UUID.m001, { DENOM: 20, NUMER: 20 })], cmsData))
    expect(bad.isInverse).toBe(true)
    expect(bad.ratePercent).toBe(100)
    expect(bad.points).toBe(1)

    const good = only(scoreMeasures([input(UUID.m001, { DENOM: 20, NUMER: 0 })], cmsData))
    expect(good.ratePercent).toBe(0)
    expect(good.points).toBe(10)
  })

  it('matches the verified at-risk sample measure points', () => {
    const score = scoreMeasures(
      [
        input(UUID.m005, { DENOM: 40, NUMER: 36 }),
        input(UUID.m134, { DENOM: 50, NUMER: 35 }),
        input(UUID.m236, { DENOM: 50, NUMER: 40 }),
        input(UUID.m438, { DENOM: 50, NUMER: 43 }),
      ],
      cmsData,
    )
    const points = Object.fromEntries(score.measureScores.map((m) => [m.measureId, m.points]))
    expect(points).toEqual({ '005': 9.1, '134': 8.2, '236': 9.2, '438': 8.9 })
    expect(score.qualityRawPoints).toBeCloseTo(35.4, 4)
  })

  it('gives 0 points for a measure with no benchmark, or 3 with the small-practice floor (measure 102)', () => {
    const standard = only(scoreMeasures([input(UUID.m102, { DENOM: 100, NUMER: 95 })], cmsData))
    expect(standard.status).toBe('no-benchmark')
    expect(standard.points).toBe(0)
    expect(standard.ratePercent).toBe(95)
    expect(standard.notes.join(' ')).toMatch(/No historical CMS 2026 EHR benchmark/)

    const small = only(scoreMeasures([input(UUID.m102, { DENOM: 100, NUMER: 95 })], cmsData, { smallPractice: true }))
    expect(small.status).toBe('no-benchmark')
    expect(small.points).toBe(3)
    expect(small.notes.join(' ')).toMatch(/Small-practice 3-point floor applied/)
  })

  it('applies the case minimum of 20 eligible patients, with the small-practice floor', () => {
    const below = only(scoreMeasures([input(UUID.m005, { DENOM: 19, NUMER: 15 })], cmsData))
    expect(below.status).toBe('below-case-minimum')
    expect(below.eligible).toBe(19)
    expect(below.points).toBe(0)
    expect(below.notes.join(' ')).toMatch(/below the 20-patient case minimum/)

    const belowSmall = only(
      scoreMeasures([input(UUID.m005, { DENOM: 19, NUMER: 15 })], cmsData, { smallPractice: true }),
    )
    expect(belowSmall.status).toBe('below-case-minimum')
    expect(belowSmall.points).toBe(3)

    // Exclusions count against eligible: 20 - 1 = 19
    const excluded = only(scoreMeasures([input(UUID.m005, { DENOM: 20, DENEX: 1, NUMER: 15 })], cmsData))
    expect(excluded.eligible).toBe(19)
    expect(excluded.status).toBe('below-case-minimum')

    // Exactly 20 eligible is scoreable.
    const atMinimum = only(scoreMeasures([input(UUID.m005, { DENOM: 20, NUMER: 15 })], cmsData))
    expect(atMinimum.status).toBe('scored')
    expect(atMinimum.eligible).toBe(20)
    expect(atMinimum.points).toBeGreaterThan(1)
  })

  it('enforces the data completeness threshold: below 75% falls to the floor', () => {
    const input005 = [input(UUID.m005, { DENOM: 100, NUMER: 90 })]

    const incomplete = only(scoreMeasures(input005, cmsData, { completenessPercent: 74.9 }))
    expect(incomplete.status).toBe('incomplete-data')
    expect(incomplete.points).toBe(0)
    expect(incomplete.notes.join(' ')).toMatch(/74\.9% is below the 75% threshold/)

    const incompleteSmall = only(scoreMeasures(input005, cmsData, { completenessPercent: 50, smallPractice: true }))
    expect(incompleteSmall.status).toBe('incomplete-data')
    expect(incompleteSmall.points).toBe(3)

    const atThreshold = only(scoreMeasures(input005, cmsData, { completenessPercent: 75 }))
    expect(atThreshold.status).toBe('scored')
    expect(atThreshold.points).toBe(9.1)
  })

  it('returns zero-denominator for eligible counts of 0 or less', () => {
    const zero = only(scoreMeasures([input(UUID.m005, { DENOM: 20, DENEX: 20, NUMER: 0 })], cmsData))
    expect(zero.status).toBe('zero-denominator')
    expect(zero.eligible).toBe(0)
    expect(zero.ratePercent).toBeNull()
    expect(zero.points).toBe(0)

    const negative = only(scoreMeasures([input(UUID.m005, { DENOM: 10, DENEX: 12, NUMER: 0 })], cmsData))
    expect(negative.status).toBe('invalid-counts')
    expect(negative.eligible).toBeNull()
    expect(negative.points).toBe(0)

    const small = only(
      scoreMeasures([input(UUID.m005, { DENOM: 20, DENEX: 20, NUMER: 0 })], cmsData, { smallPractice: true }),
    )
    expect(small.points).toBe(0)
  })

  it('returns invalid-counts when DENOM or NUMER is missing or not finite', () => {
    const missingNumer = only(scoreMeasures([input(UUID.m005, { DENOM: 50 })], cmsData))
    expect(missingNumer.status).toBe('invalid-counts')
    expect(missingNumer.points).toBe(0)

    const missingDenom = only(scoreMeasures([input(UUID.m005, { NUMER: 20 })], cmsData))
    expect(missingDenom.status).toBe('invalid-counts')

    const notFinite = only(scoreMeasures([input(UUID.m005, { DENOM: 50, NUMER: Number.NaN })], cmsData))
    expect(notFinite.status).toBe('invalid-counts')
  })

  it('marks an unknown eMeasureUuid as unknown-measure', () => {
    const unknownId = 'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE'
    const m = only(scoreMeasures([input(unknownId, { DENOM: 50, NUMER: 40 })], cmsData))
    expect(m.status).toBe('unknown-measure')
    expect(m.measureId).toBeNull()
    expect(m.title).toBe(`Unknown eCQM ${unknownId}`)
    expect(m.points).toBe(0)
    expect(m.isInverse).toBe(false)
  })

  it('refuses to guess when one UUID spans multiple organizers', () => {
    const m = only(scoreMeasures([input(UUID.m005, { DENOM: 100, NUMER: 90 }, true)], cmsData, { smallPractice: true }))
    expect(m.status).toBe('ambiguous-multi-strata')
    expect(m.points).toBe(0)
    expect(m.ratePercent).toBe(90)
    expect(m.notes.join(' ')).toMatch(/unique scoring rate/)
  })

  it('rejects impossible population counts without awarding points', () => {
    for (const counts of [
      { DENOM: 100, NUMER: 150 }, { DENOM: 100, NUMER: -10 },
      { DENOM: 100, DENEX: -1, NUMER: 1 }, { DENOM: 10, DENEX: 11, NUMER: 0 },
      { DENOM: 10, NUMER: 1.5 },
    ]) {
      const result = scoreMeasures([input(UUID.m005, counts)], cmsData, { smallPractice: true })
      expect(only(result).status).toBe('invalid-counts')
      expect(only(result).ratePercent).toBeNull()
      expect(result.topSixKeys).toEqual([])
      expect(result.smallPracticeBonus).toBe(0)
    }
  })
})

describe('scoreMeasures — top six, composite, and weights', () => {
  it('counts a repeated measure only once and excludes invalid counts', () => {
    const result = scoreMeasures([
      input(UUID.m005, { DENOM: 100, NUMER: 90 }),
      input(UUID.m005, { DENOM: 100, NUMER: 80 }),
      input(UUID.m001, { DENOM: 20, NUMER: 21 }),
    ], cmsData)
    expect(result.topSixKeys).toHaveLength(1)
    expect(result.measureScores.filter((m) => m.inTopSix)).toHaveLength(1)
    expect(result.measureScores[2].status).toBe('invalid-counts')
  })

  it('picks the top six by points with a deterministic measureId tie-break', () => {
    const score = scoreMeasures(
      [
        input(UUID.m001, { DENOM: 50, NUMER: 0 }), // inverse, 10 pts
        input(UUID.m005, { DENOM: 100, NUMER: 100 }), // 10 pts
        input(UUID.m377, { DENOM: 100, NUMER: 100 }), // 10 pts
        input(UUID.m134, { DENOM: 100, NUMER: 100 }), // 10 pts
        input(UUID.m143, { DENOM: 50, NUMER: 50 }), // 10 pts (cap removed)
        input(UUID.m236, { DENOM: 100, NUMER: 100 }), // 10 pts
        input(UUID.m318, { DENOM: 100, NUMER: 100 }), // 10 pts
      ],
      cmsData,
    )

    expect(score.measureScores.every((m) => m.status === 'scored' && m.points === 10)).toBe(true)
    const top = score.measureScores
      .filter((m) => m.inTopSix)
      .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
      .map((m) => m.measureId)
    expect(top).toEqual(['001', '005', '134', '143', '236', '318'])

    const excluded = score.measureScores.find((m) => m.measureId === '377')
    expect(excluded?.inTopSix).toBe(false)
    expect(excluded?.rank).toBe(7)
    expect(score.qualityRawPoints).toBe(60)
    expect(score.qualityCategoryScore).toBe(100)
    // 100*0.30 + 80*0.25 + 60*0.15 + 70*0.30 = 30 + 20 + 9 + 21
    expect(score.compositeScore).toBe(80)
    expect(score.aboveThreshold).toBe(true)
    expect(score.gapToThreshold).toBe(-5)
    expect(score.paymentAdjustmentPercent).toBeNull()
  })

  it('normalizes category weights that do not sum to 100', () => {
    const score = scoreMeasures([input(UUID.m005, { DENOM: 100, NUMER: 100 })], cmsData, {
      weights: { quality: 10, pi: 10, ia: 10, cost: 10 },
      piScore: 80,
      iaScore: 60,
      costScore: 70,
    })

    expect(score.weightsNormalized).toBe(true)
    expect(score.weightsUsed).toEqual({ quality: 10, pi: 10, ia: 10, cost: 10 })
    expect(score.qualityCategoryScore).toBeCloseTo((10 / 60) * 100, 4)
    expect(score.categories.quality.weight).toBe(10)
    expect(score.categories.quality.weightedPoints).toBeCloseTo((10 / 60) * 100 * 0.25, 4)
    expect(score.categories.pi.weightedPoints).toBeCloseTo(80 * 0.25, 4)
    expect(score.categories.ia.weightedPoints).toBeCloseTo(60 * 0.25, 4)
    expect(score.categories.cost.weightedPoints).toBeCloseTo(70 * 0.25, 4)
    expect(score.compositeScore).toBeCloseTo((100 / 6 + 80 + 60 + 70) / 4, 4)
  })

  it('falls back to the default mix when all weights are zero', () => {
    const score = scoreMeasures([input(UUID.m005, { DENOM: 100, NUMER: 100 })], cmsData, {
      weights: { quality: 0, pi: 0, ia: 0, cost: 0 },
    })

    expect(score.weightsNormalized).toBe(true)
    expect(score.weightsUsed).toEqual(DEFAULT_WEIGHTS)
    expect(score.categories.quality.weight).toBe(30)
    // 16.6667*0.30 + 80*0.25 + 60*0.15 + 70*0.30 = 5 + 20 + 9 + 21
    expect(score.compositeScore).toBe(55)
  })

  it('clamps PI, IA, and Cost scenario scores to 0..100', () => {
    const score = scoreMeasures([input(UUID.m005, { DENOM: 100, NUMER: 100 })], cmsData, {
      piScore: 150,
      iaScore: -20,
      costScore: 50,
    })

    expect(score.categories.pi.score).toBe(100)
    expect(score.categories.ia.score).toBe(0)
    expect(score.categories.cost.score).toBe(50)
    expect(score.categories.quality.score).toBeCloseTo((10 / 60) * 100, 4)
  })

  it('computes the full default composite and payment adjustment for one measure', () => {
    const score = scoreMeasures([input(UUID.m005, { DENOM: 40, NUMER: 36 })], cmsData)
    const m = score.measureScores[0]

    expect(m.points).toBe(9.1)
    expect(score.qualityRawPoints).toBe(9.1)
    expect(score.qualityMaxPoints).toBe(60)
    expect(score.qualityCategoryScore).toBeCloseTo((9.1 / 60) * 100, 4)
    // 15.1667*0.3 + 80*0.25 + 60*0.15 + 70*0.3 = 4.55 + 50
    expect(score.compositeScore).toBeCloseTo(54.55, 4)
    expect(score.paymentAdjustmentPercent).toBeCloseTo(-((75 - 54.55) / 56.25) * 9, 3)
    expect(score.weightsNormalized).toBe(false)
    expect(score.smallPractice).toBe(false)
    expect(score.completenessPercent).toBe(100)
    expect(score.gapToThreshold).toBeCloseTo(75 - 54.55, 4)
  })

  it('applies the small-practice floor, +6 Quality bonus, and auto PI reweighting when PI is omitted', () => {
    const inputs = [input(UUID.m102, { DENOM: 100, NUMER: 95 })]
    const standard = scoreMeasures(inputs, cmsData)
    const small = scoreMeasures(inputs, cmsData, { smallPractice: true })

    expect(standard.qualityRawPoints).toBe(0)
    expect(standard.smallPracticeBonus).toBe(0)
    expect(standard.qualityTotalWithBonus).toBe(0)
    expect(standard.compositeScore).toBe(50)
    expect(standard.piReweighted).toBe(false)
    expect(standard.piReweightReason).toBe('standard')

    expect(small.qualityRawPoints).toBe(3)
    expect(small.smallPracticeBonus).toBe(6)
    expect(small.qualityTotalWithBonus).toBe(9)
    expect(small.qualityCategoryScore).toBe(15)
    expect(small.weightsUsed).toEqual(SMALL_PRACTICE_WEIGHTS)
    expect(small.piReweighted).toBe(true)
    expect(small.piReweightReason).toBe('small-practice-auto')
    // (3 + 6) / 60 * 100 = 15; 15*0.4 + 80*0 + 60*0.3 + 70*0.3 = 6 + 0 + 18 + 21 = 45
    expect(small.compositeScore).toBe(45)
    expect(small.smallPractice).toBe(true)
  })

  it('respects a custom performance threshold', () => {
    const score = scoreMeasures([input(UUID.m005, { DENOM: 100, NUMER: 100 })], cmsData, { threshold: 85 })

    expect(score.threshold).toBe(85)
    expect(score.compositeScore).toBe(55)
    expect(score.aboveThreshold).toBe(false)
    expect(score.gapToThreshold).toBe(30)
    // floor = 85 * 0.25 = 21.25; 55 is above the floor -> -((85 - 55) / (85 - 21.25)) * 9
    expect(score.paymentAdjustmentPercent).toBeCloseTo(-((30 / 63.75) * 9), 4)
  })

  it('works with a synthetic dataset and defaults everything it can', () => {
    const data = makeData([
      { measureId: '900', cmsId: 'CMS900v1', title: 'Synthetic direct measure', eMeasureUuid: '90000000-0000-4000-8000-000000000900' },
    ])
    const score = scoreMeasures(
      [input('90000000-0000-4000-8000-000000000900', { DENOM: 100, NUMER: 95 })],
      data,
    )

    const m = score.measureScores[0]
    expect(m.measureId).toBe('900')
    expect(m.title).toBe('Synthetic direct measure')
    expect(m.ratePercent).toBe(95)
    expect(m.points).toBe(10)
    expect(m.benchmarkYear).toBe(2024)
    expect(m.inTopSix).toBe(true)
    expect(m.rank).toBe(1)
  })

  it('returns an empty result with the non-quality category mix when there are no measures', () => {
    const score = scoreMeasures([], cmsData)

    expect(score.measureScores).toEqual([])
    expect(score.topSixKeys).toEqual([])
    expect(score.qualityRawPoints).toBe(0)
    expect(score.compositeScore).toBe(50)
    expect(score.aboveThreshold).toBe(false)
  })

  it('handles a measure whose UUID is supplied in lowercase', () => {
    const m = only(scoreMeasures([input(uuidFor('005').toLowerCase(), { DENOM: 40, NUMER: 36 })], cmsData))
    expect(m.measureId).toBe('005')
    expect(m.points).toBe(9.1)
  })
})

describe('scoreMeasures — options merging', () => {
  it('merges partial options over the defaults without losing weights', () => {
    const options: Partial<ScoringOptions> = { piScore: 100 }
    const score = scoreMeasures([input(UUID.m005, { DENOM: 100, NUMER: 100 })], cmsData, options)

    expect(score.categories.pi.score).toBe(100)
    expect(score.categories.quality.weight).toBe(30)
    expect(score.categories.ia.score).toBe(60)
    expect(score.categories.cost.score).toBe(70)
    // quality 16.6667*0.3 + pi 100*0.25 + 9 + 21 = 60
    expect(score.compositeScore).toBe(60)
    expect(score.weightsNormalized).toBe(false)
  })
})

describe('CMS 2026 Top-6 Quality selection rules', () => {
  it('recognizes all CMS 2026 outcome measureType values and standard aliases', () => {
    expect(isOutcomeMeasureType('outcome')).toBe(true)
    expect(isOutcomeMeasureType('intermediateOutcome')).toBe(true)
    expect(isOutcomeMeasureType('patientReportedOutcome')).toBe(true)
    expect(isOutcomeMeasureType('patientReportedOutcomePerformance')).toBe(true)
    expect(isOutcomeMeasureType('INTERMEDIATE_OUTCOME')).toBe(true)
    expect(isOutcomeMeasureType('process')).toBe(false)
    expect(isOutcomeMeasureType(null)).toBe(false)
  })

  it('keeps the highest-scoring Outcome measure even when it displaces a higher-scoring 6th measure', () => {
    const data = makeData([
      { measureId: '101', eMeasureUuid: '10000000-0000-4000-8000-000000000101', measureType: 'process', isHighPriority: false },
      { measureId: '102', eMeasureUuid: '10000000-0000-4000-8000-000000000102', measureType: 'process', isHighPriority: false },
      { measureId: '103', eMeasureUuid: '10000000-0000-4000-8000-000000000103', measureType: 'process', isHighPriority: false },
      { measureId: '104', eMeasureUuid: '10000000-0000-4000-8000-000000000104', measureType: 'process', isHighPriority: false },
      { measureId: '105', eMeasureUuid: '10000000-0000-4000-8000-000000000105', measureType: 'process', isHighPriority: false },
      { measureId: '106', eMeasureUuid: '10000000-0000-4000-8000-000000000106', measureType: 'process', isHighPriority: true },
      { measureId: '107', eMeasureUuid: '10000000-0000-4000-8000-000000000107', measureType: 'intermediateOutcome', isHighPriority: true },
    ])

    const result = scoreMeasures(
      [
        input('10000000-0000-4000-8000-000000000101', { DENOM: 100, NUMER: 95 }), // 10 pts
        input('10000000-0000-4000-8000-000000000102', { DENOM: 100, NUMER: 90 }), // 10 pts
        input('10000000-0000-4000-8000-000000000103', { DENOM: 100, NUMER: 80 }), // 9 pts
        input('10000000-0000-4000-8000-000000000104', { DENOM: 100, NUMER: 70 }), // 8 pts
        input('10000000-0000-4000-8000-000000000105', { DENOM: 100, NUMER: 60 }), // 7 pts
        input('10000000-0000-4000-8000-000000000106', { DENOM: 100, NUMER: 50 }), // 6 pts (displaced!)
        input('10000000-0000-4000-8000-000000000107', { DENOM: 100, NUMER: 10 }), // 2 pts (required outcome!)
      ],
      data,
    )

    const byId = new Map(result.measureScores.map((m) => [m.measureId, m]))
    expect(byId.get('107')).toMatchObject({
      isOutcome: true,
      inTopSix: true,
      rank: 6,
      selectionReason: 'outcome-required',
    })
    expect(byId.get('106')).toMatchObject({
      isOutcome: false,
      inTopSix: false,
      rank: 7,
      selectionReason: 'displaced-by-requirement',
    })
    expect(result.qualitySelection).toMatchObject({
      totalSubmitted: 7,
      countedCount: 6,
      extraCount: 1,
      hasOutcomeMeasure: true,
      hasHighPriorityMeasure: true,
      usedHighPriorityFallback: false,
      missingOutcomeOrHighPriority: false,
      requiredMeasureKey: '10000000-0000-4000-8000-000000000107#6',
      displacedByRequirementKeys: ['10000000-0000-4000-8000-000000000106#5'],
    })
    // 10 + 10 + 9 + 8 + 7 + 2 = 46 (not 50!)
    expect(result.qualityRawPoints).toBe(46)
    expect(result.qualityMaxPoints).toBe(60)
  })

  it('uses the highest-scoring High-Priority measure as fallback when no Outcome measure is submitted', () => {
    const data = makeData([
      { measureId: '201', eMeasureUuid: '20000000-0000-4000-8000-000000000201', measureType: 'process', isHighPriority: false },
      { measureId: '202', eMeasureUuid: '20000000-0000-4000-8000-000000000202', measureType: 'process', isHighPriority: false },
      { measureId: '203', eMeasureUuid: '20000000-0000-4000-8000-000000000203', measureType: 'process', isHighPriority: false },
      { measureId: '204', eMeasureUuid: '20000000-0000-4000-8000-000000000204', measureType: 'process', isHighPriority: false },
      { measureId: '205', eMeasureUuid: '20000000-0000-4000-8000-000000000205', measureType: 'process', isHighPriority: false },
      { measureId: '206', eMeasureUuid: '20000000-0000-4000-8000-000000000206', measureType: 'process', isHighPriority: false },
      { measureId: '207', eMeasureUuid: '20000000-0000-4000-8000-000000000207', measureType: 'process', isHighPriority: true },
    ])

    const result = scoreMeasures(
      [
        input('20000000-0000-4000-8000-000000000201', { DENOM: 100, NUMER: 95 }), // 10
        input('20000000-0000-4000-8000-000000000202', { DENOM: 100, NUMER: 90 }), // 10
        input('20000000-0000-4000-8000-000000000203', { DENOM: 100, NUMER: 80 }), // 9
        input('20000000-0000-4000-8000-000000000204', { DENOM: 100, NUMER: 70 }), // 8
        input('20000000-0000-4000-8000-000000000205', { DENOM: 100, NUMER: 60 }), // 7
        input('20000000-0000-4000-8000-000000000206', { DENOM: 100, NUMER: 50 }), // 6 (displaced)
        input('20000000-0000-4000-8000-000000000207', { DENOM: 100, NUMER: 20 }), // 3 (HP fallback)
      ],
      data,
    )

    const byId = new Map(result.measureScores.map((m) => [m.measureId, m]))
    expect(byId.get('207')?.selectionReason).toBe('high-priority-fallback')
    expect(byId.get('207')?.inTopSix).toBe(true)
    expect(byId.get('206')?.selectionReason).toBe('displaced-by-requirement')
    expect(byId.get('206')?.inTopSix).toBe(false)
    expect(result.qualitySelection).toMatchObject({
      hasOutcomeMeasure: false,
      hasHighPriorityMeasure: true,
      usedHighPriorityFallback: true,
      missingOutcomeOrHighPriority: false,
      countedCount: 6,
      extraCount: 1,
    })
    expect(result.qualityRawPoints).toBe(47)
  })

  it('caps counted measures at 5 out of the 60-point denominator when neither Outcome nor High-Priority is submitted', () => {
    const data = makeData([
      { measureId: '301', eMeasureUuid: '30000000-0000-4000-8000-000000000301', measureType: 'process', isHighPriority: false },
      { measureId: '302', eMeasureUuid: '30000000-0000-4000-8000-000000000302', measureType: 'process', isHighPriority: false },
      { measureId: '303', eMeasureUuid: '30000000-0000-4000-8000-000000000303', measureType: 'process', isHighPriority: false },
      { measureId: '304', eMeasureUuid: '30000000-0000-4000-8000-000000000304', measureType: 'process', isHighPriority: false },
      { measureId: '305', eMeasureUuid: '30000000-0000-4000-8000-000000000305', measureType: 'process', isHighPriority: false },
      { measureId: '306', eMeasureUuid: '30000000-0000-4000-8000-000000000306', measureType: 'process', isHighPriority: false },
    ])

    const result = scoreMeasures(
      [
        input('30000000-0000-4000-8000-000000000301', { DENOM: 100, NUMER: 90 }), // 10
        input('30000000-0000-4000-8000-000000000302', { DENOM: 100, NUMER: 80 }), // 9
        input('30000000-0000-4000-8000-000000000303', { DENOM: 100, NUMER: 70 }), // 8
        input('30000000-0000-4000-8000-000000000304', { DENOM: 100, NUMER: 60 }), // 7
        input('30000000-0000-4000-8000-000000000305', { DENOM: 100, NUMER: 50 }), // 6
        input('30000000-0000-4000-8000-000000000306', { DENOM: 100, NUMER: 40 }), // 5 (excluded: missing required slot!)
      ],
      data,
    )

    const byId = new Map(result.measureScores.map((m) => [m.measureId, m]))
    expect(result.qualitySelection).toMatchObject({
      totalSubmitted: 6,
      countedCount: 5,
      extraCount: 1,
      hasOutcomeMeasure: false,
      hasHighPriorityMeasure: false,
      usedHighPriorityFallback: false,
      missingOutcomeOrHighPriority: true,
      requiredMeasureKey: null,
      displacedByRequirementKeys: [],
    })
    expect(byId.get('306')).toMatchObject({ inTopSix: false, rank: 6, selectionReason: 'not-selected-rank' })
    expect(result.qualityRawPoints).toBe(40)
    expect(result.qualityMaxPoints).toBe(60)
  })

  it('excludes zero-denominator, invalid-counts, and ambiguous Outcome measures from the required slot', () => {
    const data = makeData([
      { measureId: '401', eMeasureUuid: '40000000-0000-4000-8000-000000000401', measureType: 'process', isHighPriority: false },
      { measureId: '402', eMeasureUuid: '40000000-0000-4000-8000-000000000402', measureType: 'process', isHighPriority: false },
      { measureId: '403', eMeasureUuid: '40000000-0000-4000-8000-000000000403', measureType: 'process', isHighPriority: false },
      { measureId: '404', eMeasureUuid: '40000000-0000-4000-8000-000000000404', measureType: 'process', isHighPriority: false },
      { measureId: '405', eMeasureUuid: '40000000-0000-4000-8000-000000000405', measureType: 'process', isHighPriority: false },
      { measureId: '406', eMeasureUuid: '40000000-0000-4000-8000-000000000406', measureType: 'process', isHighPriority: false },
      { measureId: '407', eMeasureUuid: '40000000-0000-4000-8000-000000000407', measureType: 'outcome', isHighPriority: false },
      { measureId: '408', eMeasureUuid: '40000000-0000-4000-8000-000000000408', measureType: 'outcome', isHighPriority: false },
      { measureId: '409', eMeasureUuid: '40000000-0000-4000-8000-000000000409', measureType: 'process', isHighPriority: true },
    ])

    // Unscoreable Outcomes (zero-denominator and invalid-counts) fall back to valid HP measure 409.
    const withHpFallback = scoreMeasures(
      [
        input('40000000-0000-4000-8000-000000000401', { DENOM: 100, NUMER: 95 }), // 10
        input('40000000-0000-4000-8000-000000000402', { DENOM: 100, NUMER: 90 }), // 10
        input('40000000-0000-4000-8000-000000000403', { DENOM: 100, NUMER: 80 }), // 9
        input('40000000-0000-4000-8000-000000000404', { DENOM: 100, NUMER: 70 }), // 8
        input('40000000-0000-4000-8000-000000000405', { DENOM: 100, NUMER: 60 }), // 7
        input('40000000-0000-4000-8000-000000000406', { DENOM: 100, NUMER: 50 }), // 6
        input('40000000-0000-4000-8000-000000000407', { DENOM: 0, NUMER: 0 }), // zero-denominator
        input('40000000-0000-4000-8000-000000000408', { DENOM: 100 }), // invalid-counts
        input('40000000-0000-4000-8000-000000000409', { DENOM: 100, NUMER: 20 }), // 3 (valid HP)
      ],
      data,
    )
    const fallbackById = new Map(withHpFallback.measureScores.map((m) => [m.measureId, m]))
    expect(withHpFallback.qualitySelection).toMatchObject({
      hasOutcomeMeasure: false,
      hasHighPriorityMeasure: true,
      usedHighPriorityFallback: true,
      missingOutcomeOrHighPriority: false,
      requiredMeasureKey: '40000000-0000-4000-8000-000000000409#8',
    })
    expect(fallbackById.get('407')?.inTopSix).toBe(false)
    expect(fallbackById.get('408')?.inTopSix).toBe(false)
    expect(fallbackById.get('409')?.selectionReason).toBe('high-priority-fallback')

    // With only zero-denominator / ambiguous Outcomes and no HP, mark missingOutcomeOrHighPriority.
    const missingOnly = scoreMeasures(
      [
        input('40000000-0000-4000-8000-000000000401', { DENOM: 100, NUMER: 95 }),
        input('40000000-0000-4000-8000-000000000402', { DENOM: 100, NUMER: 90 }),
        input('40000000-0000-4000-8000-000000000403', { DENOM: 100, NUMER: 80 }),
        input('40000000-0000-4000-8000-000000000404', { DENOM: 100, NUMER: 70 }),
        input('40000000-0000-4000-8000-000000000405', { DENOM: 100, NUMER: 60 }),
        input('40000000-0000-4000-8000-000000000406', { DENOM: 100, NUMER: 50 }),
        input('40000000-0000-4000-8000-000000000407', { DENOM: 0, NUMER: 0 }),
        input('40000000-0000-4000-8000-000000000408', { DENOM: 100, NUMER: 80 }, true),
      ],
      data,
    )
    expect(missingOnly.qualitySelection).toMatchObject({
      hasOutcomeMeasure: false,
      hasHighPriorityMeasure: false,
      missingOutcomeOrHighPriority: true,
      countedCount: 5,
    })
  })
})

describe('CMS 2026 small-practice bonus and automatic PI reweighting', () => {
  it('resolveEffectiveWeights handles standard, auto-reweight, voluntary PI, and custom overrides', () => {
    expect(resolveEffectiveWeights({})).toEqual({
      weights: DEFAULT_WEIGHTS,
      piReweighted: false,
      piReweightReason: 'standard',
    })
    expect(resolveEffectiveWeights({ smallPractice: true, piSubmitted: false })).toEqual({
      weights: SMALL_PRACTICE_WEIGHTS,
      piReweighted: true,
      piReweightReason: 'small-practice-auto',
    })
    expect(resolveEffectiveWeights({ smallPractice: true, piSubmitted: true })).toEqual({
      weights: DEFAULT_WEIGHTS,
      piReweighted: false,
      piReweightReason: 'small-practice-pi-submitted',
    })
    const custom = { quality: 50, pi: 10, ia: 20, cost: 20 }
    expect(resolveEffectiveWeights({ smallPractice: true, piSubmitted: false, customWeights: custom })).toEqual({
      weights: custom,
      piReweighted: false,
      piReweightReason: 'custom',
    })
    expect(
      resolveEffectiveWeights({ smallPractice: true, piSubmitted: false, customWeights: DEFAULT_WEIGHTS }),
    ).toEqual({
      weights: DEFAULT_WEIGHTS,
      piReweighted: false,
      piReweightReason: 'custom',
    })
    expect(resolveEffectiveWeights({ smallPractice: false, customWeights: DEFAULT_WEIGHTS })).toEqual({
      weights: DEFAULT_WEIGHTS,
      piReweighted: false,
      piReweightReason: 'standard',
    })
  })

  it('awards 0 bonus when 0 quality measures are submitted even in small-practice mode', () => {
    const score = scoreMeasures([], cmsData, { smallPractice: true })

    expect(SMALL_PRACTICE_QUALITY_BONUS).toBe(6)
    expect(score.qualityRawPoints).toBe(0)
    expect(score.smallPracticeBonus).toBe(0)
    expect(score.qualityTotalWithBonus).toBe(0)
    expect(score.qualityCategoryScore).toBe(0)
    expect(score.weightsUsed).toEqual(SMALL_PRACTICE_WEIGHTS)
    expect(score.piReweighted).toBe(true)
    expect(score.piReweightReason).toBe('small-practice-auto')
    // 0*0.4 + 80*0 + 60*0.3 + 70*0.3 = 39
    expect(score.compositeScore).toBe(39)
  })

  it('caps qualityTotalWithBonus at 60 (100%) when Quality is already at 60/60', () => {
    const score = scoreMeasures(
      [
        input(UUID.m001, { DENOM: 50, NUMER: 0 }),
        input(UUID.m005, { DENOM: 100, NUMER: 100 }),
        input(UUID.m377, { DENOM: 100, NUMER: 100 }),
        input(UUID.m134, { DENOM: 100, NUMER: 100 }),
        input(UUID.m143, { DENOM: 50, NUMER: 50 }),
        input(UUID.m236, { DENOM: 100, NUMER: 100 }),
      ],
      cmsData,
      { smallPractice: true },
    )

    expect(score.qualityRawPoints).toBe(60)
    expect(score.smallPracticeBonus).toBe(6)
    expect(score.qualityTotalWithBonus).toBe(60)
    expect(score.qualityCategoryScore).toBe(100)
    expect(score.weightsUsed).toEqual(SMALL_PRACTICE_WEIGHTS)
    // 100*0.4 + 80*0 + 60*0.3 + 70*0.3 = 40 + 18 + 21 = 79
    expect(score.compositeScore).toBe(79)
  })

  it('keeps standard 30/25/15/30 weights when PI is submitted, while still applying the +6 Quality bonus', () => {
    const score = scoreMeasures([input(UUID.m005, { DENOM: 40, NUMER: 36 })], cmsData, {
      smallPractice: true,
      piSubmitted: true,
    })

    expect(score.qualityRawPoints).toBe(9.1)
    expect(score.smallPracticeBonus).toBe(6)
    expect(score.qualityTotalWithBonus).toBe(15.1)
    expect(score.qualityCategoryScore).toBeCloseTo((15.1 / 60) * 100, 4)
    expect(score.weightsUsed).toEqual(DEFAULT_WEIGHTS)
    expect(score.piReweighted).toBe(false)
    expect(score.piReweightReason).toBe('small-practice-pi-submitted')
    // (15.1/60)*100*0.3 + 80*0.25 + 60*0.15 + 70*0.3 = 7.55 + 50 = 57.55
    expect(score.compositeScore).toBeCloseTo(57.55, 4)
  })

  it('respects custom weights in small-practice mode while still applying the +6 Quality bonus', () => {
    const custom = { quality: 50, pi: 10, ia: 20, cost: 20 }
    const score = scoreMeasures([input(UUID.m005, { DENOM: 40, NUMER: 36 })], cmsData, {
      smallPractice: true,
      customWeights: custom,
    })

    expect(score.smallPracticeBonus).toBe(6)
    expect(score.qualityTotalWithBonus).toBe(15.1)
    expect(score.weightsUsed).toEqual(custom)
    expect(score.piReweighted).toBe(false)
    expect(score.piReweightReason).toBe('custom')
    // (15.1/60)*100*0.5 + 80*0.1 + 60*0.2 + 70*0.2 = 12.5833 + 8 + 12 + 14 = 46.5833
    expect(score.compositeScore).toBeCloseTo(46.5833, 4)
  })
})

it('uses independent all-payer coverage for each measure at the 75% boundary', () => {
  const results = scoreMeasures([input(UUID.m005, { DENOM: 100, NUMER: 100 }),
    input(UUID.m236, { DENOM: 100, NUMER: 100 })], cmsData, {
    coverage: { '005': { reported: 7499, eligible: 10000 }, '236': { reported: 75, eligible: 100 } },
  })
  expect(results.measureScores.map(m => m.status)).toEqual(['incomplete-data', 'scored'])
})

it('withholds every multi-rate measure until population mapping is supported', () => {
  const records = Object.values(cmsData.measures).filter(m => m.metricType === 'multiPerformanceRate')
  expect(records).toHaveLength(7)
  for (const record of records) {
    const result = scoreMeasures([input(record.eMeasureUuid, { DENOM: 100, NUMER: 100 })], cmsData)
    expect(result.topSixKeys).toEqual([])
    expect(only(result).status).toBe('ambiguous-multi-strata')
  }
})
