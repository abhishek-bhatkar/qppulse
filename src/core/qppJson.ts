import populations from './cms/populations.json'
import { isSupportedProgram, blocksModel } from './validator'
import type { EcqmData, ParsedQrda, PopulationCode, ValidationFinding } from './types'
import type { StructureResult } from './qrdaStructure'

const populationIds: Record<string, Partial<Record<PopulationCode, string>>> = populations

function isoDate(date: string) {
  return `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}`
}

export function prepareQppJson(
  parsed: ParsedQrda,
  data: EcqmData,
  findings: ValidationFinding[],
  structure: StructureResult,
  endToEnd: boolean | null,
) {
  const blockers = new Set(findings.filter(blocksModel).map((f) => f.title))
  if (structure.errors.length) blockers.add('Resolve the structural errors listed below.')
  for (const issue of structure.conversionIssues ?? []) blockers.add(issue)
  if (!structure.errors.length && structure.organizerCount !== parsed.measures.length) {
    blockers.add('Some measure organizers could not be read. Partial export is unavailable.')
  }
  if (!isSupportedProgram(parsed)) blockers.add('Only 2026 Traditional MIPS individual reports are supported.')
  if (!parsed.measures.length) blockers.add('No Quality measures found.')
  if (parsed.piSectionPresent || parsed.iaSectionPresent || parsed.piMeasures.length || parsed.iaMeasures.length) {
    blockers.add('This converter supports Quality-only files. PI and IA cannot be omitted from a combined report.')
  }
  if (parsed.warnings.length) blockers.add('Resolve the XML parsing warnings before converting.')
  const { npi, tin, ehrCertificationId: cehrtId, reportingPeriod: period } = parsed
  if (!npi || !tin || !cehrtId || !/^(2026|2025|\d{2}15)C[A-Z0-9]{10}$/.test(cehrtId)) {
    blockers.add('A valid NPI, TIN and supported CMS EHR certification ID are required.')
  }
  if (period?.low !== '20260101' || period.high !== '20261231' || !parsed.hasReportingParametersAct) {
    blockers.add('Include an explicit full-year 2026 reporting period.')
  }
  const seen = new Set<string>()
  const measurements = []
  for (const m of parsed.measures) {
    const record = data.measures[m.eMeasureUuid]
    const ids = populationIds[m.eMeasureUuid]
    if (!ids || !record || record.metricType !== 'singlePerformanceRate' || m.ambiguous || seen.has(record.measureId)) {
      blockers.add(`Unsupported or duplicate Quality measure ${record?.measureId ?? m.eMeasureUuid}.`)
      continue
    }
    seen.add(record.measureId)
    const observations = m.observations ?? []
    if (observations.length !== Object.keys(ids).length || new Set(observations.map(o => o.code)).size !== observations.length ||
      observations.some(o => !o.populationUuid || ids[o.code] !== o.populationUuid.toUpperCase() ||
        !Number.isSafeInteger(m.populations[o.code]) || Number(o.raw) !== m.populations[o.code] || Number(o.raw) < 0)) {
      blockers.add(`Measure ${record.measureId} has missing, repeated or mismatched CMS population counts or IDs.`)
      continue
    }
    const { DENOM, NUMER, DENEX, DENEXCEP } = m.populations
    if (DENOM == null || NUMER == null || NUMER + (DENEX ?? 0) + (DENEXCEP ?? 0) > DENOM) {
      blockers.add(`Measure ${record.measureId} has inconsistent numerator, denominator or exclusions.`)
      continue
    }
    measurements.push({
      measureId: record.measureId,
      value: {
        isEndToEndReported: endToEnd,
        performanceMet: NUMER,
        eligiblePopulationExclusion: DENEX,
        eligiblePopulationException: DENEXCEP,
        performanceNotMet: DENOM - NUMER - (DENEX ?? 0) - (DENEXCEP ?? 0),
        eligiblePopulation: DENOM,
      },
    })
  }
  if (endToEnd === null || blockers.size || !period?.low || !period.high) return { blockers: [...blockers], payload: null }
  return {
    blockers: [],
    payload: {
      performanceYear: Number(period.low.slice(0, 4)),
      entityType: 'individual',
      nationalProviderIdentifier: npi,
      taxpayerIdentificationNumber: tin,
      measurementSets: [{
        category: 'quality', submissionMethod: 'electronicHealthRecord', cehrtId, measurements,
        programName: 'mips', performanceStart: isoDate(period.low), performanceEnd: isoDate(period.high), source: 'qrda3',
      }],
    },
  }
}
