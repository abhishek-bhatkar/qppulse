import type { CSSProperties } from 'react'
import { ArrowDown, ArrowUp, CircleCheck, Minus, Plus, RotateCcw, Sparkles } from 'lucide-react'
import type { MeasureScore, PercentileMap, RoiEntry, SimulatedMeasure } from '../core/types'
import { measureStatusLabel, measureTypeLabel } from '../lib/copy'
import { decileBadge, fmtPoints, fmtRate, fmtSignedPoints } from '../lib/format'
import { PercentileBar } from './PercentileBar'

interface MeasureCardProps {
  measure: SimulatedMeasure
  baseline: MeasureScore
  roiEntry: RoiEntry | undefined
  isBestRoi: boolean
  highlighted?: boolean
  percentiles: PercentileMap | null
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

export function MeasureCard({
  measure,
  baseline,
  roiEntry,
  isBestRoi,
  highlighted = false,
  percentiles,
  measureYear,
  completenessThreshold,
  onClosuresChange,
}: MeasureCardProps) {
  const isInverse = measure.isInverse
  const maxClosures = measure.maxClosures
  const sliderValue = Math.max(0, Math.min(maxClosures, measure.appliedClosures))
  const canSlide = measure.status === 'scored' && maxClosures > 0
  const scored = measure.status === 'scored'
  const deltaPoints = measure.points - baseline.points
  const baseNumer = measure.basePopulations.NUMER ?? null
  const currentNumer = measure.populations.NUMER ?? null
  const baseRate = baseline.ratePercent
  const currentRate = measure.ratePercent
  const enteredTopSix = measure.inTopSix && !baseline.inTopSix
  const leftTopSix = !measure.inTopSix && baseline.inTopSix
  const sliderId = `closures-${measure.scoreKey.replace(/[^a-zA-Z0-9_-]/g, '-')}`
  const sliderPct = maxClosures > 0 ? (sliderValue / maxClosures) * 100 : 0
  const decileLabel = scored ? decileBadge(currentRate, percentiles, isInverse) : null
  const typeLabel = measureTypeLabel(measure.measureType)
  const isDisplaced = measure.selectionReason === 'displaced-by-requirement'
  const selectionBadge = (() => {
    switch (measure.selectionReason) {
      case 'outcome-required':
        return {
          label: `Top 6 · #${measure.rank} Outcome`,
          cls: 'border-care-700 bg-care-700 text-white',
        }
      case 'high-priority-fallback':
        return {
          label: `Top 6 · #${measure.rank} High priority`,
          cls: 'border-clinical-700 bg-clinical-700 text-white',
        }
      case 'top-score':
        return {
          label: `Top 6 · #${measure.rank}`,
          cls: 'border-ink-900 bg-ink-900 text-white',
        }
      case 'displaced-by-requirement':
        return {
          label: 'Not counted · Displaced',
          cls: 'border-amber-300 bg-amber-50 text-amber-900',
        }
      case 'not-selected-rank':
      default:
        return {
          label: 'Backup · Outside top 6',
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

  return (
    <article
      className={`relative flex min-w-0 flex-col rounded-xl border p-4 transition-[border-color,background-color,box-shadow] duration-150 sm:p-5 ${
        highlighted
          ? 'border-clinical-500 bg-white ring-2 ring-clinical-500/60 ring-offset-2 ring-offset-canvas'
          : isBestRoi
            ? 'border-care-300 bg-white'
            : measure.inTopSix
              ? 'border-rule bg-white hover:border-ink-300'
              : 'border-rule-soft bg-ink-50/50 hover:border-rule hover:bg-white'
      }`}
      aria-label={`Measure ${measure.measureId ?? measure.uuid}`}
    >
      {/* Header row: badges + score */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1">
            <span className={`badge ${selectionBadge.cls}`}>
              {selectionBadge.label}
            </span>
            {measure.isOutcome && measure.selectionReason !== 'outcome-required' ? (
              <span className="badge border-care-200 bg-care-50 text-care-800">
                {typeLabel ?? 'Outcome'}
              </span>
            ) : null}
            {isBestRoi ? (
              <span className="badge border-care-200 bg-care-50 text-care-700">
                <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                Best next step
              </span>
            ) : null}
            {enteredTopSix ? (
              <span className="badge border-care-200 bg-care-50 text-care-800">
                <ArrowUp className="h-2.5 w-2.5" aria-hidden="true" />
                Entered Top 6
              </span>
            ) : null}
            {leftTopSix ? (
              <span className="badge border-amber-200 bg-amber-50 text-amber-900">
                <ArrowDown className="h-2.5 w-2.5" aria-hidden="true" />
                Moved out
              </span>
            ) : null}
            {isInverse ? (
              <span
                className="badge border-amber-200 bg-amber-50 text-amber-800"
                title="Lower rates earn higher scores."
              >
                Lower is better
              </span>
            ) : null}
            {measure.isCapped ? (
              <span className="badge border-alert-200 bg-alert-50 text-alert-800">Capped at 7.0</span>
            ) : measure.isToppedOut ? (
              <span className="badge border-rule bg-ink-50 text-ink-600">Cap removed</span>
            ) : null}
            {!scored ? (
              <span className="badge border-alert-200 bg-alert-50 text-alert-800">
                {measureStatusLabel(measure.status)}
              </span>
            ) : null}
          </div>

          <h3
            className="mt-2.5 line-clamp-2 break-words text-[13.5px] font-semibold leading-snug tracking-[-0.01em] text-ink-900 text-pretty"
            title={measure.title}
          >
            {measure.title}
          </h3>
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-ink-600">
            <span className="font-mono font-semibold text-ink-700">
              {measure.measureId ? measure.measureId : 'Unknown'}
            </span>
            {measure.cmsId ? (
              <>
                <span className="text-ink-400" aria-hidden="true">·</span>
                <span className="font-mono">{measure.cmsId}</span>
              </>
            ) : null}
            {typeLabel ? (
              <>
                <span className="text-ink-400" aria-hidden="true">·</span>
                <span>{typeLabel}</span>
              </>
            ) : null}
            {measure.isHighPriority ? (
              <>
                <span className="text-ink-400" aria-hidden="true">·</span>
                <span>High priority</span>
              </>
            ) : null}
          </p>
          {isDisplaced ? (
            <p className="mt-1.5 rounded-md bg-amber-50/80 px-2 py-1 text-[11px] leading-snug text-amber-900">
              Moved out of the top 6 to keep the required outcome or high-priority measure.
            </p>
          ) : null}
        </div>

        <div className="shrink-0 text-right tabular-nums">
          <div className="flex items-baseline justify-end gap-0.5">
            <span
              className={`font-mono text-[25px] font-bold leading-none tracking-[-0.035em] tabular-nums ${
                scored ? 'text-ink-900' : 'text-ink-500'
              }`}
            >
              {fmtPoints(measure.points)}
            </span>
            <span className="text-[10.5px] font-medium text-ink-600">
              {scored ? (measure.isCapped ? '/7' : '/10') : 'pts'}
            </span>
          </div>
          {scored && Math.abs(deltaPoints) > 1e-9 ? (
            <p
              className={`mt-1.5 inline-flex rounded px-1 py-px font-mono text-[10.5px] font-bold tabular-nums ${
                deltaPoints > 0 ? 'bg-care-50 text-care-700' : 'bg-alert-50 text-alert-700'
              }`}
            >
              {fmtSignedPoints(deltaPoints)} pts
            </p>
          ) : (
            <p className="mt-1.5 text-[10px] font-medium text-ink-600">
              {measure.cappedByToppedOut ? 'capped' : measure.isCapped ? '7.0 max' : 'pts'}
            </p>
          )}
        </div>
      </div>

      {/* Compact numeric readout */}
      {scored ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-rule-soft pt-3 text-[11.5px] tabular-nums">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <div>
              <span className="text-ink-500">Rate </span>
              <span className="font-mono font-semibold text-ink-900">{fmtRate(currentRate)}</span>
              {baseRate !== null && currentRate !== null && Math.abs(currentRate - baseRate) > 0.005 ? (
                <span className="ml-1 font-mono text-[10.5px] text-care-700">
                  ({fmtRate(baseRate)})
                </span>
              ) : null}
            </div>
            <div title="Patients treated / Eligible patients">
              <span className="font-mono font-semibold text-ink-900">
                {currentNumer ?? '—'} of {measure.eligible ?? '—'} patients
              </span>
              {baseNumer !== null && currentNumer !== null && baseNumer !== currentNumer ? (
                <span className="ml-1 font-mono text-[10.5px] text-care-700">
                  (was {baseNumer})
                </span>
              ) : null}
            </div>
          </div>

          {decileLabel ? (
            <span
              className="rounded border border-rule bg-ink-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-700"
              title={`Percentile range: ${decileLabel.range}`}
            >
              {decileLabel.label}
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Inline benchmark percentile bar */}
      {scored && percentiles ? (
        <PercentileBar
          percentiles={percentiles}
          currentRate={currentRate}
          baselineRate={baseRate}
          isInverse={isInverse}
          isCapped={measure.isCapped}
        />
      ) : null}

      {/* Gap-closure slider or non-scoreable status */}
      <div className="mt-auto border-t border-rule-soft pt-3">
        {canSlide && sliderValue > 0 ? (
          <p className="print-only hidden print:block text-[11px] font-medium leading-snug text-ink-700 tabular-nums">
            Simulated:{' '}
            {isInverse
              ? `reduce ${sliderValue} patient gap${sliderValue === 1 ? '' : 's'}`
              : `close ${sliderValue} patient gap${sliderValue === 1 ? '' : 's'}`}{' '}
            · {fmtPoints(measure.points)} pts ({fmtSignedPoints(deltaPoints)})
          </p>
        ) : null}
        {canSlide ? (
          <div className="no-print">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={sliderId} className="text-[11px] font-semibold text-ink-700">
                {isInverse ? 'Patients to reduce' : 'Patients to close'}
              </label>
              <div className="flex items-center gap-1.5">
                {sliderValue > 0 ? (
                  <button
                    type="button"
                    onClick={() => onClosuresChange(measure.scoreKey, 0)}
                    className="inline-flex items-center gap-0.5 text-[10.5px] font-semibold text-ink-600 hover:text-ink-900 focus:outline-none focus-visible:underline"
                    aria-label={`Reset simulated patients for Measure ${measure.measureId ?? measure.uuid}`}
                  >
                    <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                    Reset
                  </button>
                ) : null}
                <span className="rounded border border-rule bg-ink-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-ink-900 tabular-nums">
                  {sliderValue}/{maxClosures}
                </span>
              </div>
            </div>

            <div className="mt-1.5 flex items-center gap-2">
              <button
                type="button"
                className="btn-stepper"
                disabled={sliderValue <= 0}
                onClick={() => onClosuresChange(measure.scoreKey, Math.max(0, sliderValue - 1))}
                aria-label={`Reduce simulated patients for Measure ${measure.measureId ?? measure.uuid}`}
              >
                <Minus className="h-3 w-3" aria-hidden="true" />
              </button>
              <input
                id={sliderId}
                type="range"
                min={0}
                max={maxClosures}
                step={1}
                value={sliderValue}
                onChange={(event) => onClosuresChange(measure.scoreKey, Number(event.target.value))}
                style={{ '--range-pct': `${sliderPct}%` } as CSSProperties}
                className={`range-input w-full ${isBestRoi ? 'accent-care' : 'accent-clinical'}`}
                aria-label={`${isInverse ? 'Patients to reduce' : 'Patients to close'} for Measure ${measure.measureId ?? measure.uuid}`}
                aria-valuetext={`${sliderValue} of ${maxClosures} patient gaps simulated; ${fmtPoints(measure.points)} points`}
              />
              <button
                type="button"
                className="btn-stepper"
                disabled={sliderValue >= maxClosures}
                onClick={() =>
                  onClosuresChange(measure.scoreKey, Math.min(maxClosures, sliderValue + 1))
                }
                aria-label={`Add simulated patients for Measure ${measure.measureId ?? measure.uuid}`}
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>

            {roiHint ? (
              <p className="mt-2 truncate text-[10.5px] text-ink-600 tabular-nums" title={roiHint}>
                {roiHint}
              </p>
            ) : null}
          </div>
        ) : (
          <div className="text-[11px] leading-snug text-ink-600">
            {scored ? (
              <span className="inline-flex items-start gap-1.5">
                <CircleCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-care-600" aria-hidden="true" />
                {numeratorAtMax(measure)
                  ? 'No remaining gaps — every eligible patient is counted.'
                  : 'No remaining gaps for this measure.'}
              </span>
            ) : (
              statusExplanation(measure, measureYear, completenessThreshold)
            )}
          </div>
        )}
      </div>
    </article>
  )
}
