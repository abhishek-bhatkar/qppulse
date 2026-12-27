import {
  clamp,
  getEligible,
  lookupMeasureRecord,
  roundTo,
  scoreMeasures,
  type ScoringMeasureInput,
} from './scorer'
import type {
  EcqmData,
  MeasureRecord,
  MeasureScore,
  PopulationCounts,
  RoiEntry,
  RoiSummary,
  ScoringOptions,
  SimulatedMeasure,
  SimulationAdjustment,
  SimulationResult,
  ScoreResult,
} from './types'

export interface ClosureResult {
  populations: PopulationCounts
  requested: number
  applied: number
  /** Maximum positive closures available from the input state. */
  maxClosures: number
  /** Minimum (negative) adjustment available from the input state. */
  minClosures: number
}

/**
 * Apply integer care-gap closures to one measure's populations.
 * Direct measures: NUMER += k. Inverse measures: NUMER -= k.
 * Result is clamped to [0, eligible] where eligible = DENOM - DENEX - DENEXCEP.
 */
export function applyClosures(
  populations: PopulationCounts,
  deltaRequested: number,
  record: MeasureRecord | undefined,
): ClosureResult {
  const numer = populations.NUMER
  const eligible = getEligible(populations)
  const requested = Number.isFinite(deltaRequested) ? Math.trunc(deltaRequested) : 0

  if (typeof numer !== 'number' || !Number.isSafeInteger(numer) || eligible === null || eligible <= 0 || numer < 0 || numer > eligible) {
    return {
      populations: { ...populations },
      requested,
      applied: 0,
      maxClosures: 0,
      minClosures: 0,
    }
  }

  const isInverse = record?.isInverse ?? false
  const maxClosures = isInverse ? numer : eligible - numer
  const minClosures = isInverse ? numer - eligible : 0 - numer
  const applied = clamp(requested, minClosures, maxClosures)
  const nextNumer = clamp(isInverse ? numer - applied : numer + applied, 0, eligible)

  return {
    populations: { ...populations, NUMER: nextNumer },
    requested,
    applied,
    maxClosures,
    minClosures,
  }
}

function isScoreableStatus(score: MeasureScore): boolean {
  return score.status === 'scored'
}

/**
 * Simulate care-gap closures and re-score with the exact same scorer.
 * Top-6 selection and composite are recomputed live.
 */
export function simulate(
  inputs: ScoringMeasureInput[],
  data: EcqmData,
  adjustments: SimulationAdjustment,
  options: Partial<ScoringOptions> = {},
  originalBaseline?: ScoreResult,
): SimulationResult {
  const baseline = originalBaseline ?? scoreMeasures(inputs, data, options)

  const adjustedInputs: ScoringMeasureInput[] = inputs.map((input, index) => {
    const key = `${input.eMeasureUuid}#${index}`
    const record = lookupMeasureRecord(data, input.eMeasureUuid)
    const res = applyClosures(input.populations, adjustments[key] ?? 0, record)
    return {
      ...input,
      populations: res.populations,
    }
  })

  const score = scoreMeasures(adjustedInputs, data, options)
  const baselineKeys = new Set(baseline.topSixKeys)
  const simKeys = new Set(score.topSixKeys)

  const measures: SimulatedMeasure[] = score.measureScores.map((ms, index) => {
    const input = inputs[index]
    const record = lookupMeasureRecord(data, input.eMeasureUuid)
    const res = applyClosures(input.populations, adjustments[ms.scoreKey] ?? 0, record)
    return {
      ...ms,
      appliedClosures: res.applied,
      requestedClosures: res.requested,
      maxClosures: res.maxClosures,
      basePopulations: { ...input.populations },
    }
  })

  return {
    score,
    baseline,
    measures,
    compositeDelta: roundTo(score.compositeScore - baseline.compositeScore, 4),
    topSixChanged: baseline.topSixKeys.some((k, i) => score.topSixKeys[i] !== k) || baseline.topSixKeys.length !== score.topSixKeys.length,
    enteredTopSix: score.topSixKeys.filter((k) => !baselineKeys.has(k)),
    leftTopSix: baseline.topSixKeys.filter((k) => !simKeys.has(k)),
  }
}

function singleMeasurePoints(
  populations: PopulationCounts,
  uuid: string,
  data: EcqmData,
  options: Partial<ScoringOptions>,
): number {
  const result = scoreMeasures([{ eMeasureUuid: uuid, populations }], data, options)
  return result.measureScores[0]?.points ?? 0
}

function findMinClosures(
  currentPopulations: PopulationCounts,
  uuid: string,
  record: MeasureRecord | undefined,
  data: EcqmData,
  options: Partial<ScoringOptions>,
  basePoints: number,
  maxRemaining: number,
  target: number,
): number | null {
  if (maxRemaining <= 0) return null

  const gainAt = (k: number): number => {
    const res = applyClosures(currentPopulations, k, record)
    return singleMeasurePoints(res.populations, uuid, data, options) - basePoints
  }

  if (gainAt(maxRemaining) + 1e-6 < target) return null

  let lo = 1
  let hi = maxRemaining
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (gainAt(mid) + 1e-6 >= target) hi = mid
    else lo = mid + 1
  }
  return lo
}

/**
 * ROI ranker: minimum integer patient closures needed for +0.5 and +1.0 raw
 * measure points, and the composite gain from applying that closure alone.
 */
export function rankRoi(
  inputs: ScoringMeasureInput[],
  data: EcqmData,
  adjustments: SimulationAdjustment,
  options: Partial<ScoringOptions> = {},
): RoiSummary {
  const current = simulate(inputs, data, adjustments, options)
  const currentScore = current.score
  const entries: RoiEntry[] = []

  for (let index = 0; index < inputs.length; index += 1) {
    const input = inputs[index]
    const key = `${input.eMeasureUuid}#${index}`
    const record = lookupMeasureRecord(data, input.eMeasureUuid)
    const baseState = applyClosures(input.populations, adjustments[key] ?? 0, record)
    const currentPopulations = baseState.populations
    const baseMeasure = currentScore.measureScores[index]
    const basePoints = baseMeasure?.points ?? 0
    const inTopSix = baseMeasure?.inTopSix ?? false
    const maxRemaining = applyClosures(currentPopulations, 0, record).maxClosures

    const baseEntry: Omit<RoiEntry, 'status' | 'reason' | 'maxClosuresRemaining'> = {
      scoreKey: key,
      measureId: baseMeasure?.measureId ?? record?.measureId ?? null,
      title: baseMeasure?.title ?? record?.title ?? input.eMeasureUuid,
      inTopSix,
      basePoints,
      recommendedPoints: basePoints,
      maxPoints: basePoints,
      closuresForHalfPoint: null,
      closuresForOnePoint: null,
      compositeDeltaAtOnePoint: null,
      compositeDeltaAtHalfPoint: null,
      compositePerClosure: null,
    }

    if (!record) {
      entries.push({
        ...baseEntry,
        status: 'not-scoreable',
        maxClosuresRemaining: maxRemaining,
        reason: 'eMeasureUuid is not in the CMS benchmark file.',
      })
      continue
    }

    if (baseMeasure.status === 'no-benchmark') {
      entries.push({
        ...baseEntry,
        status: 'no-benchmark',
        maxClosuresRemaining: maxRemaining,
        reason: 'No CMS EHR benchmark exists, so closing gaps cannot earn decile points.',
      })
      continue
    }

    if (baseMeasure.status === 'below-case-minimum') {
      entries.push({
        ...baseEntry,
        status: 'below-case-minimum',
        maxClosuresRemaining: maxRemaining,
        reason: 'Eligible denominator is below 20. Closing numerator gaps does not increase the denominator.',
      })
      continue
    }

    if (!isScoreableStatus(baseMeasure) || baseMeasure.eligible === null || baseMeasure.eligible <= 0) {
      entries.push({
        ...baseEntry,
        status: 'not-scoreable',
        maxClosuresRemaining: maxRemaining,
        reason: `Measure status is ${baseMeasure.status}; care-gap closure cannot produce a score.`,
      })
      continue
    }

    const fullState = applyClosures(currentPopulations, maxRemaining, record)
    const maxPoints = singleMeasurePoints(fullState.populations, input.eMeasureUuid, data, options)
    const half = findMinClosures(
      currentPopulations,
      input.eMeasureUuid,
      record,
      data,
      options,
      basePoints,
      maxRemaining,
      0.5,
    )
    const one = findMinClosures(
      currentPopulations,
      input.eMeasureUuid,
      record,
      data,
      options,
      basePoints,
      maxRemaining,
      1.0,
    )

    const totalAdjustmentsFor = (extra: number): SimulationAdjustment => ({
      ...adjustments,
      [key]: baseState.applied + extra,
    })

    const halfSim = half !== null ? simulate(inputs, data, totalAdjustmentsFor(half), options) : null
    const oneSim = one !== null ? simulate(inputs, data, totalAdjustmentsFor(one), options) : null
    const deltaHalf = halfSim ? roundTo(halfSim.score.compositeScore - currentScore.compositeScore, 4) : null
    const deltaOne = oneSim ? roundTo(oneSim.score.compositeScore - currentScore.compositeScore, 4) : null

    let status: RoiEntry['status'] = 'opportunity'
    let reason = ''
    let compositePerClosure: number | null = null

    if (maxPoints - basePoints <= 1e-6) {
      status = 'already-at-max'
      reason = record.isCapped
        ? 'Already at the 7.0-point topped-out cap for this measure.'
        : 'Already at the maximum achievable points for this measure.'
    } else if (half === null) {
      status = 'cannot-reach-one-point-half'
      reason = `Closing every remaining gap adds only ${roundTo(maxPoints - basePoints, 2)} points (under 0.5).`
    } else {
      const bestDelta = deltaOne ?? deltaHalf ?? 0
      const bestClosures = one ?? half
      if (bestClosures && bestClosures > 0 && bestDelta > 0) {
        compositePerClosure = roundTo(bestDelta / bestClosures, 6)
      }
      if (!inTopSix) {
        reason =
          deltaOne !== null
            ? `Not currently in the top six. Closing ${one} gap(s) adds at least +1.0 measure point and may swap into the top six.`
            : `Not currently in the top six. Closing ${half} gap(s) adds at least +0.5 measure points.`
      } else if (one !== null) {
        reason = `${one} patient closure(s) add at least +1.0 measure point; ${half} closure(s) add at least +0.5.`
      } else {
        reason = `${half} patient closure(s) add at least +0.5 measure points; +1.0 is not reachable before the cap.`
      }
      if ((deltaOne === null || deltaOne === 0) && (deltaHalf === null || deltaHalf === 0)) {
        if (currentScore.qualityTotalWithBonus >= currentScore.qualityMaxPoints) {
          reason += currentScore.smallPracticeBonus > 0
            ? ` Composite unchanged: Quality is already capped at ${currentScore.qualityMaxPoints}/${currentScore.qualityMaxPoints} points (including the +${currentScore.smallPracticeBonus} small-practice bonus).`
            : ` Composite unchanged: Quality is already at ${currentScore.qualityMaxPoints}/${currentScore.qualityMaxPoints} points.`
        } else {
          reason += ' Composite unchanged: this measure is not in the top six and does not displace one.'
        }
      }
    }

    entries.push({
      ...baseEntry,
      recommendedPoints: (oneSim ?? halfSim)?.measures[index].points ?? basePoints,
      maxPoints: roundTo(maxPoints, 4),
      closuresForHalfPoint: half,
      closuresForOnePoint: one,
      compositeDeltaAtHalfPoint: deltaHalf,
      compositeDeltaAtOnePoint: deltaOne,
      compositePerClosure,
      status,
      maxClosuresRemaining: maxRemaining,
      reason,
    })
  }

  // Highest composite gain per patient closure among opportunities with a real gain.
  const candidates = entries.filter(
    (e) =>
      e.status === 'opportunity' &&
      e.compositePerClosure !== null &&
      e.compositePerClosure > 0,
  )
  candidates.sort((a, b) => {
    const pc = (b.compositePerClosure ?? 0) - (a.compositePerClosure ?? 0)
    if (Math.abs(pc) > 1e-9) return pc
    const ca = a.closuresForOnePoint ?? a.closuresForHalfPoint ?? Number.MAX_SAFE_INTEGER
    const cb = b.closuresForOnePoint ?? b.closuresForHalfPoint ?? Number.MAX_SAFE_INTEGER
    if (ca !== cb) return ca - cb
    const ida = a.measureId ?? a.scoreKey
    const idb = b.measureId ?? b.scoreKey
    return ida < idb ? -1 : ida > idb ? 1 : 0
  })

  const best = candidates[0] ?? null
  let bestReason = 'No remaining care-gap closure changes the composite score.'
  if (best) {
    const closures = best.closuresForOnePoint ?? best.closuresForHalfPoint
    const delta =
      (best.closuresForOnePoint !== null ? best.compositeDeltaAtOnePoint : best.compositeDeltaAtHalfPoint) ?? 0
    bestReason = `${best.measureId ?? best.title}: ${closures} closure(s) for +${roundTo(delta, 2)} composite point(s).`
  }

  return { entries, best, bestReason }
}
