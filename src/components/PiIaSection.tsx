import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowRight,
  CircleCheck,
  ClipboardList,
  Info,
  Minus,
  MonitorCheck,
  Plus,
  RotateCcw,
  TriangleExclamationPoint,
} from 'lucide-react'
import {
  PI_MANDATORY_ATTESTATION_IDS,
  iaWindowDays,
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

const SHORT_PI_TITLES: Record<string, string> = {
  PI_PPHI_2: 'SAFER Guide (High Priority Practices)',
}

function shortPiTitleFor(measureId: string): string | null {
  return (
    SHORT_PI_TITLES[measureId] ??
    SHORT_PI_TITLES[measureId.replace(/_(PRE|PROD)$/, '')] ??
    null
  )
}

const TONAL_BADGE =
  'inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-semibold leading-none'

function piStatusBadgeClass(status: PiMeasureScoreItem['status']): string {
  switch (status) {
    case 'scored':
    case 'attested-yes':
    case 'reported-no':
    case 'bonus-earned':
      return 'bg-care-50 text-care-800'
    case 'attested-no':
    case 'missing-value':
    case 'zero-denominator':
      return 'bg-alert-50 text-alert-800'
    case 'unknown-measure':
      return 'bg-amber-50 text-amber-900'
    case 'excluded':
    case 'bonus-capped':
    case 'bonus-not-earned':
    case 'not-selected-pathway':
    default:
      return 'bg-ink-100/70 text-ink-600'
  }
}

function iaStatusBadgeClass(status: IaMeasureScoreItem['status']): string {
  switch (status) {
    case 'attested-yes':
      return 'bg-care-50 text-care-800'
    case 'attested-no':
    case 'missing-value':
      return 'bg-alert-50 text-alert-800'
    case 'unknown-measure':
    default:
      return 'bg-amber-50 text-amber-900'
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
      className="no-print inline-flex shrink-0 rounded-md bg-ink-100/70 p-0.5"
    >
      <button
        type="button"
        aria-pressed={value === true}
        onClick={() => onChange(true)}
        className={`inline-flex min-h-8 items-center justify-center rounded px-2.5 text-[11px] font-semibold leading-none transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 md:min-h-6 ${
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
        className={`inline-flex min-h-8 items-center justify-center rounded px-2.5 text-[11px] font-semibold leading-none transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 md:min-h-6 ${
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
      className={`${TONAL_BADGE} shrink-0 ${
        isLevel2 ? 'bg-care-50 text-care-800' : 'bg-amber-50 text-amber-900'
      }`}
    >
      {info.label}
    </span>
  )
}

const TOOLTIP_MAX_WIDTH = 300
const TOOLTIP_VIEWPORT_MARGIN = 8
const TOOLTIP_GAP = 6
const TOOLTIP_HOVER_CLOSE_MS = 100

interface InfoTooltipProps {
  measureId: string
  title?: string
  description?: string
  note?: string
}

function InfoTooltip({ measureId, title, description, note }: InfoTooltipProps) {
  const [pinned, setPinned] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [position, setPosition] = useState({ top: 0, left: 0, maxWidth: TOOLTIP_MAX_WIDTH })
  const open = pinned || hovered || focused

  const triggerRef = useRef<HTMLButtonElement>(null)
  const tooltipRef = useRef<HTMLDivElement>(null)
  const hoverTimerRef = useRef<number | null>(null)
  const tooltipId = useId()

  const trimmedTitle = title ? normalizeTitle(title) : undefined
  const trimmedDesc = description ? normalizeTitle(description) : undefined
  const trimmedNote = note ? normalizeTitle(note) : undefined

  const clearHoverTimer = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current)
      hoverTimerRef.current = null
    }
  }, [])

  const closeAll = useCallback(() => {
    clearHoverTimer()
    setPinned(false)
    setHovered(false)
    setFocused(false)
  }, [clearHoverTimer])

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const viewportWidth =
      document.documentElement.clientWidth ||
      window.innerWidth ||
      TOOLTIP_MAX_WIDTH + TOOLTIP_VIEWPORT_MARGIN * 2
    const viewportHeight =
      document.documentElement.clientHeight || window.innerHeight || 600
    const maxWidth = Math.min(
      TOOLTIP_MAX_WIDTH,
      Math.max(200, viewportWidth - TOOLTIP_VIEWPORT_MARGIN * 2),
    )
    const tipWidth = Math.min(tooltipRef.current?.offsetWidth || maxWidth, maxWidth)
    const tipHeight = tooltipRef.current?.offsetHeight || 96
    const maxLeft = Math.max(
      TOOLTIP_VIEWPORT_MARGIN,
      viewportWidth - tipWidth - TOOLTIP_VIEWPORT_MARGIN,
    )
    const left = Math.min(Math.max(TOOLTIP_VIEWPORT_MARGIN, rect.left), maxLeft)
    const below = rect.bottom + TOOLTIP_GAP
    const above = rect.top - tipHeight - TOOLTIP_GAP
    const top =
      below + tipHeight <= viewportHeight - TOOLTIP_VIEWPORT_MARGIN || above < TOOLTIP_VIEWPORT_MARGIN
        ? Math.min(
            below,
            Math.max(TOOLTIP_VIEWPORT_MARGIN, viewportHeight - tipHeight - TOOLTIP_VIEWPORT_MARGIN),
          )
        : above
    setPosition({ top, left, maxWidth })
  }, [])

  useEffect(() => clearHoverTimer, [clearHoverTimer])

  useLayoutEffect(() => {
    if (!open) return
    updatePosition()
  }, [open, updatePosition, trimmedTitle, trimmedDesc, trimmedNote])

  useEffect(() => {
    if (!open) return
    const handleOutsidePointer = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null
      if (!target) return
      if (triggerRef.current?.contains(target) || tooltipRef.current?.contains(target)) return
      closeAll()
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeAll()
      }
    }
    document.addEventListener('mousedown', handleOutsidePointer)
    document.addEventListener('touchstart', handleOutsidePointer)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      document.removeEventListener('mousedown', handleOutsidePointer)
      document.removeEventListener('touchstart', handleOutsidePointer)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [open, closeAll, updatePosition])

  const handleMouseEnter = () => {
    clearHoverTimer()
    setHovered(true)
  }

  const handleMouseLeave = () => {
    clearHoverTimer()
    hoverTimerRef.current = window.setTimeout(() => {
      setHovered(false)
      hoverTimerRef.current = null
    }, TOOLTIP_HOVER_CLOSE_MS)
  }

  const handleClick = () => {
    if (pinned) {
      closeAll()
    } else {
      clearHoverTimer()
      setPinned(true)
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Details for ${measureId}`}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onClick={handleClick}
        className="no-print -my-1.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-400 transition-colors hover:bg-ink-100/70 hover:text-clinical-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={tooltipRef}
              id={tooltipId}
              role="tooltip"
              onMouseEnter={handleMouseEnter}
              onMouseLeave={handleMouseLeave}
              style={{
                position: 'fixed',
                top: position.top,
                left: position.left,
                maxWidth: position.maxWidth,
                zIndex: 60,
              }}
              className="no-print max-h-[min(320px,calc(100vh-16px))] max-w-[300px] overflow-y-auto rounded-lg bg-ink-900 p-2.5 text-left text-ink-50 shadow-xl ring-1 ring-white/10"
            >
              {trimmedTitle ? (
                <p className="text-pretty text-[12px] font-semibold leading-snug text-ink-50">
                  {trimmedTitle}
                </p>
              ) : null}
              {trimmedDesc ? (
                <p
                  className={`${trimmedTitle ? 'mt-1 ' : ''}text-[11.5px] leading-relaxed text-ink-200`}
                >
                  {trimmedDesc}
                </p>
              ) : null}
              {trimmedNote ? (
                <p
                  className={`${trimmedTitle || trimmedDesc ? 'mt-1.5 ' : ''}text-[11px] font-medium leading-snug text-ink-300`}
                >
                  {trimmedNote}
                </p>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </>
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
      <span className="hidden text-ink-300 sm:inline" aria-hidden="true">·</span>
      <span className="inline-flex shrink-0 items-center gap-1.5">
        <span className="inline-flex items-center rounded-full bg-clinical-50 px-2 py-0.5 text-[11px] font-semibold leading-none text-clinical-700">
          Simulated
        </span>
        <button
          type="button"
          onClick={onReset}
          aria-label={`Reset ${sectionLabel} what-if changes to file`}
          className="no-print inline-flex min-h-6 items-center gap-1 whitespace-nowrap rounded px-0.5 font-semibold text-clinical-700 underline decoration-clinical-300 underline-offset-2 hover:text-ink-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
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
  const shortTitle = shortPiTitleFor(item.measureId)
  const displayTitle =
    shortTitle ??
    (hasEngagementBadge
      ? fullTitle.replace(/\s+Active Engagement Level [12]$/, '')
      : fullTitle)
  const canToggleBoolean =
    !isExclusionRow &&
    (isMandatoryGate ||
      (TOGGLEABLE_BOOLEAN_IDS.has(item.measureId) && parsedItem?.kind === 'boolean'))
  const showFullTitle = Boolean(shortTitle) || fullTitle.length > 42
  const showTooltip = Boolean(desc || item.note || showFullTitle)
  const statusLabel =
    isExclusionRow && item.status === 'attested-yes' ? 'Claimed' : piMeasureStatusLabel(item.status)

  return (
    <li
      className={`border-b border-rule-soft last:border-b-0 transition-colors ${
        isSimulated ? 'bg-clinical-50/40' : 'bg-white hover:bg-ink-50/50'
      }`}
    >
      <div className="grid grid-cols-1 items-center gap-x-2.5 gap-y-1 px-3 py-1.5 sm:px-3.5 md:grid-cols-[minmax(0,1fr)_204px_102px_74px] md:gap-x-3 print:grid-cols-[minmax(0,1fr)_120px_96px_74px]">
        {/* Measure */}
        <div className="flex min-w-0 flex-col items-start gap-x-1.5 gap-y-0.5 sm:flex-row sm:items-center md:col-start-1 md:row-start-1">
          <span
            className="min-w-0 max-w-full truncate text-[12.5px] font-medium leading-tight text-ink-900"
            title={displayTitle}
          >
            {displayTitle}
          </span>
          <span className="flex min-w-0 max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 sm:shrink-0 sm:flex-nowrap">
            {hasEngagementBadge ? <EngagementBadge measureId={item.measureId} /> : null}
            <span className="flex shrink-0 items-center gap-0.5">
              <span className="whitespace-nowrap font-mono text-[11px] leading-none text-ink-500">
                {item.measureId}
              </span>
              {showTooltip ? (
                <InfoTooltip
                  measureId={item.measureId}
                  title={showFullTitle ? fullTitle : undefined}
                  description={desc}
                  note={item.note ?? undefined}
                />
              ) : null}
            </span>
            {isSimulated ? (
              <span className={`${TONAL_BADGE} shrink-0 bg-clinical-50 text-clinical-700`}>
                Simulated
              </span>
            ) : null}
          </span>
        </div>

        {/* Result / What-if · Status · Points */}
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11.5px] tabular-nums md:contents print:contents">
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
                className="no-print inline-flex min-h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-md bg-clinical-50 px-2 text-[11px] font-semibold leading-none text-clinical-700 transition-colors hover:bg-clinical-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 md:min-h-6"
              >
                {item.isExcluded ? 'Include' : 'Exclude'}
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-2 md:contents print:contents">
            <span className="flex items-center md:col-start-3 md:row-start-1">
              <span className={`${TONAL_BADGE} ${piStatusBadgeClass(item.status)}`}>
                {statusLabel}
              </span>
            </span>
            <span className="min-w-[66px] whitespace-nowrap text-right font-mono text-[11.5px] font-semibold text-ink-900 md:col-start-4 md:row-start-1">
              {formatPiPoints(item)}
            </span>
          </div>
        </div>
      </div>
    </li>
  )
}

interface MissingPiRowProps {
  measureId: string
  piIaData: PiIaData | null
  onTogglePiAttestation: (measureId: string, value: boolean) => void
}

function MissingPiRow({ measureId, piIaData, onTogglePiAttestation }: MissingPiRowProps) {
  const record = piIaData?.piMeasures[measureId]
  const title = normalizeTitle(record?.title ?? measureId)
  const desc = record?.description
  const isMandatory = MANDATORY_SET.has(measureId)
  const missingNote = isMandatory
    ? 'Missing from file — CMS assigns 0 points to PI if omitted.'
    : measureId === 'PI_PHCDRR_3' ? 'Report Yes, No or an applicable exclusion for 2026.' : 'Verify engagement and any applicable exclusion.'
  const showTooltip = Boolean(desc || title.length > 42)

  return (
    <li className="border-b border-rule-soft last:border-b-0 bg-alert-50/25">
      <div className="grid grid-cols-1 items-center gap-x-2.5 gap-y-1 px-3 py-1.5 sm:px-3.5 md:grid-cols-[minmax(0,1fr)_204px_102px_74px] md:gap-x-3 print:grid-cols-[minmax(0,1fr)_120px_96px_74px]">
        <div className="min-w-0 md:col-start-1 md:row-start-1">
          <div className="flex min-w-0 flex-col items-start gap-x-1.5 gap-y-0.5 sm:flex-row sm:items-center">
            <span
              className="min-w-0 max-w-full truncate text-[12.5px] font-medium leading-tight text-ink-900"
              title={title}
            >
              {title}
            </span>
            <span className="flex shrink-0 items-center gap-0.5">
              <span className="whitespace-nowrap font-mono text-[11px] leading-none text-ink-500">
                {measureId}
              </span>
              {showTooltip ? (
                <InfoTooltip
                  measureId={measureId}
                  title={title.length > 42 ? title : undefined}
                  description={desc}
                />
              ) : null}
            </span>
          </div>
          <p className="mt-0.5 truncate text-[11px] leading-tight text-alert-800" title={missingNote}>
            {missingNote}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11.5px] tabular-nums md:contents print:contents">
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
              <span className={`${TONAL_BADGE} ${piStatusBadgeClass('missing-value')}`}>
                {piMeasureStatusLabel('missing-value')}
              </span>
            </span>
            <span className="min-w-[66px] whitespace-nowrap text-right font-mono text-[11.5px] font-semibold text-ink-500 md:col-start-4 md:row-start-1">
              —
            </span>
          </div>
        </div>
      </div>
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
  const desc = piIaData?.iaMeasures[item.measureId]?.description
  const fullTitle = normalizeTitle(item.title)
  const showTooltip = Boolean(desc || fullTitle.length > 42)

  return (
    <li
      className={`border-b border-rule-soft last:border-b-0 transition-colors ${
        isSimulated ? 'bg-clinical-50/40' : 'bg-white hover:bg-ink-50/50'
      }`}
    >
      <div className="grid grid-cols-1 items-center gap-x-2.5 gap-y-1 px-3 py-1.5 sm:grid-cols-[minmax(0,1fr)_96px_102px] sm:gap-x-3 sm:px-3.5 print:grid-cols-[minmax(0,1fr)_80px_102px]">
        <div className="flex min-w-0 flex-col items-start gap-x-1.5 gap-y-0.5 sm:col-start-1 sm:row-start-1 sm:flex-row sm:items-center">
          <span
            className="min-w-0 max-w-full truncate text-[12.5px] font-medium leading-tight text-ink-900"
            title={fullTitle}
          >
            {fullTitle}
          </span>
          <span className="flex min-w-0 max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 sm:shrink-0 sm:flex-nowrap">
            <span className="flex shrink-0 items-center gap-0.5">
              <span className="whitespace-nowrap font-mono text-[11px] leading-none text-ink-500">
                {item.measureId}
              </span>
              {showTooltip ? (
                <InfoTooltip
                  measureId={item.measureId}
                  title={fullTitle.length > 42 ? fullTitle : undefined}
                  description={desc}
                />
              ) : null}
            </span>
            {isSimulated ? (
              <span className={`${TONAL_BADGE} shrink-0 bg-clinical-50 text-clinical-700`}>
                Simulated
              </span>
            ) : null}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 text-[11.5px] sm:contents print:contents">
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
            <span className={`${TONAL_BADGE} ${iaStatusBadgeClass(item.status)}`}>
              {iaMeasureStatusLabel(item.status)}
            </span>
          </span>
        </div>
      </div>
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
        className="scroll-mt-20 rounded-xl bg-ink-50/80 px-3.5 py-2 text-[11.5px] leading-snug text-ink-600 sm:scroll-mt-[68px]"
      >
        <span id="ia-section" className="sr-only scroll-mt-20 sm:scroll-mt-[68px]" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            No EHR Use (PI) or Improvement Activities (IA) section in this file.
          </span>
          {onLoadFullSample ? (
            <button
              type="button"
              onClick={onLoadFullSample}
              className="no-print inline-flex min-h-6 items-center whitespace-nowrap font-semibold text-clinical-700 underline decoration-clinical-300 underline-offset-2 hover:text-clinical-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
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
  const iaMinDays = iaWindowDays(iaMeasures, piIaData?._meta.iaReportingPeriodMinDays)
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
          What-if preview only — does not change your EHR file.
        </p>
      ) : null}

      {piSectionPresent && piResult ? (
        <section
          id="pi-section"
          className="card min-w-0 scroll-mt-20 overflow-hidden sm:scroll-mt-[68px]"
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
                <span className="hidden text-ink-300 sm:inline" aria-hidden="true">·</span>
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
                    <span className="hidden text-ink-300 sm:inline" aria-hidden="true">·</span>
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
                <span className="mr-1 text-[11px] font-medium text-amber-800">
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
              <span className="text-[11px] font-medium text-ink-500">/ 100</span>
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
            <ul className="space-y-0.5 border-b border-rule-soft bg-ink-50/50 px-3 py-1 text-[11px] leading-tight text-ink-600 sm:px-3.5">
              {piResult.notes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          ) : null}

          {/* Column header */}
          <div className="hidden border-b border-rule-soft bg-ink-50/60 px-3 py-1 text-[11px] font-semibold text-ink-500 sm:px-3.5 md:grid md:grid-cols-[minmax(0,1fr)_204px_102px_74px] md:items-center md:gap-x-3">
            <span>Measure</span>
            <span>Result / What-if</span>
            <span>Status</span>
            <span className="whitespace-nowrap text-right">Points</span>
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
          className="card min-w-0 scroll-mt-20 overflow-hidden sm:scroll-mt-[68px]"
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
              <span className="hidden text-ink-300 sm:inline" aria-hidden="true">·</span>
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
                <span className="mr-1 text-[11px] font-medium text-amber-800">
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
              <span className="text-[11px] font-medium text-ink-500">/ 100</span>
            </div>
          </div>

          {iaResult.notes.length > 0 ? (
            <ul className="space-y-0.5 border-b border-rule-soft bg-ink-50/50 px-3 py-1 text-[11px] leading-tight text-ink-600 sm:px-3.5">
              {iaResult.notes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          ) : null}

          {/* Column header */}
          <div className="hidden border-b border-rule-soft bg-ink-50/60 px-3 py-1 text-[11px] font-semibold text-ink-500 sm:grid sm:grid-cols-[minmax(0,1fr)_96px_102px] sm:items-center sm:gap-x-3 sm:px-3.5">
            <span>Activity</span>
            <span>What-if</span>
            <span className="text-right">Status</span>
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
                className="btn-stepper h-8 w-8 md:h-6 md:w-6"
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
                className="btn-stepper h-8 w-8 md:h-6 md:w-6"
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
      {piSectionPresent && !iaSectionPresent ? <span id="ia-section" className="sr-only scroll-mt-20 sm:scroll-mt-[68px]" /> : null}
      {!piSectionPresent && iaSectionPresent ? <span id="pi-section" className="sr-only scroll-mt-20 sm:scroll-mt-[68px]" /> : null}
    </div>
  )
}
