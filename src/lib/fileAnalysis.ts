import { getEligible, getRatePercent, lookupMeasureRecord } from '../core/scorer'
import type { EcqmData, ParsedQrda, PiIaData, ValidationFinding } from '../core/types'
import { formatReportingPeriod, programNameLabel } from './copy'

const absent = 'Not provided'
const answer = (value?: boolean | null) => value == null ? absent : value ? 'Yes' : 'No'

export function reportedSections(parsed: ParsedQrda, data: EcqmData, reference: PiIaData | null) {
  const quality = parsed.measures.map(({ eMeasureUuid, populations, ambiguous }) => {
    const record = lookupMeasureRecord(data, eMeasureUuid)
    const label = record ? `${record.measureId} · ${record.title}` : 'Unrecognized measure'
    if (ambiguous || record?.metricType === 'multiPerformanceRate') {
      return { label, value: 'Multiple populations or rates. Review the XML.' }
    }
    const eligible = getEligible(populations)
    const rate = record ? getRatePercent(populations) : null
    const counts = [`Numerator ${populations.NUMER ?? absent}`, `Denominator ${populations.DENOM ?? absent}`]
    if (eligible !== null && eligible !== populations.DENOM) counts.push(`After exclusions ${eligible}`)
    counts.push(rate === null ? 'Rate unavailable' : `Rate ${rate.toFixed(1)}%`)
    return { label, value: counts.join(' · ') }
  })
  const pi = parsed.piMeasures.map((m) => {
    const title = reference?.piMeasures[m.measureId]?.title
    const label = title ? `${m.measureId} · ${title}` : m.measureId
    if (m.kind !== 'proportion') return { label, value: answer(m.valueBool) }
    const counts = []
    if (m.numerator != null || m.denominator != null) counts.push(`${m.numerator ?? absent} / ${m.denominator ?? absent}`)
    if (m.performanceRate != null) counts.push(`${(100 * m.performanceRate).toFixed(1)}%`)
    return { label, value: counts.join(' · ') || absent }
  })
  const ia = parsed.iaMeasures.map((m) => {
    const title = reference?.iaMeasures[m.measureId]?.title
    return { label: title ? `${m.measureId} · ${title}` : m.measureId, value: answer(m.valueBool) }
  })
  return [
    { title: 'Quality', rows: quality },
    { title: 'Promoting Interoperability', rows: pi },
    { title: 'Improvement Activities', rows: ia },
  ]
}

export function fileAnalysisText(
  parsed: ParsedQrda, sections: ReturnType<typeof reportedSections>, findings: ValidationFinding[], demo: boolean,
) {
  return [
    'QPPulse file analysis',
    `Program: ${parsed.programName ? programNameLabel(parsed.programName) : absent}`,
    `Reporting period: ${formatReportingPeriod(parsed.reportingPeriod?.low, parsed.reportingPeriod?.high)}`,
    `CMS structural validation: ${demo ? 'Failed · Synthetic sample for simulation only' : 'Not run on this upload'}`,
    'Submission readiness and data completeness: unverified',
    'Cost: unavailable',
    ...sections.flatMap(({ title, rows }) => [
      '', title, ...(rows.length ? rows.map(({ label, value }) => `${label}: ${value}`) : [absent]),
    ]),
    '', 'Local diagnostics',
    ...findings.map((f) => `${f.severity}: ${f.code}`),
  ].join('\n')
}
