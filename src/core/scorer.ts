import {
  type CategoryScore,
  type EcqmData,
  type MeasureRecord,
  type MeasureScore,
  type MeasureScoreStatus,
  type MeasureSelectionReason,
  type PercentileMap,
  type PiReweightReason,
  type PopulationCounts,
  type QualitySelectionSummary,
  type ScoreResult,
  type ScoringOptions,
  type ScoringWeights,
} from './types'

export function validCoverage(pair: { reported: number; eligible: number }): boolean {
  return Number.isSafeInteger(pair.reported) && Number.isSafeInteger(pair.eligible) &&
    pair.eligible > 0 && pair.reported >= 0 && pair.reported <= pair.eligible
}

export const QUALITY_WEIGHT_MAX_POINTS = 60 // six measures × 10 points
export const TOP_MEASURE_COUNT = 6
export const DECILE_MIN = 10
export const DECILE_MAX = 90
export const MAX_POINTS_PER_MEASURE = 10
export const TOPPED_OUT_CAP_POINTS = 7
export const SMALL_PRACTICE_FLOOR_POINTS = 3
export const SMALL_PRACTICE_QUALITY_BONUS = 6
export const MAX_PAYMENT_ADJUSTMENT = 9

export const DEFAULT_WEIGHTS: ScoringWeights = {
  quality: 30,
  pi: 25,
  ia: 15,
  cost: 30,
}

export const SMALL_PRACTICE_WEIGHTS: ScoringWeights = {
  quality: 40,
  pi: 0,
  ia: 30,
  cost: 30,
}

export interface EffectiveWeightsResolution {
  weights: ScoringWeights
  piReweighted: boolean
  piReweightReason: PiReweightReason
}

function weightsMatch(a: ScoringWeights, b: ScoringWeights): boolean {
  return (
    Math.abs(a.quality - b.quality) < 1e-9 &&
    Math.abs(a.pi - b.pi) < 1e-9 &&
    Math.abs(a.ia - b.ia) < 1e-9 &&
    Math.abs(a.cost - b.cost) < 1e-9
  )
}

/**
 * Resolve effective CMS 2026 category weights.
 * Explicit custom weights always win. Otherwise small practices without PI data
 * qualifying for scoring shift to 40 / 0 / 30 / 30; a qualifying PI submission keeps
 * the standard 30 / 25 / 15 / 30 weights.
 */
export function resolveEffectiveWeights(options: {
  smallPractice?: boolean
  piSubmitted?: boolean
  customWeights?: ScoringWeights | null
}): EffectiveWeightsResolution {
  const smallPractice = Boolean(options.smallPractice)
  const piSubmitted = Boolean(options.piSubmitted)
  const customWeights = options.customWeights ?? null

  if (customWeights !== null) {
    if (!smallPractice && weightsMatch(customWeights, DEFAULT_WEIGHTS)) {
      return {
        weights: { ...DEFAULT_WEIGHTS },
        piReweighted: false,
        piReweightReason: 'standard',
      }
    }
    return {
      weights: { ...customWeights },
      piReweighted: false,
      piReweightReason: 'custom',
    }
  }

  if (smallPractice && !piSubmitted) {
    return {
      weights: { ...SMALL_PRACTICE_WEIGHTS },
      piReweighted: true,
      piReweightReason: 'small-practice-auto',
    }
  }

  if (smallPractice && piSubmitted) {
    return {
      weights: { ...DEFAULT_WEIGHTS },
      piReweighted: false,
      piReweightReason: 'small-practice-pi-submitted',
    }
  }

  return {
    weights: { ...DEFAULT_WEIGHTS },
    piReweighted: false,
    piReweightReason: 'standard',
  }
}

/**
 * Default category scores used by the demo. Quality is always derived from the
 * parsed file. PI and IA may be reported separately. CMS calculates Cost.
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
  if (![DENOM, denex, denexcep].every((n) => Number.isSafeInteger(n) && n >= 0)) return null
  const eligible = DENOM - denex - denexcep
  return eligible < 0 ? null : eligible
}

export function getRatePercent(populations: PopulationCounts): number | null {
  const eligible = getEligible(populations)
  const numer = populations.NUMER
  if (eligible === null || eligible <= 0 || typeof numer !== 'number' || !Number.isFinite(numer)) {
    return null
  }
  if (!Number.isSafeInteger(numer) || numer < 0 || numer > eligible) return null
  return (numer / eligible) * 100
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
 *  - CMS determines positive adjustments through budget-neutral scaling.
 */
export function paymentAdjustmentPercent(score: number, threshold: number): number | null {
  const s = clamp(score, 0, 100)
  if (s > threshold) return null
  if (s === threshold) return 0
  const floorPoint = threshold * 0.25
  if (s <= floorPoint) return -MAX_PAYMENT_ADJUSTMENT
  const span = Math.max(1e-9, threshold - floorPoint)
  return clamp(-((threshold - s) / span) * MAX_PAYMENT_ADJUSTMENT, -MAX_PAYMENT_ADJUSTMENT, 0)
}

const OUTCOME_MEASURE_TYPES = new Set([
  'outcome',
  'intermediateoutcome',
  'patientreportedoutcome',
  'patientreportedoutcomeperformance',
])

/**
 * Grounded in the CMS 2026 eCQM `measureType` values observed in
 * public/data/ecqm-compact.json (`process`, `outcome`, `intermediateOutcome`,
 * `patientReportedOutcome`) plus the standard CMS PRO-PM alias.
 */
export function isOutcomeMeasureType(measureType: string | null): boolean {
  if (!measureType) return false
  const normalized = measureType.trim().toLowerCase().replace(/[\s_-]+/g, '')
  return OUTCOME_MEASURE_TYPES.has(normalized)
}

function compareMeasureEntries(
  a: { score: MeasureScore; index: number },
  b: { score: MeasureScore; index: number },
): number {
  if (b.score.points !== a.score.points) return b.score.points - a.score.points
  const aid = a.score.measureId ?? a.score.uuid
  const bid = b.score.measureId ?? b.score.uuid
  const cmp = aid.localeCompare(bid, undefined, { numeric: true })
  if (cmp !== 0) return cmp
  return a.index - b.index
}

function formatMeasureLabel(score: MeasureScore): string {
  return score.measureId ?? score.cmsId ?? score.uuid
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
    isOutcome: isOutcomeMeasureType(record?.measureType ?? null),
    selectionReason: 'not-selected-rank',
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

  const eligible = getEligible(input.populations)
  if (eligible === null || !Number.isSafeInteger(NUMER) || NUMER < 0 || NUMER > eligible) {
    return { ...base, status: 'invalid-counts', notes: ['Population counts must be nonnegative whole numbers, and NUMER cannot exceed the eligible denominator.'] }
  }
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

  const ratePercent = (NUMER / eligible) * 100

  const withRate: MeasureScore = { ...base, eligible, numerator: NUMER, ratePercent, notes }

  const floor = options.smallPractice ? SMALL_PRACTICE_FLOOR_POINTS : 0
  const floorNote = options.smallPractice
    ? 'Small-practice 3-point floor applied (demo toggle).'
    : 'Scores 0 points outside small-practice mode.'

  if (input.ambiguous || record.metricType === 'multiPerformanceRate') {
    return {
      ...withRate,
      status: 'ambiguous-multi-strata',
      points: 0,
      notes: [...notes, 'A unique scoring rate cannot be established for this measure.'],
    }
  }

  const coverage = options.coverage?.[record.measureId]
  const completeness = coverage && validCoverage(coverage)
    ? (coverage.reported / coverage.eligible) * 100
    : clamp(options.completenessPercent, 0, 100)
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
        `No historical CMS ${meta.measureYear} EHR benchmark is available; a performance-period benchmark may later be established. This estimate is provisional. ${floorNote}`,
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
  const piSubmitted = Boolean(options.piSubmitted)
  const resolvedWeights = resolveEffectiveWeights({
    smallPractice,
    piSubmitted,
    customWeights:
      optionsInput.customWeights !== undefined
        ? optionsInput.customWeights
        : (optionsInput.weights ?? null),
  })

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

  // CMS 2026 Top-6 Quality selection (42 CFR § 414.1380):
  // 1. Prefer the highest-scoring Outcome measure as the required slot.
  // 2. Otherwise fall back to the highest-scoring High-Priority measure.
  // 3. If neither is present (and at least one measure was submitted), at most
  //    5 measures count and the missing required slot scores 0 (denominator stays 60).
  const indexed = scores.map((score, index) => ({ score, index }))
  const seen = new Set<string>()
  const pureOrder = [...indexed].sort(compareMeasureEntries).filter(({ score }) => {
    if (['invalid-counts', 'zero-denominator', 'ambiguous-multi-strata', 'unknown-measure'].includes(score.status)) return false
    const id = score.measureId ?? score.uuid.toUpperCase()
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
  const pureTopSixKeys = new Set(pureOrder.slice(0, TOP_MEASURE_COUNT).map((entry) => entry.score.scoreKey))

  const isSlotEligible = (score: MeasureScore): boolean =>
    score.status !== 'invalid-counts' &&
    score.status !== 'zero-denominator' &&
    score.status !== 'ambiguous-multi-strata'

  const outcomeEntries = pureOrder.filter((entry) => entry.score.isOutcome && isSlotEligible(entry.score))
  const highPriorityEntries = pureOrder.filter(
    (entry) => entry.score.isHighPriority && isSlotEligible(entry.score),
  )
  const hasOutcomeMeasure = outcomeEntries.length > 0
  const hasHighPriorityMeasure = highPriorityEntries.length > 0

  let requiredEntry: { score: MeasureScore; index: number } | null = null
  let requiredReason: MeasureSelectionReason = 'top-score'
  let usedHighPriorityFallback = false
  let missingOutcomeOrHighPriority = false
  let maxCounted = TOP_MEASURE_COUNT

  if (hasOutcomeMeasure) {
    requiredEntry = outcomeEntries[0]
    requiredReason = 'outcome-required'
  } else if (hasHighPriorityMeasure) {
    requiredEntry = highPriorityEntries[0]
    requiredReason = 'high-priority-fallback'
    usedHighPriorityFallback = true
  } else if (scores.length > 0) {
    missingOutcomeOrHighPriority = true
    maxCounted = TOP_MEASURE_COUNT - 1
  }

  const countedEntries = requiredEntry
    ? [
        requiredEntry,
        ...pureOrder
          .filter((entry) => entry.score.scoreKey !== requiredEntry.score.scoreKey)
          .slice(0, maxCounted - 1),
      ].sort(compareMeasureEntries)
    : pureOrder.slice(0, maxCounted)

  const countedKeys = new Set(countedEntries.map((entry) => entry.score.scoreKey))
  const extraEntries = indexed.filter((entry) => !countedKeys.has(entry.score.scoreKey)).sort(compareMeasureEntries)

  const displacedByRequirementKeys =
    requiredEntry && !pureTopSixKeys.has(requiredEntry.score.scoreKey)
      ? pureOrder
          .slice(0, TOP_MEASURE_COUNT)
          .filter((entry) => !countedKeys.has(entry.score.scoreKey))
          .map((entry) => entry.score.scoreKey)
      : []
  const displacedSet = new Set(displacedByRequirementKeys)

  const rankByKey = new Map<string, number>()
  const reasonByKey = new Map<string, MeasureSelectionReason>()
  countedEntries.forEach((entry, i) => {
    rankByKey.set(entry.score.scoreKey, i + 1)
    reasonByKey.set(
      entry.score.scoreKey,
      requiredEntry && entry.score.scoreKey === requiredEntry.score.scoreKey ? requiredReason : 'top-score',
    )
  })
  extraEntries.forEach((entry, i) => {
    rankByKey.set(entry.score.scoreKey, countedEntries.length + i + 1)
    reasonByKey.set(
      entry.score.scoreKey,
      displacedSet.has(entry.score.scoreKey) ? 'displaced-by-requirement' : 'not-selected-rank',
    )
  })

  const finalScores = scores.map((score) => ({
    ...score,
    inTopSix: countedKeys.has(score.scoreKey),
    rank: rankByKey.get(score.scoreKey) ?? null,
    selectionReason: reasonByKey.get(score.scoreKey) ?? 'not-selected-rank',
  }))

  let selectionRuleNote: string
  if (scores.length === 0) {
    selectionRuleNote = 'No Quality measures submitted.'
  } else if (requiredEntry && requiredReason === 'outcome-required') {
    const reqLabel = formatMeasureLabel(requiredEntry.score)
    const displacedNote =
      displacedByRequirementKeys.length > 0
        ? ` Displaced ${displacedByRequirementKeys.map((k) => {
            const m = scores.find((s) => s.scoreKey === k)
            return m ? formatMeasureLabel(m) : k
          }).join(', ')} from pure top-6 ranking.`
        : ''
    selectionRuleNote = `Outcome measure ${reqLabel} satisfies the required Outcome/High-Priority slot; remaining top ${Math.max(0, countedEntries.length - 1)} measure(s) fill the counted set.${displacedNote}`
  } else if (requiredEntry && requiredReason === 'high-priority-fallback') {
    const reqLabel = formatMeasureLabel(requiredEntry.score)
    const displacedNote =
      displacedByRequirementKeys.length > 0
        ? ` Displaced ${displacedByRequirementKeys.map((k) => {
            const m = scores.find((s) => s.scoreKey === k)
            return m ? formatMeasureLabel(m) : k
          }).join(', ')} from pure top-6 ranking.`
        : ''
    selectionRuleNote = `No Outcome measure submitted; High-Priority measure ${reqLabel} satisfies the required slot as fallback.${displacedNote}`
  } else {
    selectionRuleNote =
      'No Outcome or High-Priority measure submitted. At most 5 measures count; the missing required slot scores 0 against the 60-point denominator.'
  }

  const qualitySelection: QualitySelectionSummary = {
    totalSubmitted: scores.length,
    countedCount: countedEntries.length,
    extraCount: Math.max(0, scores.length - countedEntries.length),
    hasOutcomeMeasure,
    hasHighPriorityMeasure,
    usedHighPriorityFallback,
    missingOutcomeOrHighPriority,
    requiredMeasureKey: requiredEntry ? requiredEntry.score.scoreKey : null,
    displacedByRequirementKeys,
    selectionRuleNote,
  }

  const qualityRaw = roundTo(
    finalScores.filter((s) => s.inTopSix).reduce((sum, s) => sum + s.points, 0),
    4,
  )
  const smallPracticeBonus = smallPractice && countedEntries.length > 0 ? SMALL_PRACTICE_QUALITY_BONUS : 0
  const qualityTotalWithBonus = Math.min(
    QUALITY_WEIGHT_MAX_POINTS,
    roundTo(qualityRaw + smallPracticeBonus, 4),
  )
  const qualityCategoryScore = clamp(
    (qualityTotalWithBonus / QUALITY_WEIGHT_MAX_POINTS) * 100,
    0,
    100,
  )

  const { weights, normalized, sum } = normalizeWeights(resolvedWeights.weights)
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
  const adjustment = paymentAdjustmentPercent(compositeScore, threshold)

  return {
    measureScores: finalScores,
    topSixKeys: countedEntries.map((e) => e.score.scoreKey),
    qualitySelection,
    qualityRawPoints: qualityRaw,
    smallPracticeBonus,
    qualityTotalWithBonus,
    qualityMaxPoints: QUALITY_WEIGHT_MAX_POINTS,
    qualityCategoryScore: roundTo(qualityCategoryScore, 4),
    categories,
    compositeScore,
    threshold,
    aboveThreshold: compositeScore >= threshold,
    gapToThreshold: roundTo(threshold - compositeScore, 4),
    paymentAdjustmentPercent: adjustment === null ? null : roundTo(adjustment, 4),
    weightsUsed: weights,
    weightsNormalized: normalized,
    piReweighted: resolvedWeights.piReweighted,
    piReweightReason: resolvedWeights.piReweightReason,
    smallPractice,
    completenessPercent,
  }
}

export { statusIsFloor }
