import { ArrowRight, ShieldAlert, ShieldCheck, TrendingDown, TrendingUp } from 'lucide-react'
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

const SEGMENTS = [
  { key: 'quality', label: 'Quality', color: '#0F4C5C' },
  { key: 'pi', label: 'PI', color: '#0E7490' },
  { key: 'ia', label: 'IA', color: '#34D399' },
  { key: 'cost', label: 'Cost', color: '#94A3B8' },
] as const

export function ScoreHero({ score, baseline, simulation, measureCount, measureYear }: ScoreHeroProps) {
  const delta = score.compositeScore - baseline.compositeScore
  const threshold = score.threshold
  const gap = Math.abs(score.gapToThreshold)
  const crossedCliff = !baseline.aboveThreshold && score.aboveThreshold
  const lostCliff = baseline.aboveThreshold && !score.aboveThreshold
  const hasSimulation = Math.abs(delta) > 1e-6

  const cats = score.categories
  const segmentData = SEGMENTS.map((seg) => ({
    ...seg,
    weighted: cats[seg.key].weightedPoints,
    weight: cats[seg.key].weight,
    catScore: cats[seg.key].score,
  }))
  const stackedSegments = segmentData.map((seg, index) => {
    const extent = Math.max(0, Math.min(100, seg.weighted))
    const start = segmentData
      .slice(0, index)
      .reduce((sum, prev) => sum + Math.max(0, Math.min(100, prev.weighted)), 0)
    return { ...seg, extent, start }
  })

  const headline = crossedCliff
    ? `Crossed ${threshold.toFixed(1)} into SAFE zone`
    : lostCliff
      ? `Dropped below ${threshold.toFixed(1)} threshold`
      : score.aboveThreshold
        ? `${fmtNumber(gap, 1)} pts above penalty cliff`
        : `${fmtNumber(gap, 1)} pts below penalty cliff`

  return (
    <section className="card min-w-0 flex flex-col justify-between p-4 sm:p-5" aria-labelledby="composite-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="composite-heading" className="card-title">
            Composite Score
          </h2>
          <span className="meta-pill tabular-nums">
            PY {measureYear} · Cliff {threshold.toFixed(1)}
          </span>
          {simulation.topSixChanged ? (
            <span className="badge border-clinical-200 bg-clinical-50 text-clinical-700">Top 6 swapped</span>
          ) : null}
        </div>

        {hasSimulation ? (
          <div
            className={`status-transition inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold tabular-nums ${
              delta > 0
                ? 'border-care-200 bg-care-50 text-care-800'
                : 'border-alert-200 bg-alert-50 text-alert-800'
            }`}
          >
            <span className="text-ink-600">{fmtComposite(baseline.compositeScore)}</span>
            <ArrowRight className="h-3 w-3 text-ink-600" aria-hidden="true" />
            <span className="font-bold">{fmtComposite(score.compositeScore)}</span>
            <span className="inline-flex items-center gap-0.5 font-bold">
              {delta > 0 ? (
                <TrendingUp className="h-3 w-3" aria-hidden="true" />
              ) : (
                <TrendingDown className="h-3 w-3" aria-hidden="true" />
              )}
              {delta > 0 ? '+' : ''}
              {fmtNumber(delta, 1)}
            </span>
          </div>
        ) : (
          <span className="meta-pill">Baseline</span>
        )}
      </div>

      <div className="mt-2 grid flex-1 items-center gap-4 md:grid-cols-[minmax(250px,305px)_minmax(0,1fr)] xl:gap-6">
        <CompositeGauge
          score={score.compositeScore}
          baselineScore={baseline.compositeScore}
          threshold={threshold}
          aboveThreshold={score.aboveThreshold}
        />

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`status-transition inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold tracking-[0.04em] ${
                score.aboveThreshold
                  ? 'border-care-200 bg-care-50 text-care-800'
                  : 'border-alert-200 bg-alert-50 text-alert-800'
              }`}
            >
              {score.aboveThreshold ? (
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {score.aboveThreshold ? 'SAFE' : 'AT RISK'}
            </span>
            {crossedCliff ? (
              <span className="badge border-care-300 bg-care-600 text-white">Penalty avoided</span>
            ) : null}
          </div>

          <h3 className="mt-2 text-[22px] font-bold leading-tight tracking-[-0.025em] text-ink-900 sm:text-[25px] tabular-nums">
            {headline}
          </h3>
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-600">
            {score.aboveThreshold
              ? 'Payment adjustment is positive above the Medicare performance threshold.'
              : 'Close high-ROI care gaps below to lift the composite over 75.0.'}
          </p>

          <div className="mt-3.5 grid grid-cols-3 divide-x divide-ink-200/70 rounded-lg bg-ink-50/70 py-2.5">
            <div className="min-w-0 px-2.5 sm:px-3">
              <span className="stat-label block">Raw Quality</span>
              <span className="stat-value block">
                {fmtPoints(score.qualityRawPoints)}
                <span className="ml-0.5 text-[11.5px] font-medium text-ink-600">/{score.qualityMaxPoints}</span>
              </span>
              <span className="stat-note block truncate">Top 6 of {measureCount}</span>
            </div>
            <div className="min-w-0 px-2.5 sm:px-3">
              <span className="stat-label block">Gap to {threshold.toFixed(1)}</span>
              <span
                className={`stat-value block ${score.aboveThreshold ? 'text-care-700' : 'text-alert-700'}`}
              >
                {score.aboveThreshold ? `+${fmtNumber(gap, 1)}` : `−${fmtNumber(gap, 1)}`}
              </span>
              <span className="stat-note block truncate">
                {score.aboveThreshold ? 'above threshold' : 'pts needed'}
              </span>
            </div>
            <div className="min-w-0 px-2.5 sm:px-3">
              <span className="stat-label block">Est. Adjust</span>
              <span
                className={`stat-value block ${score.paymentAdjustmentPercent >= 0 ? 'text-care-700' : 'text-alert-700'}`}
              >
                {fmtSignedPercent(score.paymentAdjustmentPercent, 2)}
              </span>
              <span className="stat-note block truncate">MIPS Part B</span>
            </div>
          </div>

          {/* 4-category stacked contribution bar */}
          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-ink-700">Category contribution (out of 100)</span>
              <span className="font-mono text-[10.5px] text-ink-600 tabular-nums">
                {score.weightsNormalized ? 'normalized · ' : ''}
                {cats.quality.weight}/{cats.pi.weight}/{cats.ia.weight}/{cats.cost.weight}%
              </span>
            </div>
            <div
              className="relative flex h-3 w-full overflow-hidden rounded-full bg-ink-100 ring-1 ring-inset ring-ink-200/60"
              role="img"
              aria-label={`Stacked contribution: Quality ${fmtNumber(cats.quality.weightedPoints, 1)}, PI ${fmtNumber(cats.pi.weightedPoints, 1)}, IA ${fmtNumber(cats.ia.weightedPoints, 1)}, Cost ${fmtNumber(cats.cost.weightedPoints, 1)}`}
            >
              {stackedSegments.map((seg) => (
                <div
                  key={seg.key}
                  className="bar-segment pointer-events-none absolute inset-0"
                  style={{ transform: `translateX(${seg.start}%)` }}
                >
                  <div
                    className="bar-segment pointer-events-auto h-full w-full origin-left"
                    style={{
                      transform: `scaleX(${seg.extent / 100})`,
                      backgroundColor: seg.color,
                    }}
                    title={`${seg.label}: ${fmtNumber(seg.catScore, 1)} × ${seg.weight}% = ${fmtNumber(seg.weighted, 1)} pts`}
                  />
                </div>
              ))}
              {/* 75.0 vertical cliff line */}
              <div
                className="pointer-events-none absolute inset-y-[-2px] w-[2px] -translate-x-1/2 bg-ink-900/80"
                style={{ left: `${Math.max(0, Math.min(100, threshold))}%` }}
                aria-hidden="true"
              />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] tabular-nums">
              {segmentData.map((seg) => (
                <span key={seg.key} className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 shrink-0 rounded-sm"
                    style={{ backgroundColor: seg.color }}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-ink-600">{seg.label}</span>
                  <span className="font-mono font-semibold text-ink-900">
                    {fmtNumber(seg.weighted, 1)}
                  </span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
