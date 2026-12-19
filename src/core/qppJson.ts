/**
 * Client-side CMS QPP JSON builder (mirrors CMSgov/qpp-conversion-tool, CC0 1.0).
 * Pure TypeScript — no React imports, zero network calls, zero PHI upload.
 */

import type {
  EcqmData,
  ParsedQrda,
  SimulationAdjustment,
  ValidationFinding,
} from './types'

export interface QppMeasurementValue {
  isEndToEndReported: true
  performanceMet: number
  eligiblePopulationExclusion?: number
  eligiblePopulationException?: number
  performanceNotMet: number
  eligiblePopulation: number
}

export interface QppMeasurement {
  measureId: string
  value: QppMeasurementValue
}

export interface QppMeasurementSet {
  category: 'quality'
  submissionMethod: 'electronicHealthRecord'
  cehrtId?: string
  measurements: QppMeasurement[]
  programName?: string
  performanceStart?: string
  performanceEnd?: string
  source: 'qrda3'
}

export interface QppSubmissionJson {
  performanceYear?: number
  entityType?: string
  nationalProviderIdentifier?: string
  taxpayerIdentificationNumber?: string
  measurementSets: QppMeasurementSet[]
}

export interface SkippedQppMeasure {
  uuid: string
  reason: string
}

export interface QppJsonExportResult {
  payload: QppSubmissionJson
  warnings: string[]
  skippedMeasures: SkippedQppMeasure[]
  isSubmissionReady: boolean
}

export interface QppJsonOptions {
  /** Optional simulated patient gap adjustments keyed by `${uuid}#${index}`. */
  adjustments?: SimulationAdjustment
  /** Optional validation findings from `validateQrda` to factor into `isSubmissionReady`. */
  findings?: ValidationFinding[]
}

const PROGRAM_ENTITY_MAP: Record<string, { programName: string; entityType: string }> = {
  MIPS_INDIV: { programName: 'mips', entityType: 'individual' },
  MIPS_APP1_INDIV: { programName: 'app1', entityType: 'individual' },
  MIPS_GROUP: { programName: 'mips', entityType: 'group' },
  MIPS_APP1_GROUP: { programName: 'app1', entityType: 'group' },
  MIPS_VIRTUALGROUP: { programName: 'mips', entityType: 'virtualGroup' },
  MIPS_APMENTITY: { programName: 'mips', entityType: 'apm' },
  MIPS_APP1_APMENTITY: { programName: 'app1', entityType: 'apm' },
  MIPS_SUBGROUP: { programName: 'mips', entityType: 'subgroup' },
  APP_PLUS_INDIV: { programName: 'appPlus', entityType: 'individual' },
  APP_PLUS_GROUP: { programName: 'appPlus', entityType: 'group' },
  APP_PLUS_APMENTITY: { programName: 'appPlus', entityType: 'apm' },
}

export function mapProgramNameAndEntity(rawProgramName: string | null): {
  programName: string
  entityType: string
} | null {
  if (!rawProgramName) return null
  const upper = rawProgramName.trim().toUpperCase()
  if (!upper) return null
  return PROGRAM_ENTITY_MAP[upper] ?? { programName: upper.toLowerCase(), entityType: 'individual' }
}

function toIsoDate(raw: string | undefined): string | undefined {
  if (!raw) return undefined
  const digits = raw.trim().slice(0, 8)
  if (!/^\d{8}$/.test(digits)) return undefined
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`
}

function parsePerformanceYear(raw: string | undefined): number | undefined {
  if (!raw) return undefined
  const match = /^(\d{4})/.exec(raw.trim())
  if (!match) return undefined
  const year = Number(match[1])
  return Number.isFinite(year) ? year : undefined
}

export function buildQppJson(
  parsed: ParsedQrda,
  data: EcqmData,
  options: QppJsonOptions = {},
): QppJsonExportResult {
  const warnings: string[] = []
  const skippedMeasures: SkippedQppMeasure[] = []
  const adjustments = options.adjustments ?? {}

  const mappedProgram = mapProgramNameAndEntity(parsed.programName)
  if (!mappedProgram) {
    warnings.push('Missing program name (for example, MIPS_INDIV).')
  }

  const performanceStart = toIsoDate(parsed.reportingPeriod?.low)
  const performanceEnd = toIsoDate(parsed.reportingPeriod?.high)
  const performanceYear = parsePerformanceYear(parsed.reportingPeriod?.low)

  if (!performanceStart || !performanceEnd) {
    warnings.push('Missing or invalid reporting period dates.')
  }

  if (!parsed.ehrCertificationId) {
    warnings.push('Missing CMS EHR Certification ID (CEHRT ID).')
  } else if (parsed.ehrCertIdOidSource === 'legacy') {
    warnings.push('CEHRT ID uses a legacy OID rather than the CMS 2026 OID.')
  }

  if (!parsed.tin) {
    warnings.push('Missing Taxpayer Identification Number (TIN).')
  }

  const needsNpi = !mappedProgram || mappedProgram.entityType === 'individual'
  if (needsNpi && !parsed.npi) {
    warnings.push('Missing National Provider Identifier (NPI).')
  }

  const measurements: QppMeasurement[] = []

  parsed.measures.forEach((measure, index) => {
    const scoreKey = `${measure.eMeasureUuid}#${index}`
    const record = data.measures[measure.eMeasureUuid]

    if (!record) {
      skippedMeasures.push({
        uuid: measure.eMeasureUuid,
        reason: 'Measure UUID was not found in the loaded CMS 2026 catalog.',
      })
      return
    }

    if (measure.ambiguous) {
      skippedMeasures.push({
        uuid: measure.eMeasureUuid,
        reason: 'Multiple measure entries share this UUID; export single-stratum counts manually.',
      })
      return
    }

    const denom = measure.populations.DENOM
    const numer = measure.populations.NUMER
    if (denom === undefined || numer === undefined) {
      skippedMeasures.push({
        uuid: measure.eMeasureUuid,
        reason: 'Missing denominator or numerator count.',
      })
      return
    }

    const hasDenex = measure.populations.DENEX !== undefined
    const hasDenexcep = measure.populations.DENEXCEP !== undefined
    const denex = measure.populations.DENEX ?? 0
    const denexcep = measure.populations.DENEXCEP ?? 0
    const eligible = denom - denex - denexcep

    if (eligible < 0) {
      skippedMeasures.push({
        uuid: measure.eMeasureUuid,
        reason: `Exclusions and exceptions exceed denominator (${denom}).`,
      })
      return
    }

    const rawDelta = Math.trunc(adjustments[scoreKey] ?? 0)
    const direction = record.isInverse ? -1 : 1
    const adjustedNumer = Math.max(0, Math.min(eligible, numer + direction * rawDelta))

    if (rawDelta === 0 && numer > eligible) {
      warnings.push(
        `Measure ${record.measureId}: reported numerator (${numer}) exceeds eligible population (${eligible}).`,
      )
    }

    const value: QppMeasurementValue = {
      isEndToEndReported: true,
      performanceMet: adjustedNumer,
      ...(hasDenex ? { eligiblePopulationExclusion: denex } : {}),
      ...(hasDenexcep ? { eligiblePopulationException: denexcep } : {}),
      performanceNotMet: Math.max(0, eligible - adjustedNumer),
      eligiblePopulation: denom,
    }

    measurements.push({
      measureId: record.measureId,
      value,
    })
  })

  if (skippedMeasures.length > 0) {
    warnings.push(
      `${skippedMeasures.length} measure${skippedMeasures.length === 1 ? '' : 's'} skipped from QPP JSON export.`,
    )
  }

  const measurementSet: QppMeasurementSet = {
    category: 'quality',
    submissionMethod: 'electronicHealthRecord',
    ...(parsed.ehrCertificationId ? { cehrtId: parsed.ehrCertificationId } : {}),
    measurements,
    ...(mappedProgram ? { programName: mappedProgram.programName } : {}),
    ...(performanceStart ? { performanceStart } : {}),
    ...(performanceEnd ? { performanceEnd } : {}),
    source: 'qrda3',
  }

  const payload: QppSubmissionJson = {
    ...(performanceYear !== undefined ? { performanceYear } : {}),
    ...(mappedProgram ? { entityType: mappedProgram.entityType } : {}),
    ...(parsed.npi && needsNpi ? { nationalProviderIdentifier: parsed.npi } : {}),
    ...(parsed.tin ? { taxpayerIdentificationNumber: parsed.tin } : {}),
    measurementSets: [measurementSet],
  }

  const hasBlockers = (options.findings ?? []).some((f) => f.severity === 'fail')
  const isSubmissionReady =
    parsed.ok &&
    !hasBlockers &&
    warnings.length === 0 &&
    skippedMeasures.length === 0 &&
    measurements.length > 0

  return {
    payload,
    warnings,
    skippedMeasures,
    isSubmissionReady,
  }
}
