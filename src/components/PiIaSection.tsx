import { ChevronRight, CircleCheck, ClipboardList, MonitorCheck, TriangleExclamationPoint } from 'lucide-react'
import type {
  IaMeasureScoreItem,
  IaScoreResult,
  ParsedIaMeasure,
  ParsedPiMeasure,
  PiIaData,
  PiMeasureScoreItem,
  PiScoreResult,
  ReportingPeriod,
} from '../core/types'
import {
  formatReportingPeriod,
  hiePathwayLabel,
  iaMeasureStatusLabel,
  piMeasureStatusLabel,
} from '../lib/copy'
import { fmtNumber } from '../lib/format'

interface PiIaSectionProps {
  piSectionPresent: boolean
  iaSectionPresent: boolean
  piMeasures: ParsedPiMeasure[]
  iaMeasures: ParsedIaMeasure[]
  piReportingPeriod?: ReportingPeriod
  iaReportingPeriod?: ReportingPeriod
  piResult: PiScoreResult | null
  iaResult: IaScoreResult | null
  piIaData: PiIaData | null
  piManualOverride: number | null
  iaManualOverride: number | null
  smallPractice: boolean
}

function piStatusBadgeClass(status: PiMeasureScoreItem['status']): string {
  switch (status) {
    case 'scored':
    case 'attested-yes':
    case 'bonus-earned':
      return 'border-care-200 bg-care-50 text-care-800'
    case 'attested-no':
    case 'missing-value':
    case 'zero-denominator':
      return 'border-alert-200 bg-alert-50 text-alert-800'
    case 'unknown-measure':
      return 'border-amber-200 bg-amber-50 text-amber-900'
    case 'excluded':
    case 'bonus-capped':
    case 'bonus-not-earned':
    case 'not-selected-pathway':
    default:
      return 'border-rule bg-ink-50 text-ink-600'
  }
}

function iaStatusBadgeClass(status: IaMeasureScoreItem['status']): string {
  switch (status) {
    case 'attested-yes':
      return 'border-care-200 bg-care-50 text-care-800'
    case 'attested-no':
    case 'missing-value':
      return 'border-alert-200 bg-alert-50 text-alert-800'
    case 'unknown-measure':
    default:
      return 'border-amber-200 bg-amber-50 text-amber-900'
  }
}

function formatPiResultValue(parsed: ParsedPiMeasure | undefined, item: PiMeasureScoreItem): string {
  if (!parsed) return '—'
  if (parsed.kind === 'proportion') {
    if (parsed.numerator !== undefined && parsed.denominator !== undefined) {
      const pct = item.ratePercent !== null ? ` (${fmtNumber(item.ratePercent, 1)}%)` : ''
      return `${parsed.numerator} of ${parsed.denominator}${pct}`
    }
    return 'Missing count'
  }
  if (parsed.valueBool === true) return 'Yes'
  if (parsed.valueBool === false) return 'No'
  return 'Missing'
}

function formatPiPoints(item: PiMeasureScoreItem): string {
  if (item.maxPoints <= 0) return '—'
  return `${fmtNumber(item.earnedPoints, 1)} / ${fmtNumber(item.maxPoints, 1)}`
}

export function PiIaSection({
  piSectionPresent,
  iaSectionPresent,
  piMeasures,
  iaMeasures,
  piReportingPeriod,
  iaReportingPeriod,
  piResult,
  iaResult,
  piIaData,
  piManualOverride,
  iaManualOverride,
  smallPractice,
}: PiIaSectionProps) {
  if (!piSectionPresent && !iaSectionPresent) {
    return (
      <div className="rounded-xl bg-ink-50/80 px-4 py-3 text-[12px] leading-relaxed text-ink-600">
        No EHR Use (PI) or Improvement Activities (IA) section in this file. Adjust them as
        estimates in the panel on the right.
      </div>
    )
  }

  // Last reported value per measure ID matches scorePi and scoreIa deduplication.
  const parsedPiById = new Map<string, ParsedPiMeasure>()
  for (const m of piMeasures) {
    parsedPiById.set(m.measureId, m)
  }
  const parsedIaById = new Map<string, ParsedIaMeasure>()
  for (const m of iaMeasures) {
    parsedIaById.set(m.measureId, m)
  }

  const missingRefSections: string[] = []
  if (piSectionPresent && !piResult) missingRefSections.push('Promoting Interoperability')
  if (iaSectionPresent && !iaResult) missingRefSections.push('Improvement Activities')

  const hieLabel = piResult ? hiePathwayLabel(piResult.hiePathway) : null
  const piMinDays = piIaData?._meta.piReportingPeriodMinDays ?? 180
  const iaMinDays = piIaData?._meta.iaReportingPeriodMinDays ?? 90
  const piRawTotal = piResult
    ? Math.min(100, piResult.rawEarnedPoints + piResult.bonusPoints)
    : 0

  return (
    <div className="space-y-4 pt-1">
      {missingRefSections.length > 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] leading-relaxed text-amber-900">
          {missingRefSections.join(' / ')} section detected, but CMS 2026 reference data could not be loaded.
        </div>
      ) : null}
      {piSectionPresent && piResult ? (
        <section className="card min-w-0 p-4 sm:p-5" aria-labelledby="pi-section-heading">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3
                id="pi-section-heading"
                className="flex items-center gap-2 text-[14px] font-semibold tracking-[-0.01em] text-ink-900"
              >
                <MonitorCheck className="h-4 w-4 shrink-0 text-clinical-700" aria-hidden="true" />
                EHR Use (Promoting Interoperability)
              </h3>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-ink-600 tabular-nums">
                <span>
                  {fmtNumber(piResult.rawEarnedPoints, 1)} base
                  {piResult.bonusPoints > 0
                    ? ` + ${fmtNumber(piResult.bonusPoints, 1)} pts bonus`
                    : ''}
                </span>
                <span className="text-ink-300" aria-hidden="true">·</span>
                <span
                  className={
                    piResult.meetsMinDays === false || piResult.reportingDays === null
                      ? 'font-medium text-amber-800'
                      : ''
                  }
                >
                  {formatReportingPeriod(piReportingPeriod?.low, piReportingPeriod?.high)}
                  {piResult.reportingDays !== null ? ` · ${piResult.reportingDays} days` : ''}
                  {piResult.meetsMinDays === false ? ` (min ${piMinDays})` : ''}
                </span>
                {hieLabel ? (
                  <>
                    <span className="text-ink-300" aria-hidden="true">·</span>
                    <span className="font-medium text-ink-700">{hieLabel}</span>
                  </>
                ) : null}
              </div>
            </div>

            <div className="shrink-0 text-right tabular-nums">
              <div className="flex items-baseline justify-end gap-0.5">
                <span
                  className={`font-mono text-[22px] font-bold leading-none tracking-[-0.03em] ${
                    piResult.zeroScoreRisk ? 'text-alert-700' : 'text-ink-900'
                  }`}
                >
                  {fmtNumber(piResult.effectiveScore, 1)}
                </span>
                <span className="text-[11px] font-medium text-ink-500">/ 100</span>
              </div>
              {piManualOverride !== null ? (
                <p className="mt-1 text-[10.5px] font-medium text-amber-800">
                  Edited to {fmtNumber(piManualOverride, 1)} in simulator
                </p>
              ) : null}
            </div>
          </div>

          {piResult.zeroScoreRisk ? (
            <div className="mt-3 flex items-start gap-2 rounded-lg bg-alert-50 px-3 py-2.5 text-[11.5px] leading-snug text-alert-900">
              <TriangleExclamationPoint className="mt-0.5 h-3.5 w-3.5 shrink-0 text-alert-600" aria-hidden="true" />
              <div className="min-w-0">
                <strong className="font-semibold">
                  CMS scores 0 when a required check is missing or not met.
                </strong>{' '}
                Earned {fmtNumber(piRawTotal, 1)} pts before check.
                {piResult.failedRequiredIds.length > 0 ? (
                  <span className="block text-alert-800">
                    Not met: <span className="font-mono">{piResult.failedRequiredIds.join(', ')}</span>
                  </span>
                ) : null}
                {piResult.missingRequiredIds.length > 0 ? (
                  <span className="block text-alert-800">
                    Missing: <span className="font-mono">{piResult.missingRequiredIds.join(', ')}</span>
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}

          {piResult.notes.length > 0 ? (
            <ul className="mt-3 space-y-1 rounded-lg bg-ink-50/80 px-3 py-2 text-[11px] leading-snug text-ink-600">
              {piResult.notes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          ) : null}

          <div className="mt-4 border-t border-rule">
            <div className="hidden grid-cols-[minmax(0,1fr)_140px_108px_96px] gap-3 border-b border-rule-soft py-2 text-[10.5px] font-semibold text-ink-500 sm:grid">
              <span>Measure</span>
              <span>Result</span>
              <span>Status</span>
              <span className="whitespace-nowrap text-right">Points</span>
            </div>
            <ul className="divide-y divide-rule-soft">
              {piResult.items.map((item) => {
                const parsedItem = parsedPiById.get(item.measureId)
                const desc = piIaData?.piMeasures[item.measureId]?.description
                return (
                  <li
                    key={item.measureId}
                    className="py-2.5 sm:grid sm:grid-cols-[minmax(0,1fr)_140px_108px_96px] sm:items-start sm:gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-[12.5px] font-medium leading-snug text-ink-900">
                          {item.title}
                        </span>
                        <span className="font-mono text-[10.5px] text-ink-500">
                          {item.measureId}
                        </span>
                      </div>
                      {item.note && item.status !== 'scored' && item.status !== 'attested-yes' ? (
                        <p className="mt-0.5 text-[11px] leading-snug text-ink-500">{item.note}</p>
                      ) : null}
                      {desc ? (
                        <details className="mt-1">
                          <summary className="inline-flex cursor-pointer items-center gap-0.5 text-[10.5px] font-medium text-ink-500 hover:text-ink-800 focus:outline-none focus-visible:underline">
                            <ChevronRight className="details-chevron h-3 w-3" aria-hidden="true" />
                            Details
                          </summary>
                          <p className="mt-1 max-w-[68ch] whitespace-pre-line text-[11px] leading-relaxed text-ink-600">
                            {desc}
                          </p>
                        </details>
                      ) : null}
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px] tabular-nums sm:mt-0 sm:contents">
                      <span className="font-mono text-[11.5px] text-ink-800 sm:self-start">
                        {formatPiResultValue(parsedItem, item)}
                      </span>
                      <span className="sm:self-start">
                        <span className={`badge ${piStatusBadgeClass(item.status)}`}>
                          {piMeasureStatusLabel(item.status)}
                        </span>
                      </span>
                      <span className="min-w-[80px] whitespace-nowrap font-mono text-[11.5px] font-semibold text-ink-900 sm:self-start sm:text-right">
                        {formatPiPoints(item)}
                      </span>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        </section>
      ) : null}

      {iaSectionPresent && iaResult ? (
        <section className="card min-w-0 p-4 sm:p-5" aria-labelledby="ia-section-heading">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3
                id="ia-section-heading"
                className="flex items-center gap-2 text-[14px] font-semibold tracking-[-0.01em] text-ink-900"
              >
                <ClipboardList className="h-4 w-4 shrink-0 text-care-700" aria-hidden="true" />
                Improvement Activities
              </h3>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-ink-600 tabular-nums">
                <span className="inline-flex items-center gap-1 font-medium text-ink-700">
                  {iaResult.meetsRequirement ? (
                    <CircleCheck className="h-3.5 w-3.5 text-care-600" aria-hidden="true" />
                  ) : null}
                  {iaResult.attestedCount} of {iaResult.requiredCount}{' '}
                  {iaResult.requiredCount === 1 ? 'activity' : 'activities'} attested
                  {smallPractice ? ' (small practice)' : ''}
                </span>
                <span className="text-ink-300" aria-hidden="true">·</span>
                <span
                  className={
                    iaResult.meetsMinDays === false || iaResult.reportingDays === null
                      ? 'font-medium text-amber-800'
                      : ''
                  }
                >
                  {formatReportingPeriod(iaReportingPeriod?.low, iaReportingPeriod?.high)}
                  {iaResult.reportingDays !== null ? ` · ${iaResult.reportingDays} days` : ''}
                  {iaResult.meetsMinDays === false ? ` (min ${iaMinDays})` : ''}
                </span>
              </div>
            </div>

            <div className="shrink-0 text-right tabular-nums">
              <div className="flex items-baseline justify-end gap-0.5">
                <span className="font-mono text-[22px] font-bold leading-none tracking-[-0.03em] text-ink-900">
                  {fmtNumber(iaResult.score, 1)}
                </span>
                <span className="text-[11px] font-medium text-ink-500">/ 100</span>
              </div>
              {iaManualOverride !== null ? (
                <p className="mt-1 text-[10.5px] font-medium text-amber-800">
                  Edited to {fmtNumber(iaManualOverride, 1)} in simulator
                </p>
              ) : null}
            </div>
          </div>

          {iaResult.notes.length > 0 ? (
            <ul className="mt-3 space-y-1 rounded-lg bg-ink-50/80 px-3 py-2 text-[11px] leading-snug text-ink-600">
              {iaResult.notes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          ) : null}

          <div className="mt-4 border-t border-rule">
            <div className="hidden grid-cols-[minmax(0,1fr)_96px_112px] gap-3 border-b border-rule-soft py-2 text-[10.5px] font-semibold text-ink-500 sm:grid">
              <span>Activity</span>
              <span>Attested</span>
              <span className="text-right">Status</span>
            </div>
            <ul className="divide-y divide-rule-soft">
              {iaResult.items.map((item) => {
                const parsedItem = parsedIaById.get(item.measureId)
                const desc = piIaData?.iaMeasures[item.measureId]?.description
                const attestedText =
                  parsedItem?.valueBool === true
                    ? 'Yes'
                    : parsedItem?.valueBool === false
                      ? 'No'
                      : 'Missing'
                return (
                  <li
                    key={item.measureId}
                    className="py-2.5 sm:grid sm:grid-cols-[minmax(0,1fr)_96px_112px] sm:items-start sm:gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-[12.5px] font-medium leading-snug text-ink-900">
                          {item.title}
                        </span>
                        <span className="font-mono text-[10.5px] text-ink-500">
                          {item.measureId}
                        </span>
                      </div>
                      {desc ? (
                        <details className="mt-1">
                          <summary className="inline-flex cursor-pointer items-center gap-0.5 text-[10.5px] font-medium text-ink-500 hover:text-ink-800 focus:outline-none focus-visible:underline">
                            <ChevronRight className="details-chevron h-3 w-3" aria-hidden="true" />
                            Details
                          </summary>
                          <p className="mt-1 max-w-[68ch] whitespace-pre-line text-[11px] leading-relaxed text-ink-600">
                            {desc}
                          </p>
                        </details>
                      ) : null}
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2 text-[11.5px] sm:mt-0 sm:contents">
                      <span className="font-mono text-[11.5px] text-ink-800 sm:self-start">
                        {attestedText}
                      </span>
                      <span className="sm:self-start sm:text-right">
                        <span className={`badge ${iaStatusBadgeClass(item.status)}`}>
                          {iaMeasureStatusLabel(item.status)}
                        </span>
                      </span>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        </section>
      ) : null}
    </div>
  )
}
