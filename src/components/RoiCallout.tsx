import { ArrowRight, CircleCheck, Sparkles } from 'lucide-react'
import type { RoiEntry, RoiSummary, ScoreResult, SimulationResult } from '../core/types'
import { fmtNumber, fmtPoints } from '../lib/format'

interface RoiCalloutProps {
  roi: RoiSummary
  score: ScoreResult
  simulation: SimulationResult
  onApply: (scoreKey: string, additionalClosures: number) => void
}

function actionFor(entry: RoiEntry): { closures: number | null; delta: number | null } {
  if (entry.closuresForOnePoint !== null) {
    return { closures: entry.closuresForOnePoint, delta: entry.compositeDeltaAtOnePoint }
  }
  return { closures: entry.closuresForHalfPoint, delta: entry.compositeDeltaAtHalfPoint }
}

export function RoiCallout({ roi, score, simulation, onApply }: RoiCalloutProps) {
  const best = roi.best

  if (!best) {
    return (
      <section className="card flex items-start gap-3 p-5" aria-labelledby="roi-heading">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-care-100 text-care-700">
          <CircleCheck className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="eyebrow">Highest-ROI Opportunity</p>
          <h2 id="roi-heading" className="mt-1 text-[15px] font-semibold text-ink-950">
            No remaining gap closure moves the composite
          </h2>
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-600">{roi.bestReason}</p>
        </div>
      </section>
    )
  }

  const action = actionFor(best)
  const closures = action.closures ?? 1
  const delta = action.delta ?? 0
  const preview = score.compositeScore + delta
  const currentApplied = simulation.measures.find((m) => m.scoreKey === best.scoreKey)?.appliedClosures ?? 0
  const crossesCliff = score.compositeScore < score.threshold && preview >= score.threshold
  const alternatives = roi.entries
    .filter(
      (entry) =>
        entry !== best &&
        entry.status === 'opportunity' &&
        entry.compositePerClosure !== null &&
        entry.compositePerClosure > 0,
    )
    .sort((a, b) => (b.compositePerClosure ?? 0) - (a.compositePerClosure ?? 0))
    .slice(0, 2)

  return (
    <section
      className="card relative overflow-hidden border-care-300/80 p-5"
      aria-labelledby="roi-heading"
    >
      <div className="absolute inset-x-0 top-0 h-1 bg-care-500" aria-hidden="true" />
      <div className="flex items-start justify-between gap-3">
        <span className="pill-care inline-flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Highest-ROI Opportunity
        </span>
        {best.compositePerClosure !== null ? (
          <span className="whitespace-nowrap text-[11px] font-semibold text-care-800">
            {best.compositePerClosure.toFixed(2)} comp. pts / closure
          </span>
        ) : null}
      </div>

      <h2 id="roi-heading" className="mt-3 text-[15.5px] font-semibold leading-snug tracking-[-0.01em] text-ink-950">
        {best.measureId ? `Measure ${best.measureId} · ` : ''}
        {best.title}
      </h2>
      <p className="mt-1 text-[12.5px] leading-relaxed text-ink-600">{best.reason}</p>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px] font-semibold text-ink-800">
        <span className="rounded-md border border-ink-200 bg-white px-2 py-1">
          1 closure = +{fmtNumber(delta / Math.max(1, closures), 2)} composite
        </span>
        <span className="rounded-md border border-ink-200 bg-white px-2 py-1">
          {fmtPoints(best.basePoints)} → {fmtPoints(best.maxPoints)} raw pts available
        </span>
        {crossesCliff ? (
          <span className="rounded-md bg-care-600 px-2 py-1 text-white">Crosses the {score.threshold.toFixed(1)} cliff</span>
        ) : null}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn-primary"
          onClick={() => onApply(best.scoreKey, closures)}
          disabled={closures <= 0 || delta <= 0}
        >
          Apply {closures} closure{closures === 1 ? '' : 's'} now
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[11px]">{fmtNumber(preview, 1)}</span>
        </button>
        <span className="text-[11.5px] text-ink-500">
          {currentApplied > 0 ? `${currentApplied} closure(s) already simulated. ` : ''}
          Adjust any measure below.
        </span>
      </div>

      {alternatives.length > 0 ? (
        <div className="mt-3.5 border-t border-ink-200/70 pt-3">
          <p className="text-[10.5px] font-bold uppercase tracking-[0.11em] text-ink-500">Also worth a look</p>
          <ul className="mt-1.5 space-y-1">
            {alternatives.map((alt) => {
              const altAction = actionFor(alt)
              return (
                <li key={alt.scoreKey} className="flex items-baseline justify-between gap-3 text-[11.5px] text-ink-600">
                  <span className="truncate">
                    <span className="font-mono font-semibold text-ink-800">{alt.measureId ?? '—'}</span>{' '}
                    {alt.title}
                  </span>
                  <span className="shrink-0 whitespace-nowrap font-semibold text-ink-800">
                    {altAction.closures ?? '—'} closure{altAction.closures === 1 ? '' : 's'} · +
                    {fmtNumber(altAction.delta ?? 0, 2)}
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
