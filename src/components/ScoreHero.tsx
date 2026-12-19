import { CircleDollarSign, Gauge, TrendingUp } from 'lucide-react'
import type { ScoreResult, SimulationResult } from '../core/types'
import { fmtComposite, fmtNumber, fmtPoints, fmtSignedPercent } from '../lib/format'
import { CompositeGauge } from './CompositeGauge'

interface ScoreHeroProps {
  score: ScoreResult
  baseline: ScoreResult
  simulation: SimulationResult
  measureCount: number
  measureYear: number
}

export function ScoreHero({ score, baseline, simulation, measureCount, measureYear }: ScoreHeroProps) {
  const delta = score.compositeScore - baseline.compositeScore
  const threshold = score.threshold
  const gap = Math.abs(score.gapToThreshold)
  const crossedCliff = !baseline.aboveThreshold && score.aboveThreshold
  const lostCliff = baseline.aboveThreshold && !score.aboveThreshold
  const hasSimulation = Math.abs(delta) > 1e-6
  const weights = score.categories

  return (
    <section className="card relative flex flex-col overflow-hidden p-5 sm:p-6" aria-labelledby="composite-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow flex items-center gap-1.5">
            <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
            Composite score
          </p>
          <h2 id="composite-heading" className="mt-1 text-[19px] font-semibold tracking-[-0.015em] text-ink-950">
            The 75.0 cliff, in one view
          </h2>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="meta-pill" title="Performance year and benchmark year">
            PY {measureYear} · threshold {threshold.toFixed(1)}
          </span>
          {hasSimulation ? (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-bold ${
                delta > 0 ? 'bg-care-100 text-care-800' : 'bg-alert-100 text-alert-800'
              }`}
            >
              <TrendingUp className={`h-3.5 w-3.5 ${delta < 0 ? 'rotate-180' : ''}`} aria-hidden="true" />
              {delta > 0 ? '+' : ''}
              {fmtNumber(delta, 1)} vs baseline
            </span>
          ) : (
            <span className="meta-pill">Baseline snapshot</span>
          )}
        </div>
      </div>

      <div className="mt-3 grid flex-1 items-center gap-5 md:grid-cols-[minmax(260px,320px)_minmax(0,1fr)] xl:gap-7">
        <CompositeGauge score={score.compositeScore} threshold={threshold} aboveThreshold={score.aboveThreshold} />

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`badge ${
                score.aboveThreshold ? 'border-care-300 bg-care-100 text-care-800' : 'border-amber-300 bg-amber-100 text-amber-900'
              }`}
            >
              {score.aboveThreshold ? (
                <CircleDollarSign className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {score.aboveThreshold ? 'Above threshold' : 'Below threshold'}
            </span>
            {crossedCliff ? (
              <span className="badge border-care-300 bg-white text-care-800">Crossed the cliff in simulation</span>
            ) : null}
            {lostCliff ? (
              <span className="badge border-alert-300 bg-white text-alert-800">Dropped below the cliff in simulation</span>
            ) : null}
          </div>

          <h3 className="mt-3 text-[27px] font-semibold leading-[1.08] tracking-[-0.03em] text-ink-950 sm:text-[31px]">
            {score.aboveThreshold ? 'Over the cliff.' : 'Below the cliff.'}
          </h3>
          <p className="mt-2 max-w-[46ch] text-[13.5px] leading-relaxed text-ink-600">
            {score.aboveThreshold ? (
              <>
                This file is <strong className="font-semibold text-ink-900">{fmtNumber(gap, 1)} points above</strong> the{' '}
                {threshold.toFixed(1)} threshold. Payment adjustment turns positive above the line.
              </>
            ) : (
              <>
                This file is <strong className="font-semibold text-ink-900">{fmtNumber(gap, 1)} points short</strong> of the{' '}
                {threshold.toFixed(1)} threshold. Close the right care gap to cross the line.
              </>
            )}
          </p>

          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-ink-200/80 bg-ink-50/60 px-3.5 py-3">
              <p className="text-[10.5px] font-bold uppercase tracking-[0.11em] text-ink-500">Quality raw</p>
              <p className="mt-1 text-[22px] font-bold leading-none tracking-[-0.03em] text-ink-950">
                {fmtPoints(score.qualityRawPoints)}
                <span className="ml-1 text-[12px] font-semibold tracking-normal text-ink-500">/ {score.qualityMaxPoints}</span>
              </p>
              <p className="mt-1.5 text-[11.5px] leading-snug text-ink-600">
                Top 6 of {measureCount} measures · category {fmtNumber(score.qualityCategoryScore, 1)}
              </p>
            </div>
            <div className="rounded-xl border border-ink-200/80 bg-ink-50/60 px-3.5 py-3">
              <p className="text-[10.5px] font-bold uppercase tracking-[0.11em] text-ink-500">Payment adjustment</p>
              <p
                className={`mt-1 text-[22px] font-bold leading-none tracking-[-0.03em] ${
                  score.paymentAdjustmentPercent >= 0 ? 'text-care-700' : 'text-alert-700'
                }`}
              >
                {fmtSignedPercent(score.paymentAdjustmentPercent, 3)}
              </p>
              <p className="mt-1.5 text-[11.5px] leading-snug text-ink-600">
                Composite {fmtComposite(score.compositeScore)} · baseline {fmtComposite(baseline.compositeScore)}
              </p>
            </div>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11.5px] text-ink-600">
            <span className="font-semibold text-ink-700">Weights:</span>
            <span>Quality {weights.quality.weight}%</span>
            <span className="text-ink-300">·</span>
            <span>PI {weights.pi.weight}%</span>
            <span className="text-ink-300">·</span>
            <span>IA {weights.ia.weight}%</span>
            <span className="text-ink-300">·</span>
            <span>Cost {weights.cost.weight}%</span>
            {score.weightsNormalized ? (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-amber-900">normalized</span>
            ) : null}
            {simulation.topSixChanged ? (
              <span className="rounded bg-care-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-care-800">top 6 changed</span>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  )
}
