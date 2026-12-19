import {
  type CategoryScore,
  type EcqmData,
  type MeasureRecord,
  type MeasureScore,
  type MeasureScoreStatus,
  type PercentileMap,
  type PopulationCounts,
  type ScoreResult,
  type ScoringOptions,
  type ScoringWeights,
} from './types'

export const QUALITY_WEIGHT_MAX_POINTS = 60 // six measures × 10 points
export const TOP_MEASURE_COUNT = 6
export const DECILE_MIN = 10
export const DECILE_MAX = 90
export const MAX_POINTS_PER_MEASURE = 10
export const TOPPED_OUT_CAP_POINTS = 7
export const SMALL_PRACTICE_FLOOR_POINTS = 3
export const MAX_PAYMENT_ADJUSTMENT = 9

export const DEFAULT_WEIGHTS: ScoringWeights = {
  quality: 30,
  pi: 25,
  ia: 15,
  cost: 30,
}

/**
 * Default category scores used by the demo. Quality is always derived from the
 * parsed QRDA-III file; PI, IA, and Cost are adjustable because a QRDA-III
 * file does not carry those categories.
 */
export const DEFAULT_SCORING_OPTIONS: ScoringOptions = {
  weights: DEFAULT_WEIGHTS,
  piScore: 80,
  iaScore: 60,
  costScore: 70,
  smallPractice: false,
  completenessPercent: 100,
  threshold: 75,
}

export interface ScoringMeasureInput {
  eMeasureUuid: string
  populations: PopulationCounts
  ambiguous?: boolean
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals
  return Math.round((value + Number.EPSILON) * factor) / factor
}

export function getEligible(populations: PopulationCounts): number | null {
  const { DENOM } = populations
  if (typeof DENOM !== 'number' || !Number.isFinite(DENOM)) return null
  const denex = populations.DENEX ?? 0
  const denexcep = populations.DENEXCEP ?? 0
  return DENOM - denex - denexcep
}

export function getRatePercent(populations: PopulationCounts): number | null {
  const eligible = getEligible(populations)
  const numer = populations.NUMER
  if (eligible === null || eligible <= 0 || typeof numer !== 'number' || !Number.isFinite(numer)) {
    return null
  }
  return clamp((numer / eligible) * 100, 0, 100)
}

export function percentileAnchors(percentiles: PercentileMap | null): Array<{ p: number; key: number }> {
  if (!percentiles) return []
  const out: Array<{ p: number; key: number }> = []
  for (let key = DECILE_MIN; key <= DECILE_MAX; key += 10) {
    const value = percentiles[String(key)]
    if (typeof value === 'number' && Number.isFinite(value)) out.push({ p: value, key })
  }
  return out
}

/**
 * Round CMS partial-decile points per the 2026 Quality Benchmarks User Guide:
 * partial points are rounded to the tenths digit between 0.01 and 0.89, and
 * anything at or above 0.9 is truncated to 0.9.
 */
export function cmsPartialPoints(fraction: number): number {
  if (!Number.isFinite(fraction) || fraction <= 0) return 0
  const rounded = Math.round(fraction * 10) / 10
  return Math.min(0.9, Math.max(0, rounded))
}

function percentileValue(percentiles: PercentileMap | null, key: number): number | null {
  if (!percentiles) return null
  const value = percentiles[String(key)]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/**
 * Convert a performance rate (0-100) to CMS achievement points using the
 * 2026 Quality Benchmarks User Guide methodology (pages 17 and 23):
 *
 *   Achievement points = X + (q - a) / (b - a)
 *
 * where X is the decile number, q is the performance rate, a is the bottom of
 * the decile range, and b is the bottom of the next decile range. Decile 10
 * earns a full 10 points. The 1st and 99th percentiles bound Decile 1; rates
 * beyond them earn the 1-point floor. Inverse measures mirror the bands.
 *
 * Returns a value from 1 to 10. When no usable benchmark anchors exist the
 * function returns 0 so callers do not invent points.
 */
export function pointsFromPercentiles(
  ratePercent: number,
  percentiles: PercentileMap | null,
  isInverse: boolean,
): number {
  if (!percentiles || !Number.isFinite(ratePercent)) return 0
  const rate = clamp(ratePercent, 0, 100)
  const p10 = percentileValue(percentiles, 10)
  const p90 = percentileValue(percentiles, 90)
  if (p10 === null || p90 === null) return 0

  if (!isInverse) {
    const p1 = percentileValue(percentiles, 1)

    // Decile 10: at or above the 90th percentile earns the full 10 points.
    if (rate >= p90) return MAX_POINTS_PER_MEASURE

    // Below Decile 1 (below the 1st percentile, or 0 when absent) earns the floor.
    const firstBound = p1 ?? 0
    if (rate < firstBound) return 1

    // Decile 1 spans p1..p10; Decile 2 spans p10..p20; ... Decile 9 spans p80..p90.
    if (rate < p10) {
      const span = p10 - firstBound
      if (span <= 0) return 1
      return clamp(1 + cmsPartialPoints((rate - firstBound) / span), 1, 9.9)
    }

    for (let d = 2; d <= 9; d += 1) {
      const a = percentileValue(percentiles, (d - 1) * 10)
      const b = percentileValue(percentiles, d * 10)
      if (a === null || b === null) continue
      if (rate >= a && rate < b) {
        const span = b - a
        if (span <= 0) continue
        return clamp(d + cmsPartialPoints((rate - a) / span), d, d + 0.9)
      }
    }
    // Fallback for unusual duplicate/omitted anchors: clamp to the floor.
    return 1
  }

  // Inverse measures: lower rates are better and the deciles are mirrored.
  const p99 = percentileValue(percentiles, 99) ?? 100

  // Decile 10 (best): at or below the 10th percentile earns 10 points.
  if (rate <= p10) return MAX_POINTS_PER_MEASURE

  // Worse than Decile 1 (above the 99th percentile) earns the 1-point floor.
  if (rate > p99) return 1

  // Decile d (1 worst .. 9 best):
  //   d=1 spans (p90, p99]; d=2 spans (p80, p90]; ... d=9 spans (p10, p20].
  //   points = d + (upperBound - rate) / (upperBound - betterBound)
  for (let d = 1; d <= 9; d += 1) {
    const upper = d === 1 ? p99 : percentileValue(percentiles, 100 - (d - 1) * 10)
    const better = percentileValue(percentiles, 100 - d * 10)
    if (upper === null || better === null) continue
    if (rate <= upper && rate > better) {
      const span = upper - better
      if (span <= 0) continue
      return clamp(d + cmsPartialPoints((upper - rate) / span), d, d + 0.9)
    }
  }
  return 1
}

export interface NormalizedWeights {
  weights: ScoringWeights
  normalized: boolean
  sum: number
}

export function normalizeWeights(input: ScoringWeights): NormalizedWeights {
  const safe = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0)
  const raw: ScoringWeights = {
    quality: safe(input.quality),
    pi: safe(input.pi),
    ia: safe(input.ia),
    cost: safe(input.cost),
  }
  const sum = raw.quality + raw.pi + raw.ia + raw.cost
  if (sum <= 0) {
    return { weights: { ...DEFAULT_WEIGHTS }, normalized: true, sum: 0 }
  }
  const normalized = Math.abs(sum - 100) > 1e-9
  return { weights: raw, normalized, sum }
}

/**
 * CMS MIPS payment adjustment (2026-style):
 *  - 75% threshold = 0%
 *  - linear down to -9% at one quarter of the threshold (18.75 for a 75 threshold)
 *  - flat -9% below that point
 *  - linear up to +9% at 100 (positive side is subject to budget neutrality)
 */
export function paymentAdjustmentPercent(score: number, threshold: number): number {
  const s = clamp(score, 0, 100)
  if (s >= threshold) {
    const span = Math.max(1e-9, 100 - threshold)
    return clamp(((s - threshold) / span) * MAX_PAYMENT_ADJUSTMENT, 0, MAX_PAYMENT_ADJUSTMENT)
  }
  const floorPoint = threshold * 0.25
  if (s <= floorPoint) return -MAX_PAYMENT_ADJUSTMENT
  const span = Math.max(1e-9, threshold - floorPoint)
  return clamp(-((threshold - s) / span) * MAX_PAYMENT_ADJUSTMENT, -MAX_PAYMENT_ADJUSTMENT, 0)
}

function buildMeasureScore(
  input: ScoringMeasureInput,
  index: number,
  record: MeasureRecord | undefined,
  data: EcqmData,
  options: ScoringOptions,
): MeasureScore {
  const meta = data._meta
  const scoreKey = `${input.eMeasureUuid}#${index}`
  const base: MeasureScore = {
    scoreKey,
    uuid: input.eMeasureUuid,
    measureId: record?.measureId ?? null,
    cmsId: record?.cmsId ?? null,
    title: record?.title ?? `Unknown eCQM ${input.eMeasureUuid}`,
    populations: { ...input.populations },
    eligible: null,
    numerator: null,
    ratePercent: null,
    points: 0,
    uncappedPoints: 0,
    cappedByToppedOut: false,
    status: 'invalid-counts',
    inTopSix: false,
    rank: null,
    isInverse: record?.isInverse ?? false,
    isHighPriority: record?.isHighPriority ?? false,
    isCapped: record?.isCapped ?? false,
    isToppedOut: record?.isToppedOut ?? false,
    benchmarkYear: record?.benchmarkYear ?? null,
    measureType: record?.measureType ?? null,
    notes: [],
  }

  if (!record) {
    return { ...base, status: 'unknown-measure', notes: ['eMeasureUuid is not in the CMS benchmark file.'] }
  }

  const { DENOM, NUMER } = input.populations
  const denex = input.populations.DENEX ?? 0
  const denexcep = input.populations.DENEXCEP ?? 0

  if (
    typeof DENOM !== 'number' ||
    !Number.isFinite(DENOM) ||
    typeof NUMER !== 'number' ||
    !Number.isFinite(NUMER)
  ) {
    return {
      ...base,
      status: 'invalid-counts',
      notes: ['DENOM and NUMER must both be present to score this measure.'],
    }
  }

  const eligible = DENOM - denex - denexcep
  const notes = [...base.notes]

  if (eligible <= 0) {
    return {
      ...base,
      eligible,
      numerator: NUMER,
      ratePercent: null,
      status: 'zero-denominator',
      notes: ['Eligible denominator (DENOM - DENEX - DENEXCEP) is 0 or less; no rate can be scored.'],
    }
  }

  const rawRate = (NUMER / eligible) * 100
  const ratePercent = clamp(rawRate, 0, 100)
  if (rawRate > 100) notes.push('NUMER exceeded the eligible denominator; the rate was clamped to 100% for scoring.')
  if (rawRate < 0) notes.push('NUMER was negative; the rate was clamped to 0% for scoring.')

  const withRate: MeasureScore = { ...base, eligible, numerator: NUMER, ratePercent, notes }

  const floor = options.smallPractice ? SMALL_PRACTICE_FLOOR_POINTS : 0
  const floorNote = options.smallPractice
    ? 'Small-practice 3-point floor applied (demo toggle).'
    : 'Scores 0 points outside small-practice mode.'

  if (input.ambiguous) {
    return {
      ...withRate,
      status: 'ambiguous-multi-strata',
      points: 0,
      notes: [...notes, 'Multiple organizers share this UUID; counts are not combined and no points are awarded.'],
    }
  }

  const completeness = clamp(options.completenessPercent, 0, 100)
  if (completeness < meta.dataCompletenessThreshold) {
    return {
      ...withRate,
      status: 'incomplete-data',
      points: floor,
      notes: [
        ...notes,
        `Assumed data completeness ${completeness}% is below the ${meta.dataCompletenessThreshold}% threshold. ${floorNote}`,
      ],
    }
  }

  if (eligible < meta.caseMinimum) {
    return {
      ...withRate,
      status: 'below-case-minimum',
      points: floor,
      notes: [
        ...notes,
        `Eligible denominator ${eligible} is below the ${meta.caseMinimum}-patient case minimum. ${floorNote}`,
      ],
    }
  }

  if (record.benchmarkStatus === 'no-benchmark' || !record.percentiles) {
    return {
      ...withRate,
      status: 'no-benchmark',
      points: floor,
      notes: [
        ...notes,
        `No CMS ${meta.measureYear} EHR benchmark exists for this eCQM. ${floorNote}`,
      ],
    }
  }

  const uncapped = pointsFromPercentiles(ratePercent, record.percentiles, record.isInverse)
  let points = uncapped
  let cappedByToppedOut = false

  if (record.isCapped && points > TOPPED_OUT_CAP_POINTS) {
    points = TOPPED_OUT_CAP_POINTS
    cappedByToppedOut = true
    notes.push(
      `Topped-out 7.0-point cap applied (isToppedOutByProgram=true, cap not removed for electronicHealthRecord).`,
    )
  }

  return {
    ...withRate,
    status: 'scored',
    points: roundTo(points, 4),
    uncappedPoints: roundTo(uncapped, 4),
    cappedByToppedOut,
    notes,
  }
}

export function lookupMeasureRecord(data: EcqmData, eMeasureUuid: string): MeasureRecord | undefined {
  return data.measures[eMeasureUuid] ?? data.measures[eMeasureUuid.toUpperCase()]
}

function statusIsFloor(status: MeasureScoreStatus): boolean {
  return status === 'below-case-minimum' || status === 'incomplete-data' || status === 'no-benchmark'
}

export function scoreMeasures(
  inputs: ScoringMeasureInput[],
  data: EcqmData,
  optionsInput: Partial<ScoringOptions> = {},
): ScoreResult {
  const options: ScoringOptions = {
    ...DEFAULT_SCORING_OPTIONS,
    ...optionsInput,
    weights: optionsInput.weights ?? DEFAULT_SCORING_OPTIONS.weights,
  }
  const threshold = Number.isFinite(options.threshold) ? options.threshold : data._meta.performanceThreshold
  const completenessPercent = clamp(options.completenessPercent, 0, 100)
  const smallPractice = Boolean(options.smallPractice)

  const scores = inputs.map((input, index) =>
    buildMeasureScore(
      input,
      index,
      lookupMeasureRecord(data, input.eMeasureUuid),
      data,
      { ...options, threshold, completenessPercent, smallPractice },
    ),
  )

  // Keep floors accurate even when smallPractice is toggled off/on via partial options.
  // (buildMeasureScore already applied options.smallPractice.)

  // Top-6 selection: highest points first, deterministic tie-break.
  const order = scores
    .map((score, index) => ({ score, index }))
    .sort((a, b) => {
      if (b.score.points !== a.score.points) return b.score.points - a.score.points
      const aid = a.score.measureId ?? a.score.uuid
      const bid = b.score.measureId ?? b.score.uuid
      if (aid !== bid) return aid < bid ? -1 : 1
      return a.index - b.index
    })

  const topKeys = new Set(order.slice(0, TOP_MEASURE_COUNT).map((entry) => entry.score.scoreKey))
  const rankByKey = new Map<string, number>()
  order.forEach((entry, i) => {
    rankByKey.set(entry.score.scoreKey, i + 1)
  })

  const finalScores = scores.map((score) => ({
    ...score,
    inTopSix: topKeys.has(score.scoreKey),
    rank: rankByKey.get(score.scoreKey) ?? null,
  }))

  const qualityRaw = roundTo(
    finalScores.filter((s) => s.inTopSix).reduce((sum, s) => sum + s.points, 0),
    4,
  )
  const qualityCategoryScore = clamp(
    (qualityRaw / QUALITY_WEIGHT_MAX_POINTS) * 100,
    0,
    100,
  )

  const { weights, normalized, sum } = normalizeWeights(options.weights)
  const divisor = sum > 0 ? sum : 100
  const pw = {
    quality: weights.quality / divisor,
    pi: weights.pi / divisor,
    ia: weights.ia / divisor,
    cost: weights.cost / divisor,
  }

  const piScore = clamp(options.piScore, 0, 100)
  const iaScore = clamp(options.iaScore, 0, 100)
  const costScore = clamp(options.costScore, 0, 100)

  const category = (score: number, weightPercent: number, share: number): CategoryScore => ({
    score: roundTo(score, 4),
    weight: roundTo(weightPercent, 4),
    weightedPoints: roundTo(score * share, 4),
  })

  const categories = {
    quality: category(qualityCategoryScore, weights.quality, pw.quality),
    pi: category(piScore, weights.pi, pw.pi),
    ia: category(iaScore, weights.ia, pw.ia),
    cost: category(costScore, weights.cost, pw.cost),
  }

  const composite =
    qualityCategoryScore * pw.quality + piScore * pw.pi + iaScore * pw.ia + costScore * pw.cost
  const compositeScore = roundTo(clamp(composite, 0, 100), 4)

  return {
    measureScores: finalScores,
    topSixKeys: order.slice(0, TOP_MEASURE_COUNT).map((e) => e.score.scoreKey),
    qualityRawPoints: qualityRaw,
    qualityMaxPoints: QUALITY_WEIGHT_MAX_POINTS,
    qualityCategoryScore: roundTo(qualityCategoryScore, 4),
    categories,
    compositeScore,
    threshold,
    aboveThreshold: compositeScore >= threshold,
    gapToThreshold: roundTo(threshold - compositeScore, 4),
    paymentAdjustmentPercent: roundTo(paymentAdjustmentPercent(compositeScore, threshold), 4),
    weightsUsed: weights,
    weightsNormalized: normalized,
    smallPractice,
    completenessPercent,
  }
}

export { statusIsFloor }
