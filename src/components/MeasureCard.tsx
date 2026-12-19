import { CircleCheck, RotateCcw, Sparkles } from 'lucide-react'
import type { MeasureScore, RoiEntry, SimulatedMeasure } from '../core/types'
import { fmtPoints, fmtRate, fmtSignedPoints } from '../lib/format'

interface MeasureCardProps {
  measure: SimulatedMeasure
  baseline: MeasureScore
  roiEntry: RoiEntry | undefined
  isBestRoi: boolean
  measureYear: number
  completenessThreshold: number
  onClosuresChange: (scoreKey: string, closures: number) => void
}

function statusExplanation(measure: SimulatedMeasure, measureYear: number, completenessThreshold: number): string {
  switch (measure.status) {
    case 'no-benchmark':
      return `No CMS ${measureYear} EHR benchmark exists for this eCQM, so closing gaps cannot add decile points. The small-practice floor may still apply.`
    case 'below-case-minimum':
      return 'Eligible denominator is below 20 patients. Closing numerator gaps does not increase the eligible denominator.'
    case 'incomplete-data':
      return `Assumed data completeness is below ${completenessThreshold}%. Raise the completeness assumption before closure points can count.`
    case 'ambiguous-multi-strata':
      return 'Multiple organizers share this UUID. Counts stay separate and are not summed; this measure cannot be scored safely here.'
    case 'unknown-measure':
      return 'This eMeasureUuid is not in the CMS 2026 eCQM benchmark file. Check the externalDocument id root and UUID.'
    case 'zero-denominator':
      return 'Eligible denominator (DENOM − DENEX − DENEXCEP) is 0 or less, so no rate can be scored.'
    case 'invalid-counts':
      return 'DENOM and NUMER must both be present as integers before this measure can be scored.'
    default:
      return ''
  }
}

export function MeasureCard({
  measure,
  baseline,
  roiEntry,
  isBestRoi,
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

  const roiHint = (() => {
    if (!roiEntry) return null
    if (roiEntry.status === 'already-at-max') return 'At the maximum achievable points for this measure.'
    if (roiEntry.status !== 'opportunity') return null
    if (roiEntry.closuresForOnePoint !== null) {
      return `ROI: ${roiEntry.closuresForOnePoint} closure${roiEntry.closuresForOnePoint === 1 ? '' : 's'} for +1.0 raw pt (${fmtSignedPoints(roiEntry.compositeDeltaAtOnePoint ?? 0, 2)} composite).`
    }
    if (roiEntry.closuresForHalfPoint !== null) {
      return `ROI: ${roiEntry.closuresForHalfPoint} closure${roiEntry.closuresForHalfPoint === 1 ? '' : 's'} for +0.5 raw pt (${fmtSignedPoints(roiEntry.compositeDeltaAtHalfPoint ?? 0, 2)} composite).`
    }
    return null
  })()

  return (
    <article
      className={`card relative flex flex-col p-4 transition-shadow sm:p-5 ${
        isBestRoi ? 'border-care-400 shadow-[0_0_0_1px_rgba(37,143,125,0.18),0_10px_28px_rgba(37,143,125,0.10)]' : ''
      }`}
      aria-label={`Measure ${measure.measureId ?? measure.uuid}`}
    >
      {isBestRoi ? (
        <div className="mb-3">
          <span className="pill-care inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Highest-ROI Opportunity
          </span>
        </div>
      ) : null}

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`badge ${
                measure.inTopSix
                  ? 'border-ink-900 bg-ink-950 text-white'
                  : 'border-ink-200 bg-white text-ink-500'
              }`}
            >
              {measure.inTopSix ? `Top 6 · #${measure.rank}` : 'Outside top 6'}
            </span>
            {enteredTopSix ? (
              <span className="badge border-care-300 bg-care-100 text-care-800">Entered top 6</span>
            ) : null}
            {leftTopSix ? (
              <span className="badge border-amber-300 bg-amber-100 text-amber-900">Left top 6</span>
            ) : null}
            {isInverse ? (
              <span className="badge border-amber-300 bg-amber-50 text-amber-900">Inverse</span>
            ) : null}
            {measure.isCapped ? (
              <span className="badge border-alert-300 bg-alert-50 text-alert-800">Topped-out · 7-pt cap</span>
            ) : measure.isToppedOut ? (
              <span className="badge border-ink-300 bg-ink-50 text-ink-700">Topped-out · cap removed</span>
            ) : null}
            {measure.isCapped && measure.cappedByToppedOut ? (
              <span className="badge border-alert-200 bg-white text-alert-700">Cap applied</span>
            ) : null}
            {!scored ? (
              <span className="badge border-alert-300 bg-alert-100 text-alert-900">
                {measure.status.replaceAll('-', ' ')}
              </span>
            ) : null}
          </div>
          <h3
            className="mt-2.5 text-[14.5px] font-semibold leading-snug tracking-[-0.01em] text-ink-950"
            title={measure.title}
          >
            {measure.title}
          </h3>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-ink-500">
            <span className="font-mono font-semibold text-ink-700">
              {measure.measureId ? `Measure ${measure.measureId}` : 'Unknown measure'}
            </span>
            {measure.cmsId ? <span className="font-mono">{measure.cmsId}</span> : null}
            {measure.measureType ? <span className="capitalize">{measure.measureType}</span> : null}
            {measure.isHighPriority ? <span className="font-medium text-ink-600">High priority</span> : null}
            {measure.benchmarkYear ? <span>Benchmark {measure.benchmarkYear}</span> : null}
          </p>
        </div>

        <div className="shrink-0 text-right">
          <div className="flex items-baseline justify-end gap-1">
            <span className={`text-[27px] font-bold leading-none tracking-[-0.035em] ${scored ? 'text-ink-950' : 'text-ink-400'}`}>
              {fmtPoints(measure.points)}
            </span>
            <span className="text-[11px] font-semibold text-ink-500">
              {scored ? (measure.isCapped ? '/ 7.0 cap' : '/ 10.0') : 'pts'}
            </span>
          </div>
          <p className="mt-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink-500">
            {measure.isCapped ? '7-pt maximum' : 'achievement pts'}
          </p>
          {scored && Math.abs(deltaPoints) > 1e-9 ? (
            <p
              className={`mt-1 text-[11px] font-bold ${
                deltaPoints > 0 ? 'text-care-700' : 'text-alert-700'
              }`}
            >
              {fmtSignedPoints(deltaPoints)} vs baseline
            </p>
          ) : null}
        </div>
      </div>

      {scored ? (
        <div className="mt-3.5 grid grid-cols-3 gap-2">
          <div className="stat-tile">
            <span className="stat-label">Rate</span>
            <span className="stat-value">{fmtRate(currentRate)}</span>
            {baseRate !== null && currentRate !== null && Math.abs(currentRate - baseRate) > 0.005 ? (
              <span className="stat-note">from {fmtRate(baseRate)}</span>
            ) : null}
          </div>
          <div className="stat-tile">
            <span className="stat-label">Eligible</span>
            <span className="stat-value">{measure.eligible ?? '—'}</span>
            <span className="stat-note">
              DENOM {measure.populations.DENOM ?? '—'}
              {measure.populations.DENEX || measure.populations.DENEXCEP
                ? ` − ${(measure.populations.DENEX ?? 0) + (measure.populations.DENEXCEP ?? 0)} excl.`
                : ''}
            </span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">NUMER</span>
            <span className="stat-value">{currentNumer ?? '—'}</span>
            {baseNumer !== null && currentNumer !== null && baseNumer !== currentNumer ? (
              <span className="stat-note">from {baseNumer}</span>
            ) : (
              <span className="stat-note">{isInverse ? 'lower is better' : 'higher is better'}</span>
            )}
          </div>
        </div>
      ) : null}

      {canSlide ? (
        <div className="mt-3.5 rounded-xl border border-ink-200/80 bg-ink-50/70 px-3.5 py-3">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor={sliderId} className="text-[12px] font-semibold text-ink-800">
              {isInverse ? 'Close gaps · reduce NUMER by' : 'Close gaps · add to NUMER'}
            </label>
            <span className="rounded-md border border-ink-200 bg-white px-2 py-0.5 font-mono text-[11.5px] font-bold text-ink-900">
              {sliderValue} / {maxClosures}
            </span>
          </div>
          <input
            id={sliderId}
            type="range"
            min={0}
            max={maxClosures}
            step={1}
            value={sliderValue}
            onChange={(event) => onClosuresChange(measure.scoreKey, Number(event.target.value))}
            className={`range-input mt-2 w-full ${isBestRoi ? 'accent-care-600' : 'accent-ink-700'}`}
            aria-valuetext={`${sliderValue} of ${maxClosures} care gaps closed; ${fmtPoints(measure.points)} points`}
          />
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[10.5px] text-ink-500">
            <span>
              {baseNumer !== null && currentNumer !== null && baseNumer !== currentNumer
                ? `NUMER ${baseNumer} → ${currentNumer} · rate ${fmtRate(currentRate)}`
                : isInverse
                  ? 'Close a gap by reducing the inverse numerator.'
                  : 'Close a gap by increasing the numerator.'}
            </span>
            {sliderValue > 0 ? (
              <button
                type="button"
                onClick={() => onClosuresChange(measure.scoreKey, 0)}
                className="inline-flex items-center gap-1 font-semibold text-ink-700 hover:text-ink-950"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Reset
              </button>
            ) : null}
          </div>
          {roiHint ? <p className="mt-2 border-t border-ink-200/70 pt-2 text-[10.5px] leading-snug text-ink-600">{roiHint}</p> : null}
        </div>
      ) : (
        <div className="mt-3.5 rounded-xl border border-ink-200/70 bg-ink-50/50 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-ink-600">
          {scored ? (
            <span className="inline-flex items-start gap-1.5">
              <CircleCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-care-600" aria-hidden="true" />
              No remaining gaps for this denominator{numeratorAtMax(measure) ? '; the numerator is already at its ceiling' : ''}.
            </span>
          ) : (
            statusExplanation(measure, measureYear, completenessThreshold)
          )}
          {roiHint && !scored ? <span className="mt-1 block">{roiHint}</span> : null}
        </div>
      )}
    </article>
  )
}

function numeratorAtMax(measure: SimulatedMeasure): boolean {
  if (measure.eligible === null) return false
  const numer = measure.populations.NUMER
  if (typeof numer !== 'number') return false
  return measure.isInverse ? numer <= 0 : numer >= measure.eligible
}
