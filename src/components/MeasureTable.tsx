import { useState, type CSSProperties } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  CircleCheck,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
} from 'lucide-react'
import type {
  MeasureScore,
  PercentileMap,
  RoiEntry,
  ScoreResult,
  SimulatedMeasure,
} from '../core/types'
import { measureStatusLabel, measureTypeLabel } from '../lib/copy'
import { decileBadge, fmtPoints, fmtRate, fmtSignedPoints } from '../lib/format'
import { PercentileBar } from './PercentileBar'

interface MeasureTableProps {
  score: ScoreResult
  measures: SimulatedMeasure[]
  backups: SimulatedMeasure[]
  baselineByKey: Map<string, MeasureScore>
  roiByKey: Map<string, RoiEntry>
  bestRoiKey: string | null
  highlightedMeasure: string | null
  getPercentiles: (uuid: string) => PercentileMap | null
  measureYear: number
  completenessThreshold: number
  onClosuresChange: (scoreKey: string, closures: number) => void
}

function statusExplanation(
  measure: SimulatedMeasure,
  measureYear: number,
  completenessThreshold: number,
): string {
  switch (measure.status) {
    case 'no-benchmark':
      return `CMS has no ${measureYear} EHR benchmark for this measure. The small-practice floor may still apply.`
    case 'below-case-minimum':
      return 'Fewer than 20 eligible patients. Closing gaps does not add eligible patients.'
    case 'incomplete-data':
      return `Assumed data completeness is below ${completenessThreshold}%. Raise completeness before these points count.`
    case 'ambiguous-multi-strata':
      return 'Multiple entries share this measure. Counts are kept separate and not scored.'
    case 'unknown-measure':
      return `This measure is not in the CMS ${measureYear} quality measure list.`
    case 'zero-denominator':
      return 'No eligible patients remain after exclusions and exceptions.'
    case 'invalid-counts':
      return 'Patient counts must be whole numbers.'
    default:
      return ''
  }
}

function numeratorAtMax(measure: SimulatedMeasure): boolean {
  if (measure.eligible === null) return false
  const numer = measure.populations.NUMER
  if (typeof numer !== 'number') return false
  return measure.isInverse ? numer <= 0 : numer >= measure.eligible
}

function hasPercentileData(percentiles: PercentileMap | null): percentiles is PercentileMap {
  if (!percentiles) return false
  const p10 = percentiles['10']
  const p90 = percentiles['90']
  return (
    typeof p10 === 'number' &&
    Number.isFinite(p10) &&
    typeof p90 === 'number' &&
    Number.isFinite(p90)
  )
}

interface MeasureRowProps {
  measure: SimulatedMeasure
  baseline: MeasureScore
  roiEntry: RoiEntry | undefined
  isBestRoi: boolean
  highlighted: boolean
  percentiles: PercentileMap | null
  measureYear: number
  completenessThreshold: number
  onClosuresChange: (scoreKey: string, closures: number) => void
}

function MeasureRow({
  measure,
  baseline,
  roiEntry,
  isBestRoi,
  highlighted,
  percentiles,
  measureYear,
  completenessThreshold,
  onClosuresChange,
}: MeasureRowProps) {
  const [open, setOpen] = useState(false)

  const isInverse = measure.isInverse
  const scored = measure.status === 'scored'
  const maxClosures = measure.maxClosures
  const sliderValue = Math.max(0, Math.min(maxClosures, measure.appliedClosures))
  const canSlide = scored && maxClosures > 0
  const deltaPoints = measure.points - baseline.points
  const baseNumer = measure.basePopulations.NUMER ?? null
  const currentNumer = measure.populations.NUMER ?? null
  const baseRate = baseline.ratePercent
  const currentRate = measure.ratePercent
  const enteredTopSix = measure.inTopSix && !baseline.inTopSix
  const leftTopSix = !measure.inTopSix && baseline.inTopSix
  const sliderId = `closures-${measure.scoreKey.replace(/[^a-zA-Z0-9_-]/g, '-')}`
  const drawerId = `measure-details-${measure.scoreKey.replace(/[^a-zA-Z0-9_-]/g, '-')}`
  const sliderPct = maxClosures > 0 ? (sliderValue / maxClosures) * 100 : 0
  const decileLabel = scored ? decileBadge(currentRate, percentiles, isInverse) : null
  const typeLabel = measureTypeLabel(measure.measureType)
  const measureRef = measure.measureId ?? measure.uuid
  const isDisplaced = measure.selectionReason === 'displaced-by-requirement'
  const barAvailable = scored && hasPercentileData(percentiles)

  const selection = (() => {
    switch (measure.selectionReason) {
      case 'outcome-required':
        return {
          label: `#${measure.rank ?? '—'} Outcome`,
          full: `Top 6 · #${measure.rank ?? '—'} Outcome`,
          cls: 'border-care-700 bg-care-700 text-white',
        }
      case 'high-priority-fallback':
        return {
          label: `#${measure.rank ?? '—'} HP`,
          full: `Top 6 · #${measure.rank ?? '—'} High priority`,
          cls: 'border-clinical-700 bg-clinical-700 text-white',
        }
      case 'top-score':
        return {
          label: `#${measure.rank ?? '—'}`,
          full: `Top 6 · #${measure.rank ?? '—'}`,
          cls: 'border-ink-900 bg-ink-900 text-white',
        }
      case 'displaced-by-requirement':
        return {
          label: 'Displaced',
          full: 'Not counted · Displaced',
          cls: 'border-amber-300 bg-amber-50 text-amber-900',
        }
      default:
        return {
          label: 'Backup',
          full: 'Backup · Outside top 6',
          cls: 'border-rule bg-white text-ink-500',
        }
    }
  })()

  const roiHint = (() => {
    if (!roiEntry) return null
    if (roiEntry.status === 'already-at-max') return 'At maximum achievable points.'
    if (roiEntry.status !== 'opportunity') return null
    if (roiEntry.closuresForOnePoint !== null) {
      const n = roiEntry.closuresForOnePoint
      return `+${n} patient${n === 1 ? '' : 's'} → +1.0 pts (${fmtSignedPoints(roiEntry.compositeDeltaAtOnePoint ?? 0, 2)} total)`
    }
    if (roiEntry.closuresForHalfPoint !== null) {
      const n = roiEntry.closuresForHalfPoint
      return `+${n} patient${n === 1 ? '' : 's'} → +0.5 pts (${fmtSignedPoints(roiEntry.compositeDeltaAtHalfPoint ?? 0, 2)} total)`
    }
    return null
  })()

  const noGapTitle = scored
    ? numeratorAtMax(measure)
      ? 'No remaining gaps — every eligible patient is counted.'
      : 'No remaining gaps for this measure.'
    : statusExplanation(measure, measureYear, completenessThreshold)

  const statusLines: string[] = []
  if (!scored) {
    const explanation = statusExplanation(measure, measureYear, completenessThreshold)
    if (explanation) statusLines.push(explanation)
  } else {
    if (!canSlide) statusLines.push(noGapTitle)
    if (measure.isCapped) statusLines.push('Capped at 7.0 points (topped-out cap applies).')
    else if (measure.cappedByToppedOut) statusLines.push('Points capped by the topped-out rule.')
    if (measure.isToppedOut) statusLines.push('Cap removed for a topped-out benchmark.')
    if (isInverse) statusLines.push('Inverse measure: lower rates earn higher scores.')
  }
  if (isDisplaced) {
    statusLines.push('Moved out of the top 6 to keep the required outcome or high-priority measure.')
  } else if (measure.selectionReason === 'outcome-required') {
    statusLines.push('Included because the top 6 requires an outcome measure.')
  } else if (measure.selectionReason === 'high-priority-fallback') {
    statusLines.push('Included as a high-priority fallback (no outcome measure in file).')
  }
  if (measure.notes.length > 0) statusLines.push(...measure.notes)

  const baselineChanged =
    baseRate !== null &&
    currentRate !== null &&
    Math.abs(currentRate - baseRate) > 0.005

  const metaTitle = [
    measure.measureId ?? 'Unknown',
    measure.cmsId,
    typeLabel,
    measure.isHighPriority ? 'High priority' : null,
    measure.isCapped ? 'Capped at 7.0' : measure.isToppedOut ? 'Cap removed' : null,
    isInverse ? 'Lower is better' : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <li
      className={`relative transition-colors ${
        highlighted
          ? 'bg-clinical-50/40 ring-2 ring-clinical-500/70 ring-inset'
          : measure.inTopSix
            ? 'bg-white hover:bg-ink-50/50'
            : 'bg-ink-50/30 hover:bg-ink-50/60'
      } border-b border-rule-soft last:border-b-0`}
      aria-label={`Measure ${measureRef}`}
    >
      <div className="measure-table-row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 px-3 py-1.5 sm:px-3.5 md:grid-cols-[minmax(0,1fr)_64px_104px_64px_22px] md:gap-x-3 lg:grid-cols-[minmax(0,1fr)_68px_136px_98px_64px_22px]">
        {/* Measure */}
        <div className="measure-col-measure row-start-1 col-start-1 min-w-0">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className={`badge shrink-0 py-[3px] text-[10px] ${selection.cls}`} title={selection.full}>
              {selection.label}
            </span>
            <h4
              className="min-w-0 flex-1 truncate text-[12.5px] font-semibold leading-tight tracking-[-0.01em] text-ink-900"
              title={measure.title}
            >
              {measure.title}
            </h4>
            {isBestRoi ? (
              <span
                className="badge hidden shrink-0 border-care-200 bg-care-50 py-[3px] text-[10px] text-care-700 sm:inline-flex"
                title="Highest ROI next step"
              >
                <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                Highest ROI
              </span>
            ) : null}
            {enteredTopSix ? (
              <span className="badge hidden shrink-0 border-care-200 bg-care-50 py-[3px] text-[10px] text-care-800 sm:inline-flex">
                <ArrowUp className="h-2.5 w-2.5" aria-hidden="true" />
                Entered Top 6
              </span>
            ) : null}
            {leftTopSix ? (
              <span className="badge hidden shrink-0 border-amber-200 bg-amber-50 py-[3px] text-[10px] text-amber-900 sm:inline-flex">
                <ArrowDown className="h-2.5 w-2.5" aria-hidden="true" />
                Moved out
              </span>
            ) : null}
            {!scored ? (
              <span className="badge hidden shrink-0 border-alert-200 bg-alert-50 py-[3px] text-[10px] text-alert-800 sm:inline-flex">
                {measureStatusLabel(measure.status)}
              </span>
            ) : null}
          </div>

          {isBestRoi || enteredTopSix || leftTopSix || !scored ? (
            <div className="mt-0.5 flex flex-wrap items-center gap-1 sm:hidden">
              {isBestRoi ? (
                <span className="badge border-care-200 bg-care-50 py-[2px] text-[10px] text-care-700" title="Highest ROI next step">
                  <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                  Highest ROI
                </span>
              ) : null}
              {enteredTopSix ? (
                <span className="badge border-care-200 bg-care-50 py-[2px] text-[10px] text-care-800">
                  <ArrowUp className="h-2.5 w-2.5" aria-hidden="true" />
                  Entered Top 6
                </span>
              ) : null}
              {leftTopSix ? (
                <span className="badge border-amber-200 bg-amber-50 py-[2px] text-[10px] text-amber-900">
                  <ArrowDown className="h-2.5 w-2.5" aria-hidden="true" />
                  Moved out
                </span>
              ) : null}
              {!scored ? (
                <span className="badge border-alert-200 bg-alert-50 py-[2px] text-[10px] text-alert-800">
                  {measureStatusLabel(measure.status)}
                </span>
              ) : null}
            </div>
          ) : null}

          <p className="mt-0.5 truncate text-[10.5px] leading-tight text-ink-500" title={metaTitle}>
            <span className="font-mono font-semibold text-ink-600">
              {measure.measureId ?? 'Unknown'}
            </span>
            {measure.cmsId ? (
              <>
                {' · '}
                <span className="font-mono">{measure.cmsId}</span>
              </>
            ) : null}
            {typeLabel ? ` · ${typeLabel}` : ''}
            {measure.isHighPriority ? ' · High priority' : ''}
            {measure.isCapped ? (
              <span className="font-medium text-alert-700"> · Capped at 7.0</span>
            ) : measure.isToppedOut ? (
              <span className="font-medium text-ink-600"> · Cap removed</span>
            ) : null}
            {isInverse ? <span className="font-medium text-amber-800"> · Lower is better</span> : null}
          </p>
          {canSlide && sliderValue > 0 ? (
            <p className="hidden text-[10px] leading-snug text-ink-700 tabular-nums print:block">
              Simulated:{' '}
              {isInverse
                ? `reduce ${sliderValue} patient gap${sliderValue === 1 ? '' : 's'}`
                : `close ${sliderValue} patient gap${sliderValue === 1 ? '' : 's'}`}{' '}
              · {fmtPoints(measure.points)} pts ({fmtSignedPoints(deltaPoints)})
            </p>
          ) : null}
        </div>

        {/* Score */}
        <div className="measure-col-score col-start-2 row-start-1 shrink-0 self-start text-right tabular-nums md:col-start-4 md:self-center lg:col-start-5 print:col-start-3 print:row-start-1">
          <div className="flex items-baseline justify-end gap-0.5 whitespace-nowrap">
            <span
              className={`font-mono text-[15px] font-bold leading-none tracking-[-0.03em] tabular-nums ${
                scored ? 'text-ink-900' : 'text-ink-500'
              }`}
            >
              {fmtPoints(measure.points)}
            </span>
            <span className="text-[10px] font-medium leading-none text-ink-500">
              {scored ? (measure.isCapped ? '/7' : '/10') : 'pts'}
            </span>
          </div>
          {scored && Math.abs(deltaPoints) > 1e-9 ? (
            <p
              className={`mt-0.5 inline-flex rounded px-1 py-px font-mono text-[9.5px] font-bold leading-none tabular-nums ${
                deltaPoints > 0 ? 'bg-care-50 text-care-700' : 'bg-alert-50 text-alert-700'
              }`}
            >
              {fmtSignedPoints(deltaPoints)}
            </p>
          ) : scored && (measure.cappedByToppedOut || measure.isCapped) ? (
            <p className="mt-0.5 whitespace-nowrap text-[9.5px] font-medium leading-none text-ink-500">
              {measure.cappedByToppedOut ? 'capped' : '7.0 max'}
            </p>
          ) : null}
        </div>

        {/* Rate · Benchmark · Gaps · Details (stacked under measure on mobile) */}
        <div className="measure-meta col-span-2 row-start-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 md:contents print:contents">
          {/* Rate */}
          <div className="min-w-0 tabular-nums md:text-right">
            <div className="flex items-baseline gap-1.5 whitespace-nowrap md:flex-col md:items-end md:gap-0.5">
              <span className="font-mono text-[12px] font-semibold leading-none text-ink-900">
                {fmtRate(currentRate)}
              </span>
              <span
                className="font-mono text-[10px] font-medium leading-none text-ink-500"
                title="Patients treated / Eligible patients"
              >
                {currentNumer ?? '—'}/{measure.eligible ?? '—'}
              </span>
            </div>
            {scored && decileLabel ? (
              <span
                className="mt-0.5 inline-flex whitespace-nowrap rounded border border-rule bg-ink-50 px-1 py-px font-mono text-[9.5px] font-semibold leading-none text-ink-700 lg:hidden"
                title={`Percentile range: ${decileLabel.range}`}
              >
                {decileLabel.label}
              </span>
            ) : null}
          </div>

          {/* Benchmark */}
          <div className="hidden min-w-0 lg:flex lg:flex-col lg:justify-center">
            {barAvailable ? (
              <>
                <PercentileBar
                  percentiles={percentiles}
                  currentRate={currentRate}
                  baselineRate={baseRate}
                  isInverse={isInverse}
                  isCapped={measure.isCapped}
                  compact
                  hideLegend
                />
                {decileLabel ? (
                  <span
                    className="block truncate text-[9.5px] font-medium leading-none text-ink-500"
                    title={`Percentile range: ${decileLabel.range}`}
                  >
                    {decileLabel.label}
                  </span>
                ) : null}
              </>
            ) : (
              <span className="text-[10.5px] leading-none text-ink-400">—</span>
            )}
          </div>

          {/* Close gaps stepper */}
          <div className="no-print flex items-center md:justify-end">
            {canSlide ? (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  className="btn-stepper h-5 w-5"
                  disabled={sliderValue <= 0}
                  onClick={() => onClosuresChange(measure.scoreKey, Math.max(0, sliderValue - 1))}
                  aria-label={`Reduce simulated patients for Measure ${measureRef}`}
                >
                  <Minus className="h-3 w-3" aria-hidden="true" />
                </button>
                <span
                  className="min-w-[36px] text-center font-mono text-[11px] font-bold leading-none text-ink-900 tabular-nums"
                  title={`${sliderValue} of ${maxClosures} patient gaps simulated`}
                >
                  {sliderValue}/{maxClosures}
                </span>
                <button
                  type="button"
                  className="btn-stepper h-5 w-5"
                  disabled={sliderValue >= maxClosures}
                  onClick={() =>
                    onClosuresChange(measure.scoreKey, Math.min(maxClosures, sliderValue + 1))
                  }
                  aria-label={`Add simulated patients for Measure ${measureRef}`}
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <span
                className="inline-flex h-5 items-center justify-center px-2 text-[11px] font-medium text-ink-400"
                title={noGapTitle}
                aria-label={noGapTitle}
              >
                —
              </span>
            )}
          </div>

          {/* Details chevron */}
          <div className="no-print flex items-center justify-end md:justify-self-end">
            <button
              type="button"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-500 transition-colors hover:bg-ink-100/70 hover:text-ink-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
              aria-expanded={open}
              aria-controls={drawerId}
              aria-label={
                open
                  ? `Hide details for Measure ${measureRef}`
                  : `Show details for Measure ${measureRef}`
              }
              onClick={() => setOpen((value) => !value)}
            >
              <ChevronRight
                className={`details-chevron h-3.5 w-3.5 ${open ? 'rotate-90' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      </div>

      {open ? (
        <div
          id={drawerId}
          className="border-t border-rule-soft bg-ink-50/70 px-3 py-2.5 sm:px-4"
        >
          <p className="text-pretty text-[12px] font-semibold leading-snug text-ink-900">
            {measure.title}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] leading-snug text-ink-600 tabular-nums">
            <span>{selection.full}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{measure.measureId ?? 'Unknown UUID'}</span>
            {measure.cmsId ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{measure.cmsId}</span>
              </>
            ) : null}
            {measure.benchmarkYear !== null ? (
              <>
                <span aria-hidden="true">·</span>
                <span>Benchmark {measure.benchmarkYear}</span>
              </>
            ) : null}
            {baselineChanged ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-care-700">
                  Baseline {fmtRate(baseRate)} ({baseNumer ?? '—'}/{baseline.eligible ?? '—'})
                </span>
              </>
            ) : null}
          </p>

          {barAvailable ? (
            <div className="mt-2 max-w-[440px]">
              <PercentileBar
                percentiles={percentiles}
                currentRate={currentRate}
                baselineRate={baseRate}
                isInverse={isInverse}
                isCapped={measure.isCapped}
              />
            </div>
          ) : null}

          {canSlide ? (
            <div className="mt-2.5 grid gap-x-3 gap-y-1.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={sliderId} className="text-[11px] font-semibold text-ink-700">
                    {isInverse ? 'Patients to reduce' : 'Patients to close'}
                  </label>
                  <span className="rounded border border-rule bg-white px-1.5 py-0.5 font-mono text-[10.5px] font-bold leading-none text-ink-900 tabular-nums">
                    {sliderValue}/{maxClosures}
                  </span>
                </div>
                <input
                  id={sliderId}
                  type="range"
                  min={0}
                  max={maxClosures}
                  step={1}
                  value={sliderValue}
                  onChange={(event) =>
                    onClosuresChange(measure.scoreKey, Number(event.target.value))
                  }
                  style={{ '--range-pct': `${sliderPct}%` } as CSSProperties}
                  className={`range-input mt-1 w-full ${isBestRoi ? 'accent-care' : 'accent-clinical'}`}
                  aria-label={`${isInverse ? 'Patients to reduce' : 'Patients to close'} for Measure ${measureRef}`}
                  aria-valuetext={`${sliderValue} of ${maxClosures} patient gaps simulated; ${fmtPoints(measure.points)} points`}
                />
                {roiHint ? (
                  <p className="mt-0.5 truncate text-[10.5px] text-ink-600 tabular-nums" title={roiHint}>
                    {roiHint}
                  </p>
                ) : null}
              </div>
              {sliderValue > 0 ? (
                <button
                  type="button"
                  onClick={() => onClosuresChange(measure.scoreKey, 0)}
                  className="inline-flex items-center gap-1 self-start rounded px-1 py-0.5 text-[10.5px] font-semibold text-ink-600 transition-colors hover:text-ink-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 sm:self-end"
                  aria-label={`Reset simulated patients for Measure ${measureRef}`}
                >
                  <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                  Reset to 0
                </button>
              ) : null}
            </div>
          ) : null}

          {statusLines.length > 0 ? (
            <ul className="mt-2 space-y-0.5 text-[11px] leading-snug text-ink-600">
              {statusLines.map((line, index) => (
                <li key={index} className="flex items-start gap-1.5">
                  <CircleCheck
                    className="mt-0.5 hidden h-3 w-3 shrink-0 text-care-600 print:block"
                    aria-hidden="true"
                  />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}

export function MeasureTable({
  score,
  measures,
  backups,
  baselineByKey,
  roiByKey,
  bestRoiKey,
  highlightedMeasure,
  getPercentiles,
  measureYear,
  completenessThreshold,
  onClosuresChange,
}: MeasureTableProps) {
  const selection = score.qualitySelection
  const rowProps = (measure: SimulatedMeasure) => ({
    measure,
    baseline: baselineByKey.get(measure.scoreKey) ?? measure,
    roiEntry: roiByKey.get(measure.scoreKey),
    isBestRoi: bestRoiKey === measure.scoreKey,
    highlighted: highlightedMeasure === measure.scoreKey,
    percentiles: getPercentiles(measure.uuid),
    measureYear,
    completenessThreshold,
    onClosuresChange,
  })

  return (
    <section className="card min-w-0 overflow-hidden" aria-labelledby="top-six-heading">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-rule px-3 py-1.5 sm:px-3.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <h3
            id="top-six-heading"
            className="flex items-center gap-1.5 text-[12.5px] font-semibold leading-tight text-ink-900"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-ink-900" aria-hidden="true" />
            Top 6 counted
            <span className="rounded bg-ink-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-ink-600 tabular-nums">
              {selection.missingOutcomeOrHighPriority
                ? `${measures.length} + 0 slot`
                : measures.length}
            </span>
          </h3>
          <span className="hidden text-ink-300 sm:inline" aria-hidden="true">·</span>
          <span className="text-[11.5px] font-medium text-ink-700">
            Test closing patient gaps
          </span>
          <span className="hidden text-[10.5px] text-ink-500 tabular-nums md:inline">
            ({selection.totalSubmitted} measure{selection.totalSubmitted === 1 ? '' : 's'}
            {selection.extraCount > 0 ? ` · ${selection.extraCount} backup` : ''})
          </span>
        </div>
        <span className="whitespace-nowrap font-mono text-[11px] font-semibold leading-tight text-ink-700 tabular-nums">
          {fmtPoints(score.qualityRawPoints)} / {score.qualityMaxPoints} pts
          {score.smallPracticeBonus > 0 ? (
            <span className="ml-1.5 font-sans text-[10.5px] font-medium text-clinical-700">
              (+{score.smallPracticeBonus} bonus → {fmtPoints(score.qualityTotalWithBonus)})
            </span>
          ) : null}
        </span>
      </div>

      {/* Column header (desktop / tablet) */}
      <div className="measure-table-head hidden border-b border-rule-soft bg-ink-50/60 px-3 py-1 text-[10px] font-semibold text-ink-500 sm:px-3.5 md:grid md:grid-cols-[minmax(0,1fr)_64px_104px_64px_22px] md:gap-x-3 lg:grid-cols-[minmax(0,1fr)_68px_136px_98px_64px_22px]">
        <span>Measure</span>
        <span className="text-right">Rate</span>
        <span className="hidden lg:block">Benchmark</span>
        <span className="no-print text-right">Close gaps</span>
        <span className="text-right">Score</span>
        <span className="sr-only">Details</span>
      </div>

      <ul>
        {measures.map((measure) => (
          <MeasureRow key={measure.scoreKey} {...rowProps(measure)} />
        ))}

        {selection.missingOutcomeOrHighPriority ? (
          <li className="border-b border-rule-soft bg-alert-50/45 px-3 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="badge border-alert-200 bg-white text-alert-800">
                    Empty required slot
                  </span>
                  <span className="text-[12px] font-semibold leading-snug text-ink-900">
                    Missing required outcome / high-priority slot
                  </span>
                </div>
                <p className="mt-1 max-w-[86ch] text-[11px] leading-snug text-ink-600">
                  None of the measures in this file is an outcome or high-priority measure. Add one
                  to unlock this 10-point slot.
                </p>
              </div>
              <span className="shrink-0 font-mono text-[16px] font-bold leading-none text-alert-700 tabular-nums">
                0.0
                <span className="ml-0.5 text-[10px] font-medium text-ink-500">/10</span>
              </span>
            </div>
          </li>
        ) : null}

        {backups.length > 0 ? (
          <>
            <li className="border-y border-dashed border-ink-300 bg-ink-50/60 px-3 py-1 sm:px-3.5">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                <h4 className="flex items-center gap-1.5 text-[11px] font-semibold leading-tight text-ink-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-ink-300" aria-hidden="true" />
                  Backup measures
                  <span className="rounded bg-ink-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-ink-600 tabular-nums">
                    {backups.length}
                  </span>
                </h4>
                <span className="text-[10px] leading-tight text-ink-500">
                  Can move into the top 6 when its score improves
                </span>
              </div>
            </li>
            {backups.map((measure) => (
              <MeasureRow key={measure.scoreKey} {...rowProps(measure)} />
            ))}
          </>
        ) : null}
      </ul>
    </section>
  )
}
