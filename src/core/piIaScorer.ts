/**
 * CMS 2026 Promoting Interoperability (PI) and Improvement Activities (IA) scoring.
 * Pure TypeScript — no React imports, zero network calls.
 *
 * Metadata (valid IDs, titles, objectives, exclusions, bonus flags) comes verbatim
 * from public/data/pi-ia-compact.json (CMSgov/qpp-measures-data). Because CMS
 * measures-data.json does not publish PI point weights (and CMS removed IA
 * high/medium weights starting PY 2025), PI weights are declared as explicit
 * constants grounded in the CMS PY 2026 Promoting Interoperability scoring rules.
 */

import { clamp, roundTo } from './scorer'
import {
  CMS_TEMPLATE_ROOTS,
  type IaMeasureScoreItem,
  type IaScoreResult,
  type IaWhatIfOverrides,
  type ParsedIaMeasure,
  type ParsedPiMeasure,
  type PiActiveEngagementLevel,
  type PiHiePathway,
  type PiIaData,
  type PiMeasureRecord,
  type PiMeasureScoreItem,
  type PiMeasureScoreStatus,
  type PiScoreResult,
  type PiWhatIfOverrides,
  type ReportingPeriod,
} from './types'

export const PI_MAX_BASE_POINTS = 100
export const PI_MAX_BONUS_POINTS = 5
export const PI_MIN_REPORTING_DAYS = 180
export const IA_MIN_REPORTING_DAYS = 90

export const PI_BASE_WEIGHTS = {
  PI_EP_1: 10,
  PI_EP_2: 10,
  HIE_POOL: 30,
  PI_PEA_1: 25,
  PHCDRR_POOL: 25,
} as const

/** Mandatory 0-point gate attestations: omitting or answering N zeroes the PI category. */
export const PI_MANDATORY_ATTESTATION_IDS = ['PI_PPHI_1', 'PI_PPHI_2', 'PI_INFBLO_1'] as const

/** Primary CMS 2026 exclusion ID for each excludable required PI measure. */
export const PI_EXCLUDABLE_TARGET_TO_PRIMARY_EXCLUSION: Record<string, string> = {
  PI_EP_1: 'PI_LVPP_1',
  PI_EP_2: 'PI_EP_2_EX_1',
  PI_HIE_1: 'PI_LVOTC_1',
  PI_HIE_4: 'PI_LVITC_2',
  PI_PHCDRR_1: 'PI_PHCDRR_1_EX_1',
  PI_PHCDRR_3: 'PI_PHCDRR_3_EX_1',
}

/** CMS Active Engagement option parsed from a PI measure ID suffix. */
export function activeEngagementLevelFor(measureId: string): PiActiveEngagementLevel {
  if (measureId.endsWith('_PRE')) return 'level-1'
  if (measureId.endsWith('_PROD')) return 'level-2'
  return null
}

/** Primary exclusion ID for a PI measure (handling _PRE / _PROD variants). */
export function piExclusionIdFor(measureId: string): string | null {
  if (PI_EXCLUDABLE_TARGET_TO_PRIMARY_EXCLUSION[measureId]) {
    return PI_EXCLUDABLE_TARGET_TO_PRIMARY_EXCLUSION[measureId]
  }
  const base = measureId.replace(/_(PRE|PROD)$/, '')
  return PI_EXCLUDABLE_TARGET_TO_PRIMARY_EXCLUSION[base] ?? null
}

function lastIndexOfMeasure<T extends { measureId: string }>(items: T[], measureId: string): number {
  for (let i = items.length - 1; i >= 0; i -= 1) {
    if (items[i].measureId === measureId) return i
  }
  return -1
}

/**
 * Pure read-only preview transform applying PI attestation and exclusion what-if overrides.
 * Never mutates `parsedMeasures` or its entries.
 */
export function applyPiWhatIf(
  parsedMeasures: ParsedPiMeasure[],
  overrides: PiWhatIfOverrides,
): { measures: ParsedPiMeasure[]; simulatedIds: string[]; hasChanges: boolean } {
  const baselineById = new Map<string, ParsedPiMeasure>()
  for (const measure of parsedMeasures) {
    baselineById.set(measure.measureId, measure)
  }

  const measures = parsedMeasures.map((m) => ({ ...m }))
  const simulatedSet = new Set<string>()

  const applyBooleanOverride = (
    measureId: string,
    targetValue: boolean,
    appendIfMissing: boolean,
  ) => {
    const idx = lastIndexOfMeasure(measures, measureId)
    const baselineValue = baselineById.get(measureId)?.valueBool
    if (idx >= 0) {
      if (measures[idx].kind !== 'boolean') return
      measures[idx] = { ...measures[idx], valueBool: targetValue }
      if (baselineValue !== targetValue) {
        simulatedSet.add(measureId)
      }
      return
    }
    if (appendIfMissing) {
      measures.push({
        measureId,
        title: null,
        kind: 'boolean',
        valueBool: targetValue,
        organizerTemplateRoot: CMS_TEMPLATE_ROOTS.piMeasurePerformedOrganizer,
        organizerTemplateExtension: null,
      })
      simulatedSet.add(measureId)
    }
  }

  for (const [measureId, value] of Object.entries(overrides.attestations)) {
    applyBooleanOverride(measureId, Boolean(value), true)
  }
  for (const [exclId, value] of Object.entries(overrides.exclusions)) {
    applyBooleanOverride(exclId, Boolean(value), Boolean(value))
  }

  const simulatedIds = [...simulatedSet]
  return {
    measures,
    simulatedIds,
    hasChanges: simulatedIds.length > 0,
  }
}

/**
 * Pure read-only preview transform applying IA activity what-if toggles.
 * Extra simulated activities are returned as `extraCount` so no fake CMS IA_* IDs are created.
 */
export function applyIaWhatIf(
  parsedMeasures: ParsedIaMeasure[],
  overrides: IaWhatIfOverrides,
): { measures: ParsedIaMeasure[]; simulatedIds: string[]; extraCount: number; hasChanges: boolean } {
  const baselineById = new Map<string, ParsedIaMeasure>()
  for (const measure of parsedMeasures) {
    baselineById.set(measure.measureId, measure)
  }

  const measures = parsedMeasures.map((m) => ({ ...m }))
  const simulatedSet = new Set<string>()

  for (const [measureId, rawValue] of Object.entries(overrides.activities)) {
    const targetValue = Boolean(rawValue)
    const idx = lastIndexOfMeasure(measures, measureId)
    if (idx < 0) continue
    measures[idx] = { ...measures[idx], valueBool: targetValue }
    if (baselineById.get(measureId)?.valueBool !== targetValue) {
      simulatedSet.add(measureId)
    }
  }

  const extraCount =
    Number.isFinite(overrides.extraSimulatedCount) && overrides.extraSimulatedCount > 0
      ? Math.trunc(overrides.extraSimulatedCount)
      : 0
  const simulatedIds = [...simulatedSet]

  return {
    measures,
    simulatedIds,
    extraCount,
    hasChanges: simulatedIds.length > 0 || extraCount > 0,
  }
}

const PI_PHCDRR_REQUIRED_IDS = ['PI_PHCDRR_1', 'PI_PHCDRR_3'] as const
const PI_BONUS_GROUPS = ['PI_PHCDRR_2', 'PI_PHCDRR_4', 'PI_PHCDRR_5', 'PI_PHCDRR_6'] as const
const HIE_OPTION_A_IDS = ['PI_HIE_1', 'PI_HIE_4'] as const
const HIE_OPTION_A_EXCLUSIONS: Record<string, string> = {
  PI_HIE_1: 'PI_LVOTC_1',
  PI_HIE_4: 'PI_LVITC_2',
}
const HIE_OPTION_A_ALL = new Set(['PI_HIE_1', 'PI_HIE_4', 'PI_LVOTC_1', 'PI_LVITC_2'])

const DATE_RE = /^(\d{4})(\d{2})(\d{2})/

function parseStrictUtcDate(raw: string | undefined): number | null {
  if (!raw) return null
  const match = DATE_RE.exec(raw.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const ms = Date.UTC(year, month - 1, day)
  if (!Number.isFinite(ms)) return null
  const check = new Date(ms)
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null
  }
  return ms
}

export function reportingDaysBetween(period?: ReportingPeriod): number | null {
  if (!period?.low || !period?.high) return null
  const lowMs = parseStrictUtcDate(period.low)
  const highMs = parseStrictUtcDate(period.high)
  if (lowMs === null || highMs === null || highMs < lowMs) return null

  return Math.floor((highMs - lowMs) / 86_400_000) + 1
}

/** A reporting window must lie wholly within the performance year. Missing or invalid dates remain unknown. */
export function reportingPeriodInYear(period: ReportingPeriod | undefined, year: number): boolean | null {
  if (reportingDaysBetween(period) === null) return null
  return Number(period!.low!.slice(0, 4)) === year && Number(period!.high!.slice(0, 4)) === year
}

function hiePathwayDisplayName(pathway: PiHiePathway): string {
  switch (pathway) {
    case 'option-a':
      return 'Referral Loops HIE'
    case 'option-b':
      return 'Bi-Directional HIE'
    case 'option-c':
      return 'TEFCA'
    default:
      return 'no HIE option'
  }
}

function bonusGroupFor(measureId: string): string | null {
  for (const base of PI_BONUS_GROUPS) {
    if (measureId === base || measureId === `${base}_PRE` || measureId === `${base}_PROD`) {
      return base
    }
  }
  return null
}

function exclusionIdsFor(record: PiMeasureRecord | undefined, fallback: string[]): string[] {
  if (record && record.exclusion.length > 0) return record.exclusion
  return fallback
}

function scoreProportionMeasure(
  measure: ParsedPiMeasure,
  maxPoints: number,
): { earnedPoints: number; ratePercent: number | null; status: PiMeasureScoreStatus; note: string | null } {
  const denom = measure.denominator
  const numer = measure.numerator
  if (denom === undefined || numer === undefined || !Number.isSafeInteger(denom) || !Number.isSafeInteger(numer) || numer < 0 || numer > denom) {
    return {
      earnedPoints: 0,
      ratePercent: null,
      status: 'missing-value',
      note: 'Missing or invalid numerator or denominator count.',
    }
  }
  if (denom <= 0) {
    return {
      earnedPoints: 0,
      ratePercent: null,
      status: 'zero-denominator',
      note: 'Denominator is 0; proportion score cannot be computed.',
    }
  }
  const ratio = numer / denom
  const earnedPoints = roundTo(ratio * maxPoints, 4)
  const ratePercent = roundTo(ratio * 100, 2)
  return { earnedPoints, ratePercent, status: 'scored', note: null }
}

export function iaWindowDays(measures: ParsedIaMeasure[], standardDays = IA_MIN_REPORTING_DAYS) {
  const reported = measures.filter(m => m.valueBool === true)
  return reported.length && reported.every(m => m.measureId === 'IA_ERP_2') ? 60 : standardDays
}

export interface ScoreIaOptions {
  oneActivityStatus?: boolean
  smallPractice?: boolean
  sectionPresent?: boolean
  reportingPeriod?: ReportingPeriod
  /** Extra simulated attested activities for read-only what-if previews (no synthetic CMS IDs). */
  extraAttestedCount?: number
}

export function scoreIa(
  iaMeasures: ParsedIaMeasure[],
  metadata: PiIaData,
  options: ScoreIaOptions = {},
): IaScoreResult {
  const sectionPresent = options.sectionPresent ?? iaMeasures.length > 0
  const smallPractice = Boolean(options.smallPractice)
  const extraAttestedCount =
    options.extraAttestedCount !== undefined && Number.isFinite(options.extraAttestedCount)
      ? Math.max(0, Math.trunc(options.extraAttestedCount))
      : 0
  const requiredCount = smallPractice || options.oneActivityStatus
    ? metadata._meta.iaRequiredActivities.smallPractice
    : metadata._meta.iaRequiredActivities.standard
  const minDays = iaWindowDays(iaMeasures, metadata._meta.iaReportingPeriodMinDays)
  const reportingDays = reportingDaysBetween(options.reportingPeriod)
  const inYear = reportingPeriodInYear(options.reportingPeriod, metadata._meta.measureYear)
  const meetsMinDays = reportingDays === null ? null : reportingDays >= minDays && inYear === true

  const items: IaMeasureScoreItem[] = []
  const unknownIds: string[] = []
  const attestedSet = new Set<string>()
  const notes: string[] = []

  if (metadata._meta.iaWeightsRemoved) {
    notes.push(
      `CMS PY ${metadata._meta.measureYear} removed high/medium IA weights; all activities are equally weighted (${requiredCount} required for this scenario).`,
    )
  }

  if (!sectionPresent) {
    return {
      evidenceStatus: 'provisional',
      sectionPresent: false,
      attestedCount: 0,
      requiredCount,
      score: 0,
      meetsRequirement: false,
      unknownIds: [],
      reportingDays,
      meetsMinDays,
      items: [],
      notes,
    }
  }

  const byId = new Map<string, ParsedIaMeasure>()
  for (const measure of iaMeasures) {
    if (byId.has(measure.measureId)) {
      notes.push(`Duplicate IA activity ${measure.measureId}; resolve the duplicate before scoring.`)
    }
    byId.set(measure.measureId, measure)
  }

  for (const [measureId, measure] of byId.entries()) {
    const record = metadata.iaMeasures[measureId]
    if (!record) {
      unknownIds.push(measureId)
      items.push({
        measureId,
        title: measure.title ?? `Unknown IA activity ${measureId}`,
        subcategoryId: null,
        attested: measure.valueBool,
        isUnknown: true,
        status: 'unknown-measure',
      })
      continue
    }

    if (measure.valueBool === true) {
      attestedSet.add(measureId)
      items.push({
        measureId,
        title: record.title,
        subcategoryId: record.subcategoryId,
        attested: true,
        isUnknown: false,
        status: 'attested-yes',
      })
    } else if (measure.valueBool === false) {
      items.push({
        measureId,
        title: record.title,
        subcategoryId: record.subcategoryId,
        attested: false,
        isUnknown: false,
        status: 'attested-no',
      })
    } else {
      items.push({
        measureId,
        title: record.title,
        subcategoryId: record.subcategoryId,
        attested: null,
        isUnknown: false,
        status: 'missing-value',
      })
    }
  }

  if (attestedSet.has('IA_ERP_1')) notes.push('Verify at least six months of volunteer registration and actual participation for IA_ERP_1.')
  if (['IA_PSPA_22', 'IA_PSPA_23', 'IA_PSPA_4'].some(id => attestedSet.has(id))) {
    notes.push('Verify the once-in-four-years restriction against prior attestations.')
  }
  const attestedCount = attestedSet.size + extraAttestedCount
  const blocked = meetsMinDays === false || byId.size !== iaMeasures.length
  const score = blocked ? 0 : roundTo(clamp((attestedCount / Math.max(1, requiredCount)) * 100, 0, 100), 4)
  const meetsRequirement = !blocked && attestedCount >= requiredCount

  if (extraAttestedCount > 0) {
    notes.push(
      `Includes ${extraAttestedCount} extra simulated ${extraAttestedCount === 1 ? 'activity' : 'activities'} (what-if preview only — not in file).`,
    )
  }

  if (reportingDays !== null && reportingDays < minDays) {
    notes.push(`IA reporting period is ${reportingDays} days (minimum ${minDays} continuous days required).`)
  }

  notes.push('Provisional estimate: the reporting window does not verify activity performance or special-status eligibility.')
  return {
    evidenceStatus: blocked ? 'blocked' : 'provisional',
    sectionPresent: true,
    attestedCount,
    requiredCount,
    score,
    meetsRequirement,
    unknownIds,
    reportingDays,
    meetsMinDays,
    items,
    notes,
  }
}

export interface ScorePiOptions {
  /** null means known missing; omitted means unknown. An ID does not verify annual CEHRT eligibility. */
  ehrCertificationId?: string | null
  sectionPresent?: boolean
  reportingPeriod?: ReportingPeriod
}

export function scorePi(
  piMeasures: ParsedPiMeasure[],
  metadata: PiIaData,
  options: ScorePiOptions = {},
): PiScoreResult {
  const sectionPresent = options.sectionPresent ?? piMeasures.length > 0
  const minDays = metadata._meta.piReportingPeriodMinDays || PI_MIN_REPORTING_DAYS
  const reportingDays = reportingDaysBetween(options.reportingPeriod)
  const inYear = reportingPeriodInYear(options.reportingPeriod, metadata._meta.measureYear)
  const meetsMinDays = reportingDays === null ? null : reportingDays >= minDays && inYear === true

  if (!sectionPresent) {
    return {
      evidenceStatus: 'provisional',
      sectionPresent: false,
      rawEarnedPoints: 0,
      maxPoints: PI_MAX_BASE_POINTS,
      bonusPoints: 0,
      effectiveScore: 0,
      zeroScoreRisk: false,
      missingRequiredIds: [],
      failedRequiredIds: [],
      excludedIds: [],
      hiePathway: 'none',
      hasHieConflict: false,
      unknownIds: [],
      reportingDays,
      meetsMinDays,
      items: [],
      notes: [],
    }
  }

  const notes: string[] = []
  const byId = new Map<string, ParsedPiMeasure>()
  for (const measure of piMeasures) {
    if (byId.has(measure.measureId)) {
      notes.push(`Duplicate PI measure ${measure.measureId}; resolve the duplicate before scoring.`)
    }
    byId.set(measure.measureId, measure)
  }

  const hasTrue = (id: string): boolean => byId.get(id)?.valueBool === true
  const anyTrue = (ids: string[]): boolean => ids.some((id) => hasTrue(id))

  // Detect exclusions grounded in CMS 2026 metadata.
  const ep1Excluded = anyTrue(exclusionIdsFor(metadata.piMeasures.PI_EP_1, ['PI_LVPP_1']))
  const ep2Excluded = anyTrue(exclusionIdsFor(metadata.piMeasures.PI_EP_2, ['PI_EP_2_EX_1', 'PI_EP_2_EX_2']))
  const hie1Excluded = anyTrue(exclusionIdsFor(metadata.piMeasures.PI_HIE_1, [HIE_OPTION_A_EXCLUSIONS.PI_HIE_1]))
  const hie4Excluded = anyTrue(exclusionIdsFor(metadata.piMeasures.PI_HIE_4, [HIE_OPTION_A_EXCLUSIONS.PI_HIE_4]))
  const phcdrr1Excluded = anyTrue(
    exclusionIdsFor(metadata.piMeasures.PI_PHCDRR_1, ['PI_PHCDRR_1_EX_1', 'PI_PHCDRR_1_EX_2', 'PI_PHCDRR_1_EX_3']),
  )
  const phcdrr3Excluded = anyTrue(
    exclusionIdsFor(metadata.piMeasures.PI_PHCDRR_3, ['PI_PHCDRR_3_EX_1', 'PI_PHCDRR_3_EX_2', 'PI_PHCDRR_3_EX_3']),
  )

  const excludedIds: string[] = []
  if (ep1Excluded) excludedIds.push('PI_EP_1')
  if (ep2Excluded) excludedIds.push('PI_EP_2')
  if (hie1Excluded) excludedIds.push('PI_HIE_1')
  if (hie4Excluded) excludedIds.push('PI_HIE_4')
  if (phcdrr1Excluded) excludedIds.push('PI_PHCDRR_1')
  if (phcdrr3Excluded) excludedIds.push('PI_PHCDRR_3')

  // Compute CMS PY 2026 exclusion weight redistribution.
  let ep1Weight = ep1Excluded ? 0 : PI_BASE_WEIGHTS.PI_EP_1
  let ep2Weight = ep2Excluded ? 0 : PI_BASE_WEIGHTS.PI_EP_2
  let hiePool: number = PI_BASE_WEIGHTS.HIE_POOL

  if (ep2Excluded && !ep1Excluded) {
    ep1Weight += PI_BASE_WEIGHTS.PI_EP_2
    notes.push('PI_EP_2 excluded: 10 points redistributed to PI_EP_1.')
  } else if (ep1Excluded && !ep2Excluded) {
    hiePool += PI_BASE_WEIGHTS.PI_EP_1
    notes.push('PI_EP_1 excluded: 10 points redistributed to the HIE objective.')
  } else if (ep1Excluded && ep2Excluded) {
    hiePool += PI_BASE_WEIGHTS.PI_EP_1 + PI_BASE_WEIGHTS.PI_EP_2
    notes.push('PI_EP_1 and PI_EP_2 excluded: 20 points redistributed to the HIE objective.')
  }

  let peaWeight: number = PI_BASE_WEIGHTS.PI_PEA_1
  let phcdrrPool: number = PI_BASE_WEIGHTS.PHCDRR_POOL
  if (phcdrr1Excluded && phcdrr3Excluded) {
    peaWeight += phcdrrPool
    phcdrrPool = 0
    notes.push('Both required Public Health measures excluded: 25 points redistributed to PI_PEA_1.')
  }

  // Determine mutually exclusive HIE pathway so options are never double-counted.
  const hasOptionA = [...HIE_OPTION_A_ALL].some((id) => byId.has(id))
  const hasOptionB = byId.has('PI_HIE_5')
  const hasOptionC = byId.has('PI_HIE_6')
  const optionCount = [hasOptionA, hasOptionB, hasOptionC].filter(Boolean).length
  const hasHieConflict = optionCount > 1

  let hie1Weight = 0
  let hie4Weight = 0
  let hiePathway: PiHiePathway = 'none'
  const optionAEarnedWith = (w1: number, w4: number) =>
    (hasOptionA && !hie1Excluded && byId.has('PI_HIE_1')
      ? scoreProportionMeasure(byId.get('PI_HIE_1')!, w1).earnedPoints
      : 0) +
    (hasOptionA && !hie4Excluded && byId.has('PI_HIE_4')
      ? scoreProportionMeasure(byId.get('PI_HIE_4')!, w4).earnedPoints
      : 0)

  let previewHie1Weight = 0
  let previewHie4Weight = 0
  if (hie1Excluded && !hie4Excluded) previewHie4Weight = hiePool
  else if (hie4Excluded && !hie1Excluded) previewHie1Weight = hiePool
  else if (!hie1Excluded && !hie4Excluded) {
    previewHie1Weight = hiePool / 2
    previewHie4Weight = hiePool / 2
  }

  const optionAEarned = optionAEarnedWith(previewHie1Weight, previewHie4Weight)
  const optionBEarned = hasOptionB && hasTrue('PI_HIE_5') ? hiePool : 0
  const optionCEarned = hasOptionC && hasTrue('PI_HIE_6') ? hiePool : 0

  if (optionCount === 1) {
    hiePathway = hasOptionC ? 'option-c' : hasOptionB ? 'option-b' : 'option-a'
  } else if (optionCount > 1) {
    const candidates: Array<{ pathway: PiHiePathway; earned: number; priority: number }> = []
    if (hasOptionC) candidates.push({ pathway: 'option-c', earned: optionCEarned, priority: 3 })
    if (hasOptionB) candidates.push({ pathway: 'option-b', earned: optionBEarned, priority: 2 })
    if (hasOptionA) candidates.push({ pathway: 'option-a', earned: optionAEarned, priority: 1 })
    candidates.sort((a, b) => (b.earned !== a.earned ? b.earned - a.earned : b.priority - a.priority))
    hiePathway = candidates[0].pathway
    notes.push(
      `Multiple HIE pathways reported; scored only ${hiePathwayDisplayName(hiePathway)} to avoid double-counting mutually exclusive options.`,
    )
  }

  if (hiePathway === 'option-a') {
    hie1Weight = previewHie1Weight
    hie4Weight = previewHie4Weight
    if (hie1Excluded && hie4Excluded) {
      peaWeight += hiePool
      notes.push(`Both HIE referral-loop measures excluded: ${hiePool} points redistributed to PI_PEA_1.`)
    } else if (hie1Excluded) {
      notes.push(`PI_HIE_1 excluded: ${hiePool} points assigned to PI_HIE_4.`)
    } else if (hie4Excluded) {
      notes.push(`PI_HIE_4 excluded: ${hiePool} points assigned to PI_HIE_1.`)
    }
  }

  // Public health required objective: 25 pts all-or-nothing when both non-excluded measures are satisfied.
  const isPhcdrrSatisfied = (baseId: 'PI_PHCDRR_1' | 'PI_PHCDRR_3'): boolean =>
    (baseId === 'PI_PHCDRR_3' && typeof byId.get(baseId)?.valueBool === 'boolean') ||
    hasTrue(`${baseId}_PRE`) || hasTrue(`${baseId}_PROD`)
  const phcdrr1Met = phcdrr1Excluded || isPhcdrrSatisfied('PI_PHCDRR_1')
  const phcdrr3Met = phcdrr3Excluded || isPhcdrrSatisfied('PI_PHCDRR_3')
  const phcdrrObjectiveEarned = phcdrrPool > 0 && phcdrr1Met && phcdrr3Met ? phcdrrPool : 0

  const missingRequiredIds: string[] = []
  const failedRequiredIds: string[] = []
  const unknownIds: string[] = []
  const items: PiMeasureScoreItem[] = []
  let rawEarnedPoints = 0
  let bonusAwardedGroup: string | null = null
  let bonusPoints = 0

  // Score each reported measure once in document order (using latest value for duplicates).
  for (const [measureId, measure] of byId.entries()) {
    const record = metadata.piMeasures[measureId]
    if (!record) {
      unknownIds.push(measureId)
      items.push({
        measureId,
        title: measure.title ?? `Unknown PI measure ${measureId}`,
        objective: null,
        kind: measure.kind,
        reportingCategory: null,
        maxPoints: 0,
        earnedPoints: 0,
        isBonus: false,
        isRequired: false,
        isExcluded: false,
        isUnknown: true,
        status: 'unknown-measure',
        ratePercent: null,
        note: 'Measure ID is not in the CMS 2026 list.',
      })
      continue
    }

    const baseItem = {
      measureId,
      title: record.title,
      objective: record.objective,
      kind: measure.kind,
      reportingCategory: record.reportingCategory,
      isBonus: record.isBonus,
      isRequired: record.isRequired,
      isUnknown: false,
    }

    // Exclusion attestation rows carry 0 points directly; they redistribute their target measure's weight.
    if (record.reportingCategory === 'exclusion') {
      items.push({
        ...baseItem,
        maxPoints: 0,
        earnedPoints: 0,
        isExcluded: false,
        status: measure.valueBool === true ? 'attested-yes' : measure.valueBool === false ? 'attested-no' : 'missing-value',
        ratePercent: null,
        note: measure.valueBool === true ? 'Claimed exclusion.' : 'Exclusion not claimed.',
      })
      continue
    }

    // Mandatory 0-point gate attestations.
    if ((PI_MANDATORY_ATTESTATION_IDS as readonly string[]).includes(measureId)) {
      const ok = measure.valueBool === true
      items.push({
        ...baseItem,
        maxPoints: 0,
        earnedPoints: 0,
        isExcluded: false,
        status: ok ? 'attested-yes' : measure.valueBool === false ? 'attested-no' : 'missing-value',
        ratePercent: null,
        note: ok
          ? 'Mandatory attestation met (0 points, required for non-zero PI score).'
          : 'Mandatory attestation not met: CMS assigns 0 points to the entire PI category.',
      })
      continue
    }

    // Bonus measures (single 5-point cap across all bonus registries).
    const bonusGroup = bonusGroupFor(measureId)
    if (record.isBonus || bonusGroup) {
      if (measure.valueBool === true) {
        if (bonusAwardedGroup === null) {
          bonusAwardedGroup = bonusGroup ?? measureId
          bonusPoints = PI_MAX_BONUS_POINTS
          items.push({
            ...baseItem,
            maxPoints: PI_MAX_BONUS_POINTS,
            earnedPoints: PI_MAX_BONUS_POINTS,
            isExcluded: false,
            status: 'bonus-earned',
            ratePercent: null,
            note: 'Bonus points awarded (capped at 5 total bonus points for PI).',
          })
        } else {
          items.push({
            ...baseItem,
            maxPoints: 0,
            earnedPoints: 0,
            isExcluded: false,
            status: 'bonus-capped',
            ratePercent: null,
            note: `5-point bonus cap already claimed by ${bonusAwardedGroup}.`,
          })
        }
      } else {
        items.push({
          ...baseItem,
          maxPoints: bonusAwardedGroup === null ? PI_MAX_BONUS_POINTS : 0,
          earnedPoints: 0,
          isExcluded: false,
          status: measure.valueBool === false ? 'bonus-not-earned' : 'missing-value',
          ratePercent: null,
          note: null,
        })
      }
      continue
    }

    // e-Prescribing objective.
    if (measureId === 'PI_EP_1') {
      if (ep1Excluded) {
        items.push({
          ...baseItem,
          maxPoints: 0,
          earnedPoints: 0,
          isExcluded: true,
          status: 'excluded',
          ratePercent: null,
          note: 'Excluded via PI_LVPP_1.',
        })
      } else {
        const scored = scoreProportionMeasure(measure, ep1Weight)
        rawEarnedPoints += scored.earnedPoints
        items.push({ ...baseItem, maxPoints: ep1Weight, ...scored, isExcluded: false })
      }
      continue
    }

    if (measureId === 'PI_EP_2') {
      if (ep2Excluded) {
        items.push({
          ...baseItem,
          maxPoints: 0,
          earnedPoints: 0,
          isExcluded: true,
          status: 'excluded',
          ratePercent: null,
          note: 'Excluded via PDMP exclusion.',
        })
      } else {
        const earned = measure.valueBool === true ? ep2Weight : 0
        rawEarnedPoints += earned
        items.push({
          ...baseItem,
          maxPoints: ep2Weight,
          earnedPoints: earned,
          isExcluded: false,
          status: measure.valueBool === true ? 'attested-yes' : measure.valueBool === false ? 'attested-no' : 'missing-value',
          ratePercent: null,
          note: null,
        })
      }
      continue
    }

    // HIE objective (mutually exclusive Option A / Option B / Option C).
    if (measureId === 'PI_HIE_1' || measureId === 'PI_HIE_4') {
      if (hiePathway !== 'option-a') {
        items.push({
          ...baseItem,
          maxPoints: 0,
          earnedPoints: 0,
          isExcluded: false,
          status: 'not-selected-pathway',
          ratePercent: null,
          note: `Not counted because ${hiePathwayDisplayName(hiePathway)} was selected for HIE.`,
        })
      } else if ((measureId === 'PI_HIE_1' && hie1Excluded) || (measureId === 'PI_HIE_4' && hie4Excluded)) {
        items.push({
          ...baseItem,
          maxPoints: 0,
          earnedPoints: 0,
          isExcluded: true,
          status: 'excluded',
          ratePercent: null,
          note: `Excluded via ${HIE_OPTION_A_EXCLUSIONS[measureId]}.`,
        })
      } else {
        const max = measureId === 'PI_HIE_1' ? hie1Weight : hie4Weight
        const scored = scoreProportionMeasure(measure, max)
        rawEarnedPoints += scored.earnedPoints
        items.push({ ...baseItem, maxPoints: max, ...scored, isExcluded: false })
      }
      continue
    }

    if (measureId === 'PI_HIE_5' || measureId === 'PI_HIE_6') {
      const targetPathway: PiHiePathway = measureId === 'PI_HIE_5' ? 'option-b' : 'option-c'
      if (hiePathway !== targetPathway) {
        items.push({
          ...baseItem,
          maxPoints: 0,
          earnedPoints: 0,
          isExcluded: false,
          status: 'not-selected-pathway',
          ratePercent: null,
          note: `Not counted because ${hiePathwayDisplayName(hiePathway)} was selected for HIE.`,
        })
      } else {
        const earned = measure.valueBool === true ? hiePool : 0
        rawEarnedPoints += earned
        items.push({
          ...baseItem,
          maxPoints: hiePool,
          earnedPoints: earned,
          isExcluded: false,
          status: measure.valueBool === true ? 'attested-yes' : measure.valueBool === false ? 'attested-no' : 'missing-value',
          ratePercent: null,
          note: null,
        })
      }
      continue
    }

    // Provider to Patient Exchange.
    if (measureId === 'PI_PEA_1') {
      const scored = scoreProportionMeasure(measure, peaWeight)
      rawEarnedPoints += scored.earnedPoints
      items.push({ ...baseItem, maxPoints: peaWeight, ...scored, isExcluded: false })
      continue
    }

    // Public Health required measures (PI_PHCDRR_1 / PI_PHCDRR_3 and their _PRE/_PROD sub-attestations).
    const phcdrrBase = PI_PHCDRR_REQUIRED_IDS.find(
      (base) => measureId === base || measureId === `${base}_PRE` || measureId === `${base}_PROD`,
    )
    if (phcdrrBase) {
      const excluded = phcdrrBase === 'PI_PHCDRR_1' ? phcdrr1Excluded : phcdrr3Excluded
      if (excluded) {
        items.push({
          ...baseItem,
          maxPoints: 0,
          earnedPoints: 0,
          isExcluded: true,
          status: 'excluded',
          ratePercent: null,
          note: `Excluded via ${phcdrrBase} exclusion.`,
        })
      } else {
        items.push({
          ...baseItem,
          maxPoints: 0,
          earnedPoints: 0,
          isExcluded: false,
          status: measure.measureId === 'PI_PHCDRR_3' && measure.valueBool === false
            ? 'reported-no'
            : measure.valueBool === true ? 'attested-yes' : measure.valueBool === false ? 'attested-no' : 'missing-value',
          ratePercent: null,
          note:
            phcdrrObjectiveEarned > 0
              ? 'Public Health objective requirement satisfied (25 pts combined for PI_PHCDRR_1 + PI_PHCDRR_3).'
              : 'Both PI_PHCDRR_1 and PI_PHCDRR_3 must be met (or excluded) to earn the 25-point objective.',
        })
      }
      continue
    }

    items.push({
      ...baseItem,
      maxPoints: 0,
      earnedPoints: 0,
      isExcluded: false,
      status: measure.valueBool === true ? 'attested-yes' : measure.valueBool === false ? 'attested-no' : 'missing-value',
      ratePercent: null,
      note: null,
    })
  }

  rawEarnedPoints = roundTo(rawEarnedPoints + phcdrrObjectiveEarned, 4)

  // Attribute objective-level points on at most one row per required Public Health base
  // (preferring bare, then _PROD, then _PRE) so the displayed Points column sums to the total.
  const pickPhcdrrDisplayRow = (
    base: 'PI_PHCDRR_1' | 'PI_PHCDRR_3',
    requireSatisfied: boolean,
  ): PiMeasureScoreItem | undefined => {
    const candidates = [base, `${base}_PROD`, `${base}_PRE`]
    for (const id of candidates) {
      const row = items.find(
        (item) =>
          item.measureId === id &&
          !item.isExcluded &&
          (!requireSatisfied || item.status === 'attested-yes' ||
            (base === 'PI_PHCDRR_3' && item.measureId === base && item.status === 'reported-no')),
      )
      if (row) return row
    }
    return undefined
  }

  if (phcdrrPool > 0) {
    if (phcdrrObjectiveEarned > 0) {
      const activePhRows = PI_PHCDRR_REQUIRED_IDS.map((base) => pickPhcdrrDisplayRow(base, true)).filter(
        (row): row is PiMeasureScoreItem => row !== undefined,
      )
      if (activePhRows.length > 0) {
        const share = roundTo(phcdrrObjectiveEarned / activePhRows.length, 4)
        for (const row of activePhRows) {
          row.maxPoints = share
          row.earnedPoints = share
        }
      }
    } else {
      const nonExcludedBases = PI_PHCDRR_REQUIRED_IDS.filter((base) =>
        base === 'PI_PHCDRR_1' ? !phcdrr1Excluded : !phcdrr3Excluded,
      )
      const share = roundTo(phcdrrPool / Math.max(1, nonExcludedBases.length), 4)
      for (const base of nonExcludedBases) {
        const row = pickPhcdrrDisplayRow(base, true) ?? pickPhcdrrDisplayRow(base, false)
        if (row) row.maxPoints = share
      }
    }
  }

  // Check all mandatory gate attestations and required objectives for zero-score risk.
  const isRequiredProportionFailed = (m: ParsedPiMeasure): boolean =>
    m.numerator === undefined ||
    m.denominator === undefined ||
    m.denominator <= 0 ||
    !Number.isSafeInteger(m.numerator) || !Number.isSafeInteger(m.denominator) ||
    m.numerator > m.denominator || m.numerator <= 0

  for (const reqId of PI_MANDATORY_ATTESTATION_IDS) {
    const m = byId.get(reqId)
    if (!m) missingRequiredIds.push(reqId)
    else if (m.valueBool !== true) failedRequiredIds.push(reqId)
  }

  if (!ep1Excluded) {
    const m = byId.get('PI_EP_1')
    if (!m) missingRequiredIds.push('PI_EP_1')
    else if (isRequiredProportionFailed(m)) failedRequiredIds.push('PI_EP_1')
  }
  if (!ep2Excluded) {
    const m = byId.get('PI_EP_2')
    if (!m) missingRequiredIds.push('PI_EP_2')
    else if (m.valueBool !== true) failedRequiredIds.push('PI_EP_2')
  }
  if (hiePathway === 'none') {
    missingRequiredIds.push('PI_HIE')
  } else if (hiePathway === 'option-a') {
    for (const id of HIE_OPTION_A_IDS) {
      const excluded = id === 'PI_HIE_1' ? hie1Excluded : hie4Excluded
      if (excluded) continue
      const m = byId.get(id)
      if (!m) missingRequiredIds.push(id)
      else if (isRequiredProportionFailed(m)) failedRequiredIds.push(id)
    }
  } else if (hiePathway === 'option-b') {
    if (!hasTrue('PI_HIE_5')) failedRequiredIds.push('PI_HIE_5')
  } else if (hiePathway === 'option-c') {
    if (!hasTrue('PI_HIE_6')) failedRequiredIds.push('PI_HIE_6')
  }

  const pea = byId.get('PI_PEA_1')
  if (!pea) missingRequiredIds.push('PI_PEA_1')
  else if (isRequiredProportionFailed(pea)) failedRequiredIds.push('PI_PEA_1')

  if (!phcdrr1Excluded) {
    const hasEntry =
      byId.has('PI_PHCDRR_1') || byId.has('PI_PHCDRR_1_PRE') || byId.has('PI_PHCDRR_1_PROD')
    if (!hasEntry) missingRequiredIds.push('PI_PHCDRR_1')
    else if (!isPhcdrrSatisfied('PI_PHCDRR_1')) failedRequiredIds.push('PI_PHCDRR_1')
  }
  if (!phcdrr3Excluded) {
    const hasEntry =
      byId.has('PI_PHCDRR_3') || byId.has('PI_PHCDRR_3_PRE') || byId.has('PI_PHCDRR_3_PROD')
    if (!hasEntry) missingRequiredIds.push('PI_PHCDRR_3')
    else if (!isPhcdrrSatisfied('PI_PHCDRR_3')) failedRequiredIds.push('PI_PHCDRR_3')
  }

  if (reportingDays !== null && reportingDays < minDays) {
    notes.push(`PI reporting period is ${reportingDays} days (minimum ${minDays} continuous days required).`)
  }

  const certMissing = options.ehrCertificationId === null || (typeof options.ehrCertificationId === 'string' && !options.ehrCertificationId.trim())
  const blocked = meetsMinDays === false || certMissing || hasHieConflict ||
    byId.size !== piMeasures.length || byId.has('PI_ONCDIR_1') || byId.has('PI_ONCACB_1')
  if (certMissing) notes.push('CEHRT certification ID is missing.')
  notes.push('Provisional estimate: CEHRT eligibility, active engagement, exclusion grounds and supporting evidence are unverified.')
  const zeroScoreRisk = missingRequiredIds.length > 0 || failedRequiredIds.length > 0 || blocked
  const totalBeforeGate = roundTo(clamp(rawEarnedPoints + bonusPoints, 0, PI_MAX_BASE_POINTS), 4)
  const effectiveScore = zeroScoreRisk ? 0 : totalBeforeGate

  if (zeroScoreRisk) {
    const reasons: string[] = []
    if (failedRequiredIds.length > 0) reasons.push(`not met: ${failedRequiredIds.join(', ')}`)
    if (missingRequiredIds.length > 0) reasons.push(`missing: ${missingRequiredIds.join(', ')}`)
    notes.push(
      `PI zero-score risk (${reasons.join('; ')}). Raw earned points (${rawEarnedPoints} + ${bonusPoints} pts bonus) are shown alongside effective score 0.`,
    )
  }

  return {
    evidenceStatus: blocked ? 'blocked' : 'provisional',
    sectionPresent: true,
    rawEarnedPoints,
    maxPoints: PI_MAX_BASE_POINTS,
    bonusPoints,
    effectiveScore,
    zeroScoreRisk,
    missingRequiredIds,
    failedRequiredIds,
    excludedIds,
    hiePathway,
    hasHieConflict,
    unknownIds,
    reportingDays,
    meetsMinDays,
    items,
    notes,
  }
}
