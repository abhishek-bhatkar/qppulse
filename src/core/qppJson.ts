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

export interface QppPiProportionValue {
  numerator: number
  denominator: number
}

export interface QppPiMeasurement {
  measureId: string
  value: QppPiProportionValue | boolean
}

export interface QppIaMeasurement {
  measureId: string
  value: boolean
}

export interface QppQualityMeasurementSet {
  category: 'quality'
  submissionMethod: 'electronicHealthRecord'
  cehrtId?: string
  measurements: QppMeasurement[]
  programName?: string
  performanceStart?: string
  performanceEnd?: string
  source: 'qrda3'
}

export interface QppPiMeasurementSet {
  category: 'pi'
  submissionMethod: 'electronicHealthRecord'
  cehrtId?: string
  measurements: QppPiMeasurement[]
  programName?: string
  performanceStart?: string
  performanceEnd?: string
  source: 'qrda3'
}

export interface QppIaMeasurementSet {
  category: 'ia'
  submissionMethod: 'electronicHealthRecord'
  measurements: QppIaMeasurement[]
  programName?: string
  performanceStart?: string
  performanceEnd?: string
  source: 'qrda3'
}

export type QppMeasurementSet =
  | QppQualityMeasurementSet
  | QppPiMeasurementSet
  | QppIaMeasurementSet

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

  const measurementSet: QppQualityMeasurementSet = {
    category: 'quality',
    submissionMethod: 'electronicHealthRecord',
    ...(parsed.ehrCertificationId ? { cehrtId: parsed.ehrCertificationId } : {}),
    measurements,
    ...(mappedProgram ? { programName: mappedProgram.programName } : {}),
    ...(performanceStart ? { performanceStart } : {}),
    ...(performanceEnd ? { performanceEnd } : {}),
    source: 'qrda3',
  }

  const measurementSets: QppMeasurementSet[] = [measurementSet]

  if (parsed.piSectionPresent && parsed.piMeasures.length > 0) {
    const piById = new Map<string, ParsedQrda['piMeasures'][number]>()
    for (const m of parsed.piMeasures) {
      if (['PI_ONCDIR_1', 'PI_ONCACB_1'].includes(m.measureId.toUpperCase())) {
        warnings.push(`Removed PI attestation ${m.measureId} omitted; obtain a corrected source record.`)
        continue
      }
      if (piById.has(m.measureId)) {
        warnings.push(`Duplicate PI measure ${m.measureId}; using the last reported entry.`)
      }
      piById.set(m.measureId, m)
    }

    const piMeasurements: QppPiMeasurement[] = []
    for (const m of piById.values()) {
      if (m.kind === 'proportion') {
        if (m.numerator === undefined || m.denominator === undefined) {
          warnings.push(`PI measure ${m.measureId} is missing numerator or denominator; omitted from QPP JSON export.`)
          continue
        }
        piMeasurements.push({
          measureId: m.measureId,
          value: {
            numerator: m.numerator,
            denominator: m.denominator,
          },
        })
      } else if (m.kind === 'boolean') {
        if (m.valueBool === null || m.valueBool === undefined) {
          warnings.push(`PI measure ${m.measureId} has no readable Y/N attestation; omitted from QPP JSON export.`)
          continue
        }
        piMeasurements.push({
          measureId: m.measureId,
          value: m.valueBool,
        })
      }
    }

    if (piMeasurements.length > 0) {
      const piRawStart = toIsoDate(parsed.piReportingPeriod?.low)
      const piRawEnd = toIsoDate(parsed.piReportingPeriod?.high)
      if (!piRawStart || !piRawEnd) {
        warnings.push('PI section is missing its own reporting period; falling back to document-level dates.')
      }
      const piStart = piRawStart ?? performanceStart
      const piEnd = piRawEnd ?? performanceEnd
      measurementSets.push({
        category: 'pi',
        submissionMethod: 'electronicHealthRecord',
        ...(parsed.ehrCertificationId ? { cehrtId: parsed.ehrCertificationId } : {}),
        measurements: piMeasurements,
        ...(mappedProgram ? { programName: mappedProgram.programName } : {}),
        ...(piStart ? { performanceStart: piStart } : {}),
        ...(piEnd ? { performanceEnd: piEnd } : {}),
        source: 'qrda3',
      })
    }
  }

  if (parsed.iaSectionPresent && parsed.iaMeasures.length > 0) {
    const iaById = new Map<string, ParsedQrda['iaMeasures'][number]>()
    for (const m of parsed.iaMeasures) {
      if (iaById.has(m.measureId)) {
        warnings.push(`Duplicate IA activity ${m.measureId}; using the last reported entry.`)
      }
      iaById.set(m.measureId, m)
    }

    const iaMeasurements: QppIaMeasurement[] = []
    for (const m of iaById.values()) {
      if (m.valueBool === null || m.valueBool === undefined) {
        warnings.push(`IA activity ${m.measureId} has no readable Y/N attestation; omitted from QPP JSON export.`)
        continue
      }
      iaMeasurements.push({
        measureId: m.measureId,
        value: m.valueBool,
      })
    }

    if (iaMeasurements.length > 0) {
      const iaRawStart = toIsoDate(parsed.iaReportingPeriod?.low)
      const iaRawEnd = toIsoDate(parsed.iaReportingPeriod?.high)
      if (!iaRawStart || !iaRawEnd) {
        warnings.push('IA section is missing its own reporting period; falling back to document-level dates.')
      }
      const iaStart = iaRawStart ?? performanceStart
      const iaEnd = iaRawEnd ?? performanceEnd
      // Mirror CMS IaSectionEncoder/PiSectionEncoder: IA omits cehrtId.
      measurementSets.push({
        category: 'ia',
        submissionMethod: 'electronicHealthRecord',
        measurements: iaMeasurements,
        ...(mappedProgram ? { programName: mappedProgram.programName } : {}),
        ...(iaStart ? { performanceStart: iaStart } : {}),
        ...(iaEnd ? { performanceEnd: iaEnd } : {}),
        source: 'qrda3',
      })
    }
  }

  const payload: QppSubmissionJson = {
    ...(performanceYear !== undefined ? { performanceYear } : {}),
    ...(mappedProgram ? { entityType: mappedProgram.entityType } : {}),
    ...(parsed.npi && needsNpi ? { nationalProviderIdentifier: parsed.npi } : {}),
    ...(parsed.tin ? { taxpayerIdentificationNumber: parsed.tin } : {}),
    measurementSets,
  }

  // No conversion has been verified for submission or reconciliation.
  const isSubmissionReady = false

  return {
    payload,
    warnings,
    skippedMeasures,
    isSubmissionReady,
  }
}
