import { useState } from 'react'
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

function normalizeTitle(title: string): string {
  return title.replace(/\s+/g, ' ').trim()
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
      className={`badge shrink-0 py-[2px] text-[10px] ${
        isLevel2
          ? 'border-care-200 bg-care-50 text-care-800'
          : 'border-amber-200 bg-amber-50 text-amber-900'
      }`}
    >
      {info.label}
    </span>
  )
}

function ExpandChevron({
  open,
  drawerId,
  measureId,
  onToggle,
}: {
  open: boolean
  drawerId: string
  measureId: string
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      className="inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-500 transition-colors hover:bg-ink-100/70 hover:text-ink-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
      aria-expanded={open}
      aria-controls={drawerId}
      aria-label={open ? `Hide details for ${measureId}` : `Show details for ${measureId}`}
      onClick={onToggle}
    >
      <ChevronRight
        className={`details-chevron h-3.5 w-3.5 ${open ? 'rotate-90' : ''}`}
        aria-hidden="true"
      />
    </button>
  )
}

function SectionWhatIfControls({
  onReset,
  sectionLabel,
}: {
  onReset: () => void
  sectionLabel: string
}) {
  return (
    <>
      <span className="text-ink-300" aria-hidden="true">·</span>
      <span className="inline-flex shrink-0 items-center gap-1.5">
        <span className="pill-clinical py-0 text-[10px]">Simulated</span>
        <button
          type="button"
          onClick={onReset}
          aria-label={`Reset ${sectionLabel} what-if changes to file`}
          className="no-print inline-flex items-center gap-1 whitespace-nowrap font-semibold text-clinical-700 underline decoration-clinical-300 underline-offset-2 hover:text-ink-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          Reset to file
        </button>
      </span>
    </>
  )
}

interface PiRowProps {
  item: PiMeasureScoreItem
  parsedItem: ParsedPiMeasure | undefined
  piIaData: PiIaData | null
  isSimulated: boolean
  onTogglePiAttestation: (measureId: string, value: boolean) => void
  onTogglePiExclusion: (exclusionId: string, value: boolean, relatedExclusionIds?: string[]) => void
}

function PiRow({
  item,
  parsedItem,
  piIaData,
  isSimulated,
  onTogglePiAttestation,
  onTogglePiExclusion,
}: PiRowProps) {
  const [open, setOpen] = useState(false)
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
  const fullTitle = normalizeTitle(item.title)
  const hasEngagementBadge = activeEngagementLevelFor(item.measureId) !== null
  const displayTitle = hasEngagementBadge
    ? fullTitle.replace(/\s+Active Engagement Level [12]$/, '')
    : fullTitle
  const canToggleBoolean =
    !isExclusionRow &&
    (isMandatoryGate ||
      (TOGGLEABLE_BOOLEAN_IDS.has(item.measureId) && parsedItem?.kind === 'boolean'))
  const drawerId = `pi-details-${item.measureId.replace(/[^a-zA-Z0-9_-]/g, '-')}`

  return (
    <li
      className={`border-b border-rule-soft last:border-b-0 transition-colors ${
        isSimulated ? 'bg-clinical-50/40' : 'bg-white hover:bg-ink-50/50'
      }`}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 px-3 py-1.5 sm:px-3.5 md:grid-cols-[minmax(0,1fr)_204px_102px_74px_22px] md:gap-x-3 print:grid-cols-[minmax(0,1fr)_120px_96px_74px]">
        {/* Measure */}
        <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-1.5">
          <span
            className="min-w-0 truncate text-[12.5px] font-medium leading-tight text-ink-900"
            title={displayTitle}
          >
            {displayTitle}
          </span>
          <EngagementBadge measureId={item.measureId} />
          <span className="shrink-0 whitespace-nowrap font-mono text-[10.5px] leading-none text-ink-500">
            {item.measureId}
          </span>
          {isSimulated ? (
            <span className="badge shrink-0 border-clinical-200 bg-clinical-50 py-[2px] text-[10px] text-clinical-700">
              Simulated
            </span>
          ) : null}
        </div>

        {/* Chevron (top-right on mobile, col 5 on desktop) */}
        <div className="no-print col-start-2 row-start-1 flex items-center justify-end md:col-start-5 md:justify-self-end">
          <ExpandChevron
            open={open}
            drawerId={drawerId}
            measureId={item.measureId}
            onToggle={() => setOpen((value) => !value)}
          />
        </div>

        {/* Result / What-if · Status · Points */}
        <div className="col-span-2 row-start-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11.5px] tabular-nums md:contents print:contents">
          <div className="flex items-center gap-1.5 whitespace-nowrap md:col-start-2 md:row-start-1">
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
              <span className="whitespace-nowrap font-mono text-[11.5px] text-ink-800">
                {formatPiResultValue(parsedItem, item)}
              </span>
            )}
            {isExclusionRow || canToggleBoolean ? (
              <span className="hidden font-mono text-[11.5px] text-ink-800 print:inline">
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
                className="no-print inline-flex shrink-0 items-center whitespace-nowrap rounded border border-rule bg-white px-2 py-0.5 text-[10.5px] font-semibold leading-tight text-clinical-700 transition-colors hover:border-clinical-300 hover:bg-clinical-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
              >
                {item.isExcluded ? 'Include' : 'Exclude'}
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-2 md:contents print:contents">
            <span className="flex items-center md:col-start-3 md:row-start-1">
              <span className={`badge py-[3px] text-[10px] ${piStatusBadgeClass(item.status)}`}>
                {piMeasureStatusLabel(item.status)}
              </span>
            </span>
            <span className="min-w-[66px] whitespace-nowrap text-right font-mono text-[11.5px] font-semibold text-ink-900 md:col-start-4 md:row-start-1">
              {formatPiPoints(item)}
            </span>
          </div>
        </div>
      </div>

      {open ? (
        <div id={drawerId} className="bg-ink-50/70 px-3.5 py-2 text-[11px] leading-snug text-ink-600">
          <p className="text-pretty text-[12px] font-semibold leading-snug text-ink-900">
            {fullTitle}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-ink-500">
            <span className="font-mono font-semibold text-ink-600">{item.measureId}</span>
            {activeEngagementLevelFor(item.measureId) ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{activeEngagementLabel(activeEngagementLevelFor(item.measureId))?.title}</span>
              </>
            ) : null}
            <span aria-hidden="true">·</span>
            <span>{piMeasureStatusLabel(item.status)}</span>
            {item.maxPoints > 0 ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{formatPiPoints(item)} pts</span>
              </>
            ) : null}
          </p>
          {item.note ? <p className="mt-1 text-ink-700">{item.note}</p> : null}
          {desc ? (
            <p className="mt-1 max-w-[74ch] whitespace-pre-line text-ink-600">{desc}</p>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}

interface MissingPiRowProps {
  measureId: string
  piIaData: PiIaData | null
  onTogglePiAttestation: (measureId: string, value: boolean) => void
}

function MissingPiRow({ measureId, piIaData, onTogglePiAttestation }: MissingPiRowProps) {
  const [open, setOpen] = useState(false)
  const record = piIaData?.piMeasures[measureId]
  const title = normalizeTitle(record?.title ?? measureId)
  const desc = record?.description
  const isMandatory = MANDATORY_SET.has(measureId)
  const drawerId = `pi-missing-details-${measureId.replace(/[^a-zA-Z0-9_-]/g, '-')}`
  const missingNote = isMandatory
    ? 'Missing from file — CMS assigns 0 points to PI if omitted.'
    : 'Missing from file — attest Yes or claim an exclusion.'

  return (
    <li className="border-b border-rule-soft last:border-b-0 bg-alert-50/25">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 px-3 py-1.5 sm:px-3.5 md:grid-cols-[minmax(0,1fr)_204px_102px_74px_22px] md:gap-x-3 print:grid-cols-[minmax(0,1fr)_120px_96px_74px]">
        <div className="col-start-1 row-start-1 min-w-0">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              className="min-w-0 truncate text-[12.5px] font-medium leading-tight text-ink-900"
              title={title}
            >
              {title}
            </span>
            <span className="shrink-0 whitespace-nowrap font-mono text-[10.5px] leading-none text-ink-500">
              {measureId}
            </span>
          </div>
          <p className="mt-0.5 truncate text-[10.5px] leading-tight text-alert-800" title={missingNote}>
            {missingNote}
          </p>
        </div>

        <div className="no-print col-start-2 row-start-1 flex items-center justify-end md:col-start-5 md:justify-self-end">
          <ExpandChevron
            open={open}
            drawerId={drawerId}
            measureId={measureId}
            onToggle={() => setOpen((value) => !value)}
          />
        </div>

        <div className="col-span-2 row-start-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11.5px] tabular-nums md:contents print:contents">
          <div className="flex items-center gap-1.5 whitespace-nowrap md:col-start-2 md:row-start-1">
            <YesNoToggle
              label={`${title} (${measureId}) what-if`}
              value={null}
              onChange={(next) => onTogglePiAttestation(measureId, next)}
            />
            <span className="hidden font-mono text-[11.5px] text-ink-800 print:inline">
              Missing
            </span>
          </div>

          <div className="flex items-center gap-2 md:contents print:contents">
            <span className="flex items-center md:col-start-3 md:row-start-1">
              <span className={`badge py-[3px] text-[10px] ${piStatusBadgeClass('missing-value')}`}>
                {piMeasureStatusLabel('missing-value')}
              </span>
            </span>
            <span className="min-w-[66px] whitespace-nowrap text-right font-mono text-[11.5px] font-semibold text-ink-500 md:col-start-4 md:row-start-1">
              —
            </span>
          </div>
        </div>
      </div>

      {open ? (
        <div id={drawerId} className="bg-ink-50/70 px-3.5 py-2 text-[11px] leading-snug text-ink-600">
          <p className="text-pretty text-[12px] font-semibold leading-snug text-ink-900">
            {title}
          </p>
          <p className="mt-0.5 font-mono text-[10.5px] font-semibold text-ink-600">{measureId}</p>
          <p className="mt-1 text-alert-800">{missingNote}</p>
          {desc ? (
            <p className="mt-1 max-w-[74ch] whitespace-pre-line text-ink-600">{desc}</p>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}

interface IaRowProps {
  item: IaMeasureScoreItem
  parsedItem: ParsedIaMeasure | undefined
  piIaData: PiIaData | null
  isSimulated: boolean
  onToggleIaActivity: (measureId: string, value: boolean) => void
}

function IaRow({ item, parsedItem, piIaData, isSimulated, onToggleIaActivity }: IaRowProps) {
  const [open, setOpen] = useState(false)
  const desc = piIaData?.iaMeasures[item.measureId]?.description
  const fullTitle = normalizeTitle(item.title)
  const drawerId = `ia-details-${item.measureId.replace(/[^a-zA-Z0-9_-]/g, '-')}`

  return (
    <li
      className={`border-b border-rule-soft last:border-b-0 transition-colors ${
        isSimulated ? 'bg-clinical-50/40' : 'bg-white hover:bg-ink-50/50'
      }`}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 px-3 py-1.5 sm:grid-cols-[minmax(0,1fr)_96px_102px_22px] sm:gap-x-3 sm:px-3.5 print:grid-cols-[minmax(0,1fr)_80px_102px]">
        <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-1.5">
          <span
            className="min-w-0 truncate text-[12.5px] font-medium leading-tight text-ink-900"
            title={fullTitle}
          >
            {fullTitle}
          </span>
          <span className="shrink-0 whitespace-nowrap font-mono text-[10.5px] leading-none text-ink-500">
            {item.measureId}
          </span>
          {isSimulated ? (
            <span className="badge shrink-0 border-clinical-200 bg-clinical-50 py-[2px] text-[10px] text-clinical-700">
              Simulated
            </span>
          ) : null}
        </div>

        <div className="no-print col-start-2 row-start-1 flex items-center justify-end sm:col-start-4 sm:justify-self-end">
          <ExpandChevron
            open={open}
            drawerId={drawerId}
            measureId={item.measureId}
            onToggle={() => setOpen((value) => !value)}
          />
        </div>

        <div className="col-span-2 row-start-2 flex items-center justify-between gap-2 text-[11.5px] sm:contents print:contents">
          <div className="flex items-center sm:col-start-2 sm:row-start-1">
            <YesNoToggle
              label={`${item.title} (${item.measureId}) what-if`}
              value={parsedItem?.valueBool}
              onChange={(next) => onToggleIaActivity(item.measureId, next)}
            />
            <span className="hidden font-mono text-[11.5px] text-ink-800 print:inline">
              {parsedItem?.valueBool === true
                ? 'Yes'
                : parsedItem?.valueBool === false
                  ? 'No'
                  : 'Missing'}
            </span>
          </div>
          <span className="flex items-center sm:col-start-3 sm:row-start-1 sm:justify-end">
            <span className={`badge py-[3px] text-[10px] ${iaStatusBadgeClass(item.status)}`}>
              {iaMeasureStatusLabel(item.status)}
            </span>
          </span>
        </div>
      </div>

      {open ? (
        <div id={drawerId} className="bg-ink-50/70 px-3.5 py-2 text-[11px] leading-snug text-ink-600">
          <p className="text-pretty text-[12px] font-semibold leading-snug text-ink-900">
            {fullTitle}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-ink-500">
            <span className="font-mono font-semibold text-ink-600">{item.measureId}</span>
            <span aria-hidden="true">·</span>
            <span>{iaMeasureStatusLabel(item.status)}</span>
          </p>
          {desc ? (
            <p className="mt-1 max-w-[74ch] whitespace-pre-line text-ink-600">{desc}</p>
          ) : null}
        </div>
      ) : null}
    </li>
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

  const hasRenderableSection = (piSectionPresent && piResult) || (iaSectionPresent && iaResult)

  return (
    <div className="space-y-2">
      {missingRefSections.length > 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-[12px] leading-snug text-amber-900">
          {missingRefSections.join(' / ')} section detected, but CMS 2026 reference data could not be loaded.
        </div>
      ) : null}

      {hasRenderableSection ? (
        <p className="px-1 text-[11px] leading-tight text-ink-500">
          What-if preview only — does not change your EHR file or CMS JSON export.
        </p>
      ) : null}

      {piSectionPresent && piResult ? (
        <section
          id="pi-section"
          className="card min-w-0 scroll-mt-24 overflow-hidden"
          aria-labelledby="pi-section-heading"
        >
          {/* Compact header bar matching MeasureTable */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-rule px-3 py-1.5 sm:px-3.5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-600 tabular-nums">
                <h3
                  id="pi-section-heading"
                  className="flex items-center gap-1.5 text-[12.5px] font-semibold leading-tight tracking-[-0.01em] text-ink-900"
                >
                  <MonitorCheck className="h-3.5 w-3.5 shrink-0 text-clinical-700" aria-hidden="true" />
                  EHR Use (Promoting Interoperability)
                </h3>
                <span className="hidden text-ink-300 sm:inline" aria-hidden="true">·</span>
                <span>
                  {fmtNumber(piResult.rawEarnedPoints, 1)} base
                  {piResult.bonusPoints > 0
                    ? ` + ${fmtNumber(piResult.bonusPoints, 1)} bonus`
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
                  {piResult.reportingDays !== null ? ` (${piResult.reportingDays}d)` : ''}
                  {piResult.meetsMinDays === false ? ` min ${piMinDays}` : ''}
                </span>
                {hieLabel ? (
                  <>
                    <span className="text-ink-300" aria-hidden="true">·</span>
                    <span className="font-medium text-ink-700">{hieLabel}</span>
                  </>
                ) : null}
                {piHasWhatIf ? (
                  <SectionWhatIfControls onReset={onResetPiWhatIf} sectionLabel="PI" />
                ) : null}
              </div>
            </div>

            <div className="flex shrink-0 items-baseline gap-1.5 whitespace-nowrap tabular-nums">
              {piManualOverride !== null ? (
                <span className="mr-1 text-[10.5px] font-medium text-amber-800">
                  Edited {fmtNumber(piManualOverride, 1)}
                </span>
              ) : null}
              {piScoreChanged && piBaselineResult ? (
                <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-ink-500">
                  <span>{fmtNumber(piBaselineResult.effectiveScore, 1)}</span>
                  <ArrowRight className="h-3 w-3 text-ink-400" aria-hidden="true" />
                </span>
              ) : null}
              <span
                className={`font-mono text-[18px] font-bold leading-none tracking-[-0.03em] ${
                  piResult.zeroScoreRisk ? 'text-alert-700' : 'text-ink-900'
                }`}
              >
                {fmtNumber(piResult.effectiveScore, 1)}
              </span>
              <span className="text-[10.5px] font-medium text-ink-500">/ 100</span>
            </div>
          </div>

          {piResult.zeroScoreRisk ? (
            <div className="flex items-start gap-2 border-b border-alert-200 bg-alert-50 px-3 py-2 text-[11.5px] leading-snug text-alert-900 sm:px-3.5">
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
            <ul className="space-y-0.5 border-b border-rule-soft bg-ink-50/50 px-3 py-1 text-[10.5px] leading-tight text-ink-600 sm:px-3.5">
              {piResult.notes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          ) : null}

          {/* Column header */}
          <div className="hidden border-b border-rule-soft bg-ink-50/60 px-3 py-1 text-[10px] font-semibold text-ink-500 sm:px-3.5 md:grid md:grid-cols-[minmax(0,1fr)_204px_102px_74px_22px] md:items-center md:gap-x-3">
            <span>Measure</span>
            <span>Result / What-if</span>
            <span>Status</span>
            <span className="whitespace-nowrap text-right">Points</span>
            <span className="sr-only">Details</span>
          </div>

          <ul>
            {piResult.items.map((item) => (
              <PiRow
                key={item.measureId}
                item={item}
                parsedItem={parsedPiById.get(item.measureId)}
                piIaData={piIaData}
                isSimulated={piSimulatedSet.has(item.measureId)}
                onTogglePiAttestation={onTogglePiAttestation}
                onTogglePiExclusion={onTogglePiExclusion}
              />
            ))}

            {missingBooleanRows.map((measureId) => (
              <MissingPiRow
                key={`missing-${measureId}`}
                measureId={measureId}
                piIaData={piIaData}
                onTogglePiAttestation={onTogglePiAttestation}
              />
            ))}
          </ul>
        </section>
      ) : null}

      {iaSectionPresent && iaResult ? (
        <section
          id="ia-section"
          className="card min-w-0 scroll-mt-24 overflow-hidden"
          aria-labelledby="ia-section-heading"
        >
          {/* Compact header bar matching MeasureTable */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-rule px-3 py-1.5 sm:px-3.5">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-600 tabular-nums">
              <h3
                id="ia-section-heading"
                className="flex items-center gap-1.5 text-[12.5px] font-semibold leading-tight tracking-[-0.01em] text-ink-900"
              >
                <ClipboardList className="h-3.5 w-3.5 shrink-0 text-care-700" aria-hidden="true" />
                Improvement Activities
              </h3>
              <span className="hidden text-ink-300 sm:inline" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-medium text-ink-700">
                {iaResult.meetsRequirement ? (
                  <CircleCheck className="h-3 w-3 text-care-600" aria-hidden="true" />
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
                {iaResult.reportingDays !== null ? ` (${iaResult.reportingDays}d)` : ''}
                {iaResult.meetsMinDays === false ? ` min ${iaMinDays}` : ''}
              </span>
              {iaHasWhatIf ? (
                <SectionWhatIfControls onReset={onResetIaWhatIf} sectionLabel="IA" />
              ) : null}
            </div>

            <div className="flex shrink-0 items-baseline gap-1.5 whitespace-nowrap tabular-nums">
              {iaManualOverride !== null ? (
                <span className="mr-1 text-[10.5px] font-medium text-amber-800">
                  Edited {fmtNumber(iaManualOverride, 1)}
                </span>
              ) : null}
              {iaScoreChanged && iaBaselineResult ? (
                <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-ink-500">
                  <span>{fmtNumber(iaBaselineResult.score, 1)}</span>
                  <ArrowRight className="h-3 w-3 text-ink-400" aria-hidden="true" />
                </span>
              ) : null}
              <span className="font-mono text-[18px] font-bold leading-none tracking-[-0.03em] text-ink-900">
                {fmtNumber(iaResult.score, 1)}
              </span>
              <span className="text-[10.5px] font-medium text-ink-500">/ 100</span>
            </div>
          </div>

          {iaResult.notes.length > 0 ? (
            <ul className="space-y-0.5 border-b border-rule-soft bg-ink-50/50 px-3 py-1 text-[10.5px] leading-tight text-ink-600 sm:px-3.5">
              {iaResult.notes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          ) : null}

          {/* Column header */}
          <div className="hidden border-b border-rule-soft bg-ink-50/60 px-3 py-1 text-[10px] font-semibold text-ink-500 sm:grid sm:grid-cols-[minmax(0,1fr)_96px_102px_22px] sm:items-center sm:gap-x-3 sm:px-3.5">
            <span>Activity</span>
            <span>What-if</span>
            <span className="text-right">Status</span>
            <span className="sr-only">Details</span>
          </div>

          <ul>
            {iaResult.items.map((item) => (
              <IaRow
                key={item.measureId}
                item={item}
                parsedItem={parsedIaById.get(item.measureId)}
                piIaData={piIaData}
                isSimulated={iaSimulatedSet.has(item.measureId)}
                onToggleIaActivity={onToggleIaActivity}
              />
            ))}
          </ul>

          <div className="no-print flex flex-wrap items-center justify-between gap-2 border-t border-rule-soft bg-ink-50/40 px-3 py-1.5 sm:px-3.5">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-[12px] font-medium text-ink-800">
                Extra simulated activities
              </span>
              <span className="hidden text-[11px] text-ink-500 sm:inline">
                Test attesting 1–2 additional CMS activities without altering your file.
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                className="btn-stepper h-5 w-5"
                disabled={iaExtraSimulatedCount <= 0}
                onClick={() => onIaExtraCountChange(Math.max(0, iaExtraSimulatedCount - 1))}
                aria-label="Remove one extra simulated IA activity"
              >
                <Minus className="h-3 w-3" aria-hidden="true" />
              </button>
              <span
                className="min-w-[20px] text-center font-mono text-[12px] font-semibold text-ink-900 tabular-nums"
                aria-live="polite"
              >
                {iaExtraSimulatedCount}
              </span>
              <button
                type="button"
                className="btn-stepper h-5 w-5"
                disabled={iaExtraSimulatedCount >= MAX_EXTRA_IA}
                onClick={() => onIaExtraCountChange(Math.min(MAX_EXTRA_IA, iaExtraSimulatedCount + 1))}
                aria-label="Add one extra simulated IA activity"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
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
