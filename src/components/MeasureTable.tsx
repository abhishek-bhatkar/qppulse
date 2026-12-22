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
  ScoringOptions,
  SimulatedMeasure,
} from '../core/types'
import { validCoverage } from '../core/scorer'
import { measureStatusLabel, measureTypeLabel } from '../lib/copy'
import { decileBadge, fmtPoints, fmtRate, fmtSignedPoints } from '../lib/format'
import { PercentileBar } from './PercentileBar'

const TONAL_BADGE =
  'inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-semibold leading-none'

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
  coverage: ScoringOptions['coverage']
  assumedPercent: number
  onCoverageChange: (measureId: string, value: { reported: number; eligible: number } | null) => void
  onClosuresChange: (scoreKey: string, closures: number) => void
  focusCoverageKey?: string | null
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
      return `Data completeness is below ${completenessThreshold}%. Raise completeness before these points count.`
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

interface MeasureRowProps extends Pick<MeasureTableProps,
  'measureYear' | 'completenessThreshold' | 'coverage' | 'onCoverageChange' | 'onClosuresChange' | 'focusCoverageKey'
> {
  measure: SimulatedMeasure
  baseline: MeasureScore
  roiEntry: RoiEntry | undefined
  isBestRoi: boolean
  highlighted: boolean
  percentiles: PercentileMap | null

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
  coverage,
  onCoverageChange,
  onClosuresChange,
  focusCoverageKey,
}: MeasureRowProps) {
  const focusCoverage = focusCoverageKey === measure.scoreKey
  const [open, setOpen] = useState(focusCoverage)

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
  const { measureId } = measure
  const coveragePair = measureId ? coverage?.[measureId] : undefined
  const invalidCoverage = coveragePair !== undefined && !validCoverage(coveragePair)
  const percent = coveragePair && !invalidCoverage ? (coveragePair.reported / coveragePair.eligible) * 100 : null
  const roundedPercent = Number(percent?.toFixed(2))
  const belowThreshold = percent !== null && percent < completenessThreshold
  const coverageLabel = percent === null
    ? invalidCoverage ? 'Invalid coverage' : null
    : `Coverage ${belowThreshold && roundedPercent >= completenessThreshold ? '<' : ''}${roundedPercent}%`
  const coverageErrorId = `coverage-error-${measure.scoreKey.replace(/[^a-zA-Z0-9_-]/g, '-')}`

  const selection = (() => {
    switch (measure.selectionReason) {
      case 'outcome-required':
        return {
          label: `#${measure.rank ?? '—'} Outcome`,
          full: `Top 6 · #${measure.rank ?? '—'} Outcome`,
          cls: 'bg-care-700 text-white',
        }
      case 'high-priority-fallback':
        return {
          label: `#${measure.rank ?? '—'} HP`,
          full: `Top 6 · #${measure.rank ?? '—'} High priority`,
          cls: 'bg-clinical-700 text-white',
        }
      case 'top-score':
        return {
          label: `#${measure.rank ?? '—'}`,
          full: `Top 6 · #${measure.rank ?? '—'}`,
          cls: 'bg-ink-900 text-white',
        }
      case 'displaced-by-requirement':
        return {
          label: 'Displaced',
          full: 'Not counted · Displaced',
          cls: 'bg-amber-50 text-amber-900',
        }
      default:
        return {
          label: 'Backup',
          full: 'Backup · Outside top 6',
          cls: 'bg-ink-100/70 text-ink-600',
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
      <div className="measure-table-row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 px-3 py-1.5 sm:px-3.5 md:grid-cols-[minmax(0,1fr)_64px_104px_64px_24px] md:gap-x-3 lg:grid-cols-[minmax(0,1fr)_68px_136px_98px_64px_24px]">
        {/* Measure */}
        <div className="measure-col-measure row-start-1 col-start-1 min-w-0">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className={`${TONAL_BADGE} shrink-0 ${selection.cls}`} title={selection.full}>
              {selection.label}
            </span>
            <h4
              className={`min-w-0 flex-1 text-[12.5px] font-semibold leading-tight tracking-[-0.01em] text-ink-900 ${open ? '[overflow-wrap:anywhere]' : 'truncate'}`}
              title={measure.title}
            >
              {measure.title}
            </h4>
            {isBestRoi ? (
              <span
                className={`${TONAL_BADGE} hidden shrink-0 bg-care-50 text-care-700 sm:inline-flex`}
                title="Highest ROI next step"
              >
                <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                Highest ROI
              </span>
            ) : null}
            {enteredTopSix ? (
              <span className={`${TONAL_BADGE} hidden shrink-0 bg-care-50 text-care-800 sm:inline-flex`}>
                <ArrowUp className="h-2.5 w-2.5" aria-hidden="true" />
                Entered Top 6
              </span>
            ) : null}
            {leftTopSix ? (
              <span className={`${TONAL_BADGE} hidden shrink-0 bg-amber-50 text-amber-900 sm:inline-flex`}>
                <ArrowDown className="h-2.5 w-2.5" aria-hidden="true" />
                Moved out
              </span>
            ) : null}
            {!scored ? (
              <span className={`${TONAL_BADGE} hidden shrink-0 bg-alert-50 text-alert-800 sm:inline-flex`}>
                {measureStatusLabel(measure.status)}
              </span>
            ) : null}
          </div>

          {isBestRoi || enteredTopSix || leftTopSix || !scored ? (
            <div className="mt-0.5 flex flex-wrap items-center gap-1 sm:hidden">
              {isBestRoi ? (
                <span className={`${TONAL_BADGE} bg-care-50 text-care-700`} title="Highest ROI next step">
                  <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                  Highest ROI
                </span>
              ) : null}
              {enteredTopSix ? (
                <span className={`${TONAL_BADGE} bg-care-50 text-care-800`}>
                  <ArrowUp className="h-2.5 w-2.5" aria-hidden="true" />
                  Entered Top 6
                </span>
              ) : null}
              {leftTopSix ? (
                <span className={`${TONAL_BADGE} bg-amber-50 text-amber-900`}>
                  <ArrowDown className="h-2.5 w-2.5" aria-hidden="true" />
                  Moved out
                </span>
              ) : null}
              {!scored ? (
                <span className={`${TONAL_BADGE} bg-alert-50 text-alert-800`}>
                  {measureStatusLabel(measure.status)}
                </span>
              ) : null}
            </div>
          ) : null}

          <p className="mt-0.5 text-pretty text-[11px] leading-tight text-ink-500" title={metaTitle}>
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
            {measureId && coverageLabel ? (
              <span className={invalidCoverage || belowThreshold ? 'font-semibold text-alert-700' : 'text-ink-500'}>
                {' · '}{coverageLabel}
              </span>
            ) : null}
            {measure.isCapped ? (
              <span className="font-medium text-alert-700"> · Capped at 7.0</span>
            ) : measure.isToppedOut ? (
              <span className="font-medium text-ink-600"> · Cap removed</span>
            ) : null}
            {isInverse ? <span className="font-medium text-amber-800"> · Lower is better</span> : null}
          </p>
          {canSlide && sliderValue > 0 ? (
            <p className="hidden text-[11px] leading-snug text-ink-700 tabular-nums print:block">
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
            <span className="text-[11px] font-medium leading-none text-ink-500">
              {scored ? (measure.isCapped ? '/7' : '/10') : 'pts'}
            </span>
          </div>
          {scored && Math.abs(deltaPoints) > 1e-9 ? (
            <p
              className={`mt-0.5 inline-flex rounded px-1 py-px font-mono text-[11px] font-bold leading-none tabular-nums ${
                deltaPoints > 0 ? 'bg-care-50 text-care-700' : 'bg-alert-50 text-alert-700'
              }`}
            >
              {fmtSignedPoints(deltaPoints)}
            </p>
          ) : scored && (measure.cappedByToppedOut || measure.isCapped) ? (
            <p className="mt-0.5 whitespace-nowrap text-[11px] font-medium leading-none text-ink-500">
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
                className="font-mono text-[11px] font-medium leading-none text-ink-500"
                title="Numerator cases / Eligible cases"
              >
                {currentNumer ?? '—'}/{measure.eligible ?? '—'}
              </span>
            </div>
            {scored && decileLabel ? (
              <span
                className="mt-0.5 inline-flex whitespace-nowrap rounded bg-ink-100/70 px-1 py-0.5 font-mono text-[11px] font-semibold leading-none text-ink-700 lg:hidden"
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
                {!open ? (
                  <PercentileBar
                    percentiles={percentiles}
                    currentRate={currentRate}
                    baselineRate={baseRate}
                    isInverse={isInverse}
                    isCapped={measure.isCapped}
                    compact
                    hideLegend
                  />
                ) : null}
                {decileLabel ? (
                  <span
                    className="block truncate text-[11px] font-medium leading-none text-ink-500"
                    title={`Percentile range: ${decileLabel.range}`}
                  >
                    {decileLabel.label}
                  </span>
                ) : null}
              </>
            ) : (
              <span className="text-[11px] leading-none text-ink-400">—</span>
            )}
          </div>

          {/* Close gaps stepper */}
          <div className="no-print flex items-center md:justify-end">
            {canSlide ? (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  className="btn-stepper h-10 w-10 sm:h-6 sm:w-6"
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
                  className="btn-stepper h-10 w-10 sm:h-6 sm:w-6"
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
                className="inline-flex h-6 min-w-6 items-center justify-center px-2 text-[11px] font-medium text-ink-400"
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
              className="inline-flex h-10 w-10 items-center justify-center rounded-md text-ink-500 transition-colors hover:bg-ink-100/70 hover:text-ink-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 md:h-6 md:w-6"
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
          <div className={`grid gap-3 ${barAvailable && canSlide ? 'md:grid-cols-2 md:gap-6' : ''}`}>
            {measureId ? (
              <fieldset className="no-print col-span-full min-w-0 border-t border-rule-soft pt-1">
                <legend className="pr-2 text-[11px] font-semibold text-ink-700">All-payer coverage · {measure.measureId}</legend>
                <p className="mb-1 text-[11px] leading-snug text-ink-600">
                  Enter counts across all payers for {measureYear}. Leave both blank to use the assumed coverage above.
                </p>
                <div className="flex flex-wrap items-end gap-2">
                  {(['reported', 'eligible'] as const).map((key) => (
                    <label key={key} className="min-w-0 flex-1 basis-28 sm:max-w-36 text-[11px] font-medium text-ink-700">
                      {key === 'reported' ? 'Reported cases' : 'Eligible cases'}
                      <input
                        autoFocus={key === 'reported' && focusCoverage}
                        type="number"
                        min={key === 'eligible' ? 1 : 0}
                        step={1}
                        className="input-field mt-0.5 min-h-9 w-full text-xs tabular-nums"
                        value={coveragePair && Number.isFinite(coveragePair[key]) ? coveragePair[key] : ''}
                        aria-invalid={invalidCoverage}
                        aria-describedby={invalidCoverage ? coverageErrorId : undefined}
                        onChange={(event) => {
                          const next = { reported: NaN, eligible: NaN, ...coveragePair, [key]: event.target.valueAsNumber }
                          onCoverageChange(
                            measureId,
                            Number.isNaN(next.reported) && Number.isNaN(next.eligible) ? null : next,
                          )
                        }}
                      />
                    </label>
                  ))}
                  <output className="py-2 text-xs font-medium tabular-nums" aria-live="polite">
                    {coverageLabel}
                  </output>
                  {coveragePair && (
                    <button
                      type="button"
                      onClick={() => onCoverageChange(measureId, null)}
                      className="min-h-9 text-[11px] font-semibold text-clinical-700 underline underline-offset-2"
                    >
                      Use assumed coverage
                    </button>
                  )}
                </div>
                {invalidCoverage && (
                  <p id={coverageErrorId} role="alert" className="mt-1 text-[11px] text-alert-700">
                    Enter whole numbers. Eligible cases must be at least 1. Reported cases must be between 0 and the eligible count.
                  </p>
                )}
              </fieldset>
            ) : null}
            {barAvailable || measure.benchmarkYear !== null || baselineChanged ? (
              <div className="min-w-0">
                <p className="flex min-h-6 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-semibold leading-snug text-ink-700 tabular-nums">
                  {barAvailable || measure.benchmarkYear !== null ? (
                    <span>Benchmark {measure.benchmarkYear}</span>
                  ) : null}
                  {baselineChanged ? (
                    <>
                      <span className="text-care-700">
                        Baseline {fmtRate(baseRate)} ({baseNumer ?? '—'}/{baseline.eligible ?? '—'})
                      </span>
                    </>
                  ) : null}
                </p>

                {barAvailable ? (
                  <PercentileBar
                    percentiles={percentiles}
                    currentRate={currentRate}
                    baselineRate={baseRate}
                    isInverse={isInverse}
                    isCapped={measure.isCapped}
                  />
                ) : null}
              </div>
            ) : null}
            {canSlide ? (
              <div className="min-w-0">
                <div className="flex min-h-8 items-center justify-between gap-2 sm:min-h-6">
                  <label htmlFor={sliderId} className="text-[11px] font-semibold text-ink-700">
                    {isInverse ? 'Modeled numerator decrease' : 'Modeled numerator increase'}
                  </label>
                  {sliderValue > 0 ? (
                    <button
                      type="button"
                      onClick={() => onClosuresChange(measure.scoreKey, 0)}
                      className="inline-flex min-h-10 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold text-ink-600 transition-colors hover:text-ink-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 sm:min-h-6"
                      aria-label={`Reset simulated patients for Measure ${measureRef}`}
                    >
                      <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                      Reset to 0
                    </button>
                  ) : null}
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
                  className={`range-input mt-1 min-h-10 w-full sm:min-h-6 ${isBestRoi ? 'accent-care' : 'accent-clinical'}`}
                  aria-label={`${isInverse ? 'Modeled numerator decrease' : 'Modeled numerator increase'} for Measure ${measureRef}`}
                  aria-valuetext={`${sliderValue} of ${maxClosures} patient gaps simulated; ${fmtPoints(measure.points)} points`}
                />
                {roiHint ? (
                  <p className="mt-0.5 text-xs font-semibold text-clinical-700 tabular-nums">
                    {roiHint}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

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
  coverage,
  assumedPercent,
  onCoverageChange,
  onClosuresChange,
  focusCoverageKey,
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
    coverage,
    onCoverageChange,
    onClosuresChange,
    focusCoverageKey,
  })

  const renderRow = (measure: SimulatedMeasure) => (
    <MeasureRow key={measure.scoreKey} {...rowProps(measure)} />
  )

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
            Counted measures
            <span className="rounded bg-ink-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none text-ink-600 tabular-nums">
              {selection.missingOutcomeOrHighPriority
                ? `${measures.length} + 0 slot`
                : measures.length}
            </span>
          </h3>
          <span className="hidden text-ink-300 sm:inline" aria-hidden="true">·</span>
          <span className="text-[11.5px] font-medium text-ink-700">
            Test closing patient gaps
          </span>
          <span className="hidden text-[11px] text-ink-500 tabular-nums md:inline">
            ({selection.totalSubmitted} measure{selection.totalSubmitted === 1 ? '' : 's'}
            {selection.extraCount > 0 ? ` · ${selection.extraCount} backup` : ''})
          </span>
        </div>
        <span className="whitespace-nowrap font-mono text-[11px] font-semibold leading-tight text-ink-700 tabular-nums">
          {fmtPoints(score.qualityRawPoints)} / {score.qualityMaxPoints} pts
          {score.smallPracticeBonus > 0 ? (
            <span className="ml-1.5 font-sans text-[11px] font-medium text-clinical-700">
              (+{score.smallPracticeBonus} bonus → {fmtPoints(score.qualityTotalWithBonus)})
            </span>
          ) : null}
        </span>
      </div>
      <p className="px-3 pt-2 text-[11px] text-ink-500 sm:px-3.5">Assumed coverage: {assumedPercent}% per measure unless you enter all-payer counts.</p>

      {/* Column header (desktop / tablet) */}
      <div className="measure-table-head hidden border-b border-rule-soft bg-ink-50/60 px-3 py-1 text-[11px] font-semibold text-ink-500 sm:px-3.5 md:grid md:grid-cols-[minmax(0,1fr)_64px_104px_64px_24px] md:gap-x-3 lg:grid-cols-[minmax(0,1fr)_68px_136px_98px_64px_24px]">
        <span>Measure</span>
        <span className="text-right">Rate</span>
        <span className="hidden lg:block">Benchmark</span>
        <span className="no-print text-right">Close gaps</span>
        <span className="text-right">Score</span>
        <span className="sr-only">Details</span>
      </div>

      <ul>
        {[
          ...measures.map(renderRow),
          selection.missingOutcomeOrHighPriority ? (
            <li key="missing-outcome" className="border-b border-rule-soft bg-alert-50/45 px-3 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`${TONAL_BADGE} bg-alert-50 text-alert-800`}>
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
                  <span className="ml-0.5 text-[11px] font-medium text-ink-500">/10</span>
                </span>
              </div>
            </li>
          ) : null,
          backups.length > 0 ? (
            <li key="backup-heading" className="border-y border-dashed border-ink-300 bg-ink-50/60 px-3 py-1 sm:px-3.5">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                <h3 className="flex items-center gap-1.5 text-[11px] font-semibold leading-tight text-ink-700">
                  <span className="h-1.5 w-1.5 rounded-full bg-ink-300" aria-hidden="true" />
                  Backup measures
                  <span className="rounded bg-ink-100/70 px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none text-ink-600 tabular-nums">
                    {backups.length}
                  </span>
                </h3>
                <span className="text-[11px] leading-tight text-ink-500">
                  Can move into the top 6 when its score improves
                </span>
              </div>
            </li>
          ) : null,
          ...backups.map(renderRow),
        ]}
      </ul>
    </section>
  )
}
