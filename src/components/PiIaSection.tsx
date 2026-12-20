import {
  ArrowRight,
  ChevronRight,
  CircleCheck,
  ClipboardList,
  Minus,
  MonitorCheck,
  Plus,
  RotateCcw,
  TriangleExclamationPoint,
} from 'lucide-react'
import {
  PI_MANDATORY_ATTESTATION_IDS,
  activeEngagementLevelFor,
  piExclusionIdFor,
} from '../core/piIaScorer'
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
  activeEngagementLabel,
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
  piBaselineResult: PiScoreResult | null
  iaBaselineResult: IaScoreResult | null
  piResult: PiScoreResult | null
  iaResult: IaScoreResult | null
  piSimulatedIds: string[]
  iaSimulatedIds: string[]
  piHasWhatIf: boolean
  iaHasWhatIf: boolean
  iaExtraSimulatedCount: number
  piIaData: PiIaData | null
  piManualOverride: number | null
  iaManualOverride: number | null
  smallPractice: boolean
  onTogglePiAttestation: (measureId: string, value: boolean) => void
  onTogglePiExclusion: (exclusionId: string, value: boolean, relatedExclusionIds?: string[]) => void
  onResetPiWhatIf: () => void
  onToggleIaActivity: (measureId: string, value: boolean) => void
  onIaExtraCountChange: (count: number) => void
  onResetIaWhatIf: () => void
  onLoadFullSample?: () => void
}

const MAX_EXTRA_IA = 2
const MANDATORY_SET = new Set<string>(PI_MANDATORY_ATTESTATION_IDS)
const TOGGLEABLE_BOOLEAN_IDS = new Set<string>([
  'PI_EP_2',
  'PI_PHCDRR_1',
  'PI_PHCDRR_1_PRE',
  'PI_PHCDRR_1_PROD',
  'PI_PHCDRR_3',
  'PI_PHCDRR_3_PRE',
  'PI_PHCDRR_3_PROD',
])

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
  if (!parsed) return 'Missing'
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

function YesNoToggle({
  label,
  value,
  onChange,
}: {
  label: string
  value: boolean | null | undefined
  onChange: (next: boolean) => void
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="no-print inline-flex shrink-0 rounded-md border border-rule bg-ink-50 p-0.5"
    >
      <button
        type="button"
        aria-pressed={value === true}
        onClick={() => onChange(true)}
        className={`rounded px-2 py-0.5 text-[11px] font-semibold leading-tight transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 ${
          value === true
            ? 'bg-care-700 text-white'
            : 'text-ink-600 hover:bg-white hover:text-ink-900'
        }`}
      >
        Yes
      </button>
      <button
        type="button"
        aria-pressed={value === false}
        onClick={() => onChange(false)}
        className={`rounded px-2 py-0.5 text-[11px] font-semibold leading-tight transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 ${
          value === false
            ? 'bg-alert-700 text-white'
            : 'text-ink-600 hover:bg-white hover:text-ink-900'
        }`}
      >
        No
      </button>
    </div>
  )
}

function EngagementBadge({ measureId }: { measureId: string }) {
  const info = activeEngagementLabel(activeEngagementLevelFor(measureId))
  if (!info) return null
  const isLevel2 = info.label === 'Level 2'
  return (
    <span
      title={info.title}
      className={`badge ${
        isLevel2
          ? 'border-care-200 bg-care-50 text-care-800'
          : 'border-amber-200 bg-amber-50 text-amber-900'
      }`}
    >
      {info.label}
    </span>
  )
}

function WhatIfNotice({
  hasChanges,
  onReset,
  sectionLabel,
}: {
  hasChanges: boolean
  onReset: () => void
  sectionLabel: string
}) {
  return (
    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-ink-50/80 px-3 py-1.5 text-[11px] leading-snug text-ink-600">
      <span>What-if preview only — does not change your EHR file or CMS JSON export.</span>
      {hasChanges ? (
        <div className="flex shrink-0 items-center gap-2">
          <span className="pill-clinical">Simulated</span>
          <button
            type="button"
            onClick={onReset}
            aria-label={`Reset ${sectionLabel} what-if changes to file`}
            className="no-print inline-flex items-center gap-1 font-semibold text-clinical-700 underline decoration-clinical-300 underline-offset-2 hover:text-ink-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Reset to file
          </button>
        </div>
      ) : null}
    </div>
  )
}

export function PiIaSection({
  piSectionPresent,
  iaSectionPresent,
  piMeasures,
  iaMeasures,
  piReportingPeriod,
  iaReportingPeriod,
  piBaselineResult,
  iaBaselineResult,
  piResult,
  iaResult,
  piSimulatedIds,
  iaSimulatedIds,
  piHasWhatIf,
  iaHasWhatIf,
  iaExtraSimulatedCount,
  piIaData,
  piManualOverride,
  iaManualOverride,
  smallPractice,
  onTogglePiAttestation,
  onTogglePiExclusion,
  onResetPiWhatIf,
  onToggleIaActivity,
  onIaExtraCountChange,
  onResetIaWhatIf,
  onLoadFullSample,
}: PiIaSectionProps) {
  if (!piSectionPresent && !iaSectionPresent) {
    return (
      <div
        id="pi-section"
        className="scroll-mt-24 rounded-xl bg-ink-50/80 px-3.5 py-2 text-[11.5px] leading-snug text-ink-600"
      >
        <span id="ia-section" className="sr-only scroll-mt-24" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            No EHR Use (PI) or Improvement Activities (IA) section in this file. Adjust them as
            estimates in the panel on the right.
          </span>
          {onLoadFullSample ? (
            <button
              type="button"
              onClick={onLoadFullSample}
              className="no-print whitespace-nowrap font-semibold text-clinical-700 underline decoration-clinical-300 underline-offset-2 hover:text-clinical-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
            >
              Load Full (PI + IA) sample
            </button>
          ) : null}
        </div>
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
  const piSimulatedSet = new Set(piSimulatedIds)
  const iaSimulatedSet = new Set(iaSimulatedIds)

  const missingRefSections: string[] = []
  if (piSectionPresent && !piResult) missingRefSections.push('Promoting Interoperability')
  if (iaSectionPresent && !iaResult) missingRefSections.push('Improvement Activities')

  const hieLabel = piResult ? hiePathwayLabel(piResult.hiePathway) : null
  const piMinDays = piIaData?._meta.piReportingPeriodMinDays ?? 180
  const iaMinDays = piIaData?._meta.iaReportingPeriodMinDays ?? 90
  const piRawTotal = piResult
    ? Math.min(100, piResult.rawEarnedPoints + piResult.bonusPoints)
    : 0
  const piScoreChanged =
    piBaselineResult !== null &&
    piResult !== null &&
    Math.abs(piBaselineResult.effectiveScore - piResult.effectiveScore) > 1e-6
  const iaScoreChanged =
    iaBaselineResult !== null &&
    iaResult !== null &&
    Math.abs(iaBaselineResult.score - iaResult.score) > 1e-6

  // Show missing required boolean measures (e.g. missing SRA or omitted PI_EP_2 after disabling exclusion)
  // so users can immediately see why PI scores 0 and test attesting them Yes.
  const missingBooleanRows = piResult
    ? piResult.missingRequiredIds.filter((id) => {
        if (piResult.items.some((item) => item.measureId === id)) return false
        return MANDATORY_SET.has(id) || piIaData?.piMeasures[id]?.metricType === 'boolean'
      })
    : []

  return (
    <div className="space-y-2.5 pt-0.5">
      {missingRefSections.length > 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] leading-relaxed text-amber-900">
          {missingRefSections.join(' / ')} section detected, but CMS 2026 reference data could not be loaded.
        </div>
      ) : null}

      {piSectionPresent && piResult ? (
        <section
          id="pi-section"
          className="card min-w-0 scroll-mt-24 p-3 sm:p-3.5"
          aria-labelledby="pi-section-heading"
        >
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
              <div className="flex items-baseline justify-end gap-1.5">
                {piScoreChanged && piBaselineResult ? (
                  <span className="inline-flex items-center gap-1 font-mono text-[12px] font-medium text-ink-500">
                    <span>{fmtNumber(piBaselineResult.effectiveScore, 1)}</span>
                    <ArrowRight className="h-3 w-3 text-ink-400" aria-hidden="true" />
                  </span>
                ) : null}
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
              ) : piHasWhatIf ? (
                <p className="mt-1 text-[10.5px] font-medium text-clinical-700">
                  Simulated preview
                </p>
              ) : null}
            </div>
          </div>

          <WhatIfNotice
            hasChanges={piHasWhatIf}
            onReset={onResetPiWhatIf}
            sectionLabel="PI"
          />

          {piResult.zeroScoreRisk ? (
            <div className="mt-2 flex items-start gap-2 rounded-lg bg-alert-50 px-3 py-2.5 text-[11.5px] leading-snug text-alert-900">
              <TriangleExclamationPoint className="mt-0.5 h-3.5 w-3.5 shrink-0 text-alert-600" aria-hidden="true" />
              <div className="min-w-0">
                <strong className="font-semibold">
                  CMS scores 0 when a required check is missing or not met.
                </strong>{' '}
                Earned {fmtNumber(piRawTotal, 1)} pts before check.
                {piResult.failedRequiredIds.length > 0 ? (
                  <span className="block text-alert-800">
                    Not met:{' '}
                    {piResult.failedRequiredIds
                      .map((id) => piIaData?.piMeasures[id]?.title ?? id)
                      .join(', ')}
                  </span>
                ) : null}
                {piResult.missingRequiredIds.length > 0 ? (
                  <span className="block text-alert-800">
                    Missing:{' '}
                    {piResult.missingRequiredIds
                      .map((id) => piIaData?.piMeasures[id]?.title ?? id)
                      .join(', ')}
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}

          {piResult.notes.length > 0 ? (
            <ul className="mt-2 space-y-1 rounded-lg bg-ink-50/80 px-3 py-2 text-[11px] leading-snug text-ink-600">
              {piResult.notes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          ) : null}

          <div className="mt-2.5 border-t border-rule">
            <div className="hidden grid-cols-[minmax(0,1fr)_168px_108px_96px] gap-3 border-b border-rule-soft py-1.5 text-[10px] font-semibold text-ink-500 md:grid">
              <span>Measure</span>
              <span>Result / What-if</span>
              <span>Status</span>
              <span className="whitespace-nowrap text-right">Points</span>
            </div>
            <ul className="divide-y divide-rule-soft">
              {piResult.items.map((item) => {
                const parsedItem = parsedPiById.get(item.measureId)
                const record = piIaData?.piMeasures[item.measureId]
                const desc = record?.description
                const isMandatoryGate = MANDATORY_SET.has(item.measureId)
                const isExclusionRow = record?.reportingCategory === 'exclusion'
                const primaryExclId = piExclusionIdFor(item.measureId)
                const baseId = item.measureId.replace(/_(PRE|PROD)$/, '')
                const allRelatedExclIds =
                  piIaData?.piMeasures[baseId]?.exclusion && piIaData.piMeasures[baseId].exclusion.length > 0
                    ? piIaData.piMeasures[baseId].exclusion
                    : primaryExclId
                      ? [primaryExclId]
                      : []
                const isSimulated = piSimulatedSet.has(item.measureId)
                const hasEngagementBadge = activeEngagementLevelFor(item.measureId) !== null
                const displayTitle = hasEngagementBadge
                  ? item.title.replace(/\s+Active Engagement Level [12]$/, '')
                  : item.title

                const canToggleBoolean =
                  !isExclusionRow &&
                  (isMandatoryGate ||
                    (TOGGLEABLE_BOOLEAN_IDS.has(item.measureId) && parsedItem?.kind === 'boolean'))

                return (
                  <li
                    key={item.measureId}
                    className={`py-1.5 md:grid md:grid-cols-[minmax(0,1fr)_168px_108px_96px] md:items-start md:gap-3 ${
                      isSimulated ? 'bg-clinical-50/40 -mx-2 px-2 rounded-lg' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-[12.5px] font-medium leading-snug text-ink-900">
                          {displayTitle}
                        </span>
                        <span className="font-mono text-[10.5px] text-ink-500">
                          {item.measureId}
                        </span>
                        <EngagementBadge measureId={item.measureId} />
                        {isSimulated ? (
                          <span className="badge border-clinical-200 bg-clinical-50 text-clinical-700">
                            Simulated
                          </span>
                        ) : null}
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

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px] tabular-nums md:mt-0 md:contents">
                      <div className="flex flex-wrap items-center gap-2 md:flex-col md:items-start md:gap-1">
                        {isExclusionRow ? (
                          <YesNoToggle
                            label={`${item.title} (${item.measureId}) what-if`}
                            value={parsedItem?.valueBool}
                            onChange={(next) => onTogglePiExclusion(item.measureId, next)}
                          />
                        ) : canToggleBoolean ? (
                          <YesNoToggle
                            label={`${item.title} (${item.measureId}) what-if`}
                            value={parsedItem?.valueBool}
                            onChange={(next) => onTogglePiAttestation(item.measureId, next)}
                          />
                        ) : (
                          <span className="font-mono text-[11.5px] text-ink-800">
                            {formatPiResultValue(parsedItem, item)}
                          </span>
                        )}
                        {isExclusionRow || canToggleBoolean ? (
                          <span className="hidden print:inline font-mono text-[11.5px] text-ink-800">
                            {parsedItem?.valueBool === true
                              ? 'Yes'
                              : parsedItem?.valueBool === false
                                ? 'No'
                                : 'Missing'}
                          </span>
                        ) : null}

                        {primaryExclId ? (
                          <button
                            type="button"
                            aria-label={`${item.isExcluded ? 'Include' : 'Exclude'} ${item.title} (${item.measureId})`}
                            onClick={() =>
                              item.isExcluded
                                ? onTogglePiExclusion(primaryExclId, false, allRelatedExclIds)
                                : onTogglePiExclusion(primaryExclId, true)
                            }
                            className="no-print inline-flex items-center rounded border border-rule bg-white px-2 py-0.5 text-[10.5px] font-semibold text-clinical-700 transition-colors hover:border-clinical-300 hover:bg-clinical-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
                          >
                            {item.isExcluded ? 'Include' : 'Exclude'}
                          </button>
                        ) : null}
                      </div>

                      <span className="md:self-start">
                        <span className={`badge ${piStatusBadgeClass(item.status)}`}>
                          {piMeasureStatusLabel(item.status)}
                        </span>
                      </span>
                      <span className="min-w-[80px] whitespace-nowrap font-mono text-[11.5px] font-semibold text-ink-900 md:self-start md:text-right">
                        {formatPiPoints(item)}
                      </span>
                    </div>
                  </li>
                )
              })}

              {missingBooleanRows.map((measureId) => {
                const record = piIaData?.piMeasures[measureId]
                const title = record?.title ?? measureId
                const isMandatory = MANDATORY_SET.has(measureId)
                return (
                  <li
                    key={`missing-${measureId}`}
                    className="py-1.5 md:grid md:grid-cols-[minmax(0,1fr)_168px_108px_96px] md:items-start md:gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-[12.5px] font-medium leading-snug text-ink-900">
                          {title}
                        </span>
                        <span className="font-mono text-[10.5px] text-ink-500">{measureId}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-alert-800">
                        {isMandatory
                          ? 'Missing from file — CMS assigns 0 points to PI if omitted.'
                          : 'Missing from file — attest Yes or claim an exclusion.'}
                      </p>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px] tabular-nums md:mt-0 md:contents">
                      <YesNoToggle
                        label={`${title} (${measureId}) what-if`}
                        value={null}
                        onChange={(next) => onTogglePiAttestation(measureId, next)}
                      />
                      <span className="hidden print:inline font-mono text-[11.5px] text-ink-800">
                        Missing
                      </span>
                      <span className="md:self-start">
                        <span className={`badge ${piStatusBadgeClass('missing-value')}`}>
                          {piMeasureStatusLabel('missing-value')}
                        </span>
                      </span>
                      <span className="min-w-[80px] whitespace-nowrap font-mono text-[11.5px] font-semibold text-ink-500 md:self-start md:text-right">
                        —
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
        <section
          id="ia-section"
          className="card min-w-0 scroll-mt-24 p-3 sm:p-3.5"
          aria-labelledby="ia-section-heading"
        >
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
              <div className="flex items-baseline justify-end gap-1.5">
                {iaScoreChanged && iaBaselineResult ? (
                  <span className="inline-flex items-center gap-1 font-mono text-[12px] font-medium text-ink-500">
                    <span>{fmtNumber(iaBaselineResult.score, 1)}</span>
                    <ArrowRight className="h-3 w-3 text-ink-400" aria-hidden="true" />
                  </span>
                ) : null}
                <span className="font-mono text-[22px] font-bold leading-none tracking-[-0.03em] text-ink-900">
                  {fmtNumber(iaResult.score, 1)}
                </span>
                <span className="text-[11px] font-medium text-ink-500">/ 100</span>
              </div>
              {iaManualOverride !== null ? (
                <p className="mt-1 text-[10.5px] font-medium text-amber-800">
                  Edited to {fmtNumber(iaManualOverride, 1)} in simulator
                </p>
              ) : iaHasWhatIf ? (
                <p className="mt-1 text-[10.5px] font-medium text-clinical-700">
                  Simulated preview
                </p>
              ) : null}
            </div>
          </div>

          <WhatIfNotice
            hasChanges={iaHasWhatIf}
            onReset={onResetIaWhatIf}
            sectionLabel="IA"
          />

          {iaResult.notes.length > 0 ? (
            <ul className="mt-2 space-y-1 rounded-lg bg-ink-50/80 px-3 py-2 text-[11px] leading-snug text-ink-600">
              {iaResult.notes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          ) : null}

          <div className="mt-2.5 border-t border-rule">
            <div className="hidden grid-cols-[minmax(0,1fr)_120px_112px] gap-3 border-b border-rule-soft py-1.5 text-[10px] font-semibold text-ink-500 sm:grid">
              <span>Activity</span>
              <span>What-if</span>
              <span className="text-right">Status</span>
            </div>
            <ul className="divide-y divide-rule-soft">
              {iaResult.items.map((item) => {
                const parsedItem = parsedIaById.get(item.measureId)
                const desc = piIaData?.iaMeasures[item.measureId]?.description
                const isSimulated = iaSimulatedSet.has(item.measureId)
                return (
                  <li
                    key={item.measureId}
                    className={`py-1.5 sm:grid sm:grid-cols-[minmax(0,1fr)_120px_112px] sm:items-start sm:gap-3 ${
                      isSimulated ? 'bg-clinical-50/40 -mx-2 px-2 rounded-lg' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-[12.5px] font-medium leading-snug text-ink-900">
                          {item.title}
                        </span>
                        <span className="font-mono text-[10.5px] text-ink-500">
                          {item.measureId}
                        </span>
                        {isSimulated ? (
                          <span className="badge border-clinical-200 bg-clinical-50 text-clinical-700">
                            Simulated
                          </span>
                        ) : null}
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
                      <div className="sm:self-start">
                        <YesNoToggle
                          label={`${item.title} (${item.measureId}) what-if`}
                          value={parsedItem?.valueBool}
                          onChange={(next) => onToggleIaActivity(item.measureId, next)}
                        />
                        <span className="hidden print:inline font-mono text-[11.5px] text-ink-800">
                          {parsedItem?.valueBool === true
                            ? 'Yes'
                            : parsedItem?.valueBool === false
                              ? 'No'
                              : 'Missing'}
                        </span>
                      </div>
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

          <div className="no-print mt-1.5 flex flex-wrap items-center justify-between gap-3 border-t border-rule-soft pt-1.5">
            <div className="min-w-0">
              <p className="text-[12px] font-medium text-ink-800">Extra simulated activities</p>
              <p className="mt-0.5 text-[11px] text-ink-500">
                Test attesting 1–2 additional CMS activities without altering your file.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                className="btn-stepper"
                disabled={iaExtraSimulatedCount <= 0}
                onClick={() => onIaExtraCountChange(Math.max(0, iaExtraSimulatedCount - 1))}
                aria-label="Remove one extra simulated IA activity"
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span
                className="min-w-[24px] text-center font-mono text-[13px] font-semibold text-ink-900 tabular-nums"
                aria-live="polite"
              >
                {iaExtraSimulatedCount}
              </span>
              <button
                type="button"
                className="btn-stepper"
                disabled={iaExtraSimulatedCount >= MAX_EXTRA_IA}
                onClick={() => onIaExtraCountChange(Math.min(MAX_EXTRA_IA, iaExtraSimulatedCount + 1))}
                aria-label="Add one extra simulated IA activity"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* Ensure missing anchor still lands near the section when only one of PI/IA is present */}
      {piSectionPresent && !iaSectionPresent ? <span id="ia-section" className="sr-only scroll-mt-24" /> : null}
      {!piSectionPresent && iaSectionPresent ? <span id="pi-section" className="sr-only scroll-mt-24" /> : null}
    </div>
  )
}
