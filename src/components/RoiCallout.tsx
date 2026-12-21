import { ArrowRight, CheckCircle2, Sparkles } from 'lucide-react'
import type { RoiEntry, RoiSummary, ScoreResult, SimulationResult } from '../core/types'
import { fmtComposite, fmtNumber, fmtPoints, fmtSignedPoints } from '../lib/format'

interface RoiCalloutProps {
  roi: RoiSummary
  score: ScoreResult
  simulation: SimulationResult
  onApply: (scoreKey: string, additionalClosures: number) => void
  onHighlightMeasure?: (scoreKey: string | null) => void
}

function actionFor(entry: RoiEntry): { closures: number | null; delta: number | null } {
  if (entry.closuresForOnePoint !== null) {
    return { closures: entry.closuresForOnePoint, delta: entry.compositeDeltaAtOnePoint }
  }
  return { closures: entry.closuresForHalfPoint, delta: entry.compositeDeltaAtHalfPoint }
}

export function RoiCallout({
  roi,
  score,
  simulation,
  onApply,
  onHighlightMeasure,
}: RoiCalloutProps) {
  const best = roi.best

  if (!best) {
    return (
      <section
        className="card stage-in relative min-w-0 overflow-hidden p-2.5 sm:px-3 sm:py-2.5"
        style={{ animationDelay: '60ms' }}
        aria-labelledby="roi-heading"
      >
        <div className="absolute inset-x-0 top-0 h-[3px] bg-clinical-700" aria-hidden="true" />
        <div className="flex items-start gap-2.5 pt-0.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-care-50 text-care-700">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 rounded-full bg-clinical-50 px-2 py-0.5 text-[11px] font-semibold leading-none text-clinical-700">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Largest modeled gain
            </span>
            <h2
              id="roi-heading"
              className="mt-1.5 font-display text-[19px] font-medium leading-snug tracking-[-0.015em] text-ink-900"
            >
              No remaining gap changes the score
            </h2>
            <p className="mt-0.5 text-[11.5px] leading-snug text-ink-600">
              Every remaining patient gap would leave the total score unchanged.
            </p>
          </div>
        </div>
      </section>
    )
  }

  const action = actionFor(best)
  const closures = action.closures ?? 1
  const delta = action.delta ?? 0
  const preview = score.compositeScore + delta
  const currentApplied =
    simulation.measures.find((m) => m.scoreKey === best.scoreKey)?.appliedClosures ?? 0
  const crossesCliff = score.compositeScore < score.threshold && preview >= score.threshold
  const runnerUp = roi.entries
    .filter(
      (entry) =>
        entry !== best &&
        entry.status === 'opportunity' &&
        entry.compositePerClosure !== null &&
        entry.compositePerClosure > 0,
    )
    .sort((a, b) => (b.compositePerClosure ?? 0) - (a.compositePerClosure ?? 0))[0]

  return (
    <section
      className="card stage-in relative min-w-0 overflow-hidden p-2.5 sm:px-3 sm:py-2.5"
      style={{ animationDelay: '60ms' }}
      aria-labelledby="roi-heading"
    >
      <div
        className={`absolute inset-x-0 top-0 h-[3px] ${crossesCliff ? 'bg-care-600' : 'bg-clinical-700'}`}
        aria-hidden="true"
      />

      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold leading-none ${
            crossesCliff ? 'bg-care-50 text-care-800' : 'bg-clinical-50 text-clinical-700'
          }`}
        >
          <Sparkles className="h-3 w-3" aria-hidden="true" />
          Largest modeled gain
        </span>
        {best.compositePerClosure !== null ? (
          <span className="font-mono text-[11px] font-semibold text-ink-600 tabular-nums">
            +{fmtNumber(best.compositePerClosure, 1)} pts / patient
          </span>
        ) : null}
      </div>

      <h2
        id="roi-heading"
        className="mt-1 font-display text-[18px] font-medium leading-[1.12] tracking-[-0.015em] text-ink-900 tabular-nums sm:text-[19px]"
      >
        {closures} patient{closures === 1 ? '' : 's'} · Measure{' '}
        <span className="font-semibold">{best.measureId ?? '—'}</span>
      </h2>

      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span
          className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
            crossesCliff ? 'bg-care-50 text-care-800' : 'bg-ink-100/70 text-ink-700'
          }`}
        >
          {fmtComposite(score.compositeScore)}
          <span className="sr-only"> to </span>
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
          {fmtComposite(preview)}
          {crossesCliff ? <span>· Threshold reached</span> : null}
        </span>
        <span className="font-mono text-[11px] font-semibold text-ink-700 tabular-nums">
          {fmtSignedPoints(delta, 1)} pts
        </span>
      </div>

      <p className="mt-0.5 truncate text-[11px] leading-snug text-ink-600" title={best.title}>
        {best.title} ·{' '}
        <span className="whitespace-nowrap tabular-nums">
          {fmtPoints(best.basePoints)} → {fmtPoints(best.maxPoints)} pts
        </span>
      </p>

      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={`no-print group inline-flex min-h-10 items-center justify-center sm:min-h-7 ${
            crossesCliff ? 'btn-emerald' : 'btn-primary'
          } px-2.5 py-1 text-[11.5px]`}
          onClick={() => onApply(best.scoreKey, closures)}
          onMouseEnter={() => onHighlightMeasure?.(best.scoreKey)}
          onMouseLeave={() => onHighlightMeasure?.(null)}
          onFocus={() => onHighlightMeasure?.(best.scoreKey)}
          onBlur={() => onHighlightMeasure?.(null)}
          disabled={closures <= 0 || delta <= 0}
        >
          <span>
            Simulate Measure {best.measureId ?? '—'} · +{closures} patient
            {closures === 1 ? '' : 's'}
          </span>
          <ArrowRight
            className="h-3 w-3 transition-transform duration-150 group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </button>
        {currentApplied > 0 ? (
          <span className="text-[11px] font-medium text-ink-500 tabular-nums">
            {currentApplied} already simulated
          </span>
        ) : null}
      </div>

      {runnerUp ? (
        <p className="mt-1.5 flex items-center justify-between gap-2 border-t border-rule-soft pt-1 text-[11px] text-ink-600">
          <span className="min-w-0 truncate" title={`After this: ${runnerUp.measureId ?? '—'} ${runnerUp.title}`}>
            <span className="font-medium text-ink-500">After this:</span>{' '}
            <span className="font-mono font-semibold text-ink-800">{runnerUp.measureId ?? '—'}</span>{' '}
            {runnerUp.title}
          </span>
          <span className="shrink-0 whitespace-nowrap font-mono font-semibold text-ink-700 tabular-nums">
            {actionFor(runnerUp).closures ?? '—'} patient
            {(actionFor(runnerUp).closures ?? 0) === 1 ? '' : 's'} ·{' '}
            {fmtSignedPoints(actionFor(runnerUp).delta ?? 0, 2)} pts
          </span>
        </p>
      ) : null}
    </section>
  )
}
