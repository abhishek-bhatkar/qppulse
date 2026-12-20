import type { ReactNode } from 'react'
import { ArrowRight, ShieldAlert, ShieldCheck, TrendingDown, TrendingUp } from 'lucide-react'
import type { ScoreResult, SimulationResult } from '../core/types'
import { fmtComposite, fmtNumber, fmtPoints, fmtSignedPercent, fmtSignedPoints } from '../lib/format'
import { useAnimatedNumber } from '../lib/useAnimatedNumber'
import type { ScoreSources } from '../lib/scoreSources'
import { CompositeGauge } from './CompositeGauge'
import CategoryChart from './CategoryChart'

interface ScoreHeroProps {
  sources: ScoreSources
  score: ScoreResult
  baseline: ScoreResult
  simulation: SimulationResult
  measureYear: number
}

const SEGMENTS = [
  { key: 'quality', label: 'Quality', color: '#0A4650' },
  { key: 'pi', label: 'PI', color: '#1F7A8C' },
  { key: 'ia', label: 'IA', color: '#2B8A6E' },
  { key: 'cost', label: 'Cost', color: '#7B878C' },
] as const

const RULER_TICKS = [0, 25, 50, 75, 100] as const

export function ScoreHero({ sources, score, baseline, simulation, measureYear }: ScoreHeroProps) {
  const delta = score.compositeScore - baseline.compositeScore
  const threshold = score.threshold
  const gap = Math.abs(score.gapToThreshold)
  const crossedCliff = !baseline.aboveThreshold && score.aboveThreshold
  const lostCliff = baseline.aboveThreshold && !score.aboveThreshold
  const hasSimulation = Math.abs(delta) > 1e-6

  const rawAnimated = useAnimatedNumber(score.qualityTotalWithBonus)
  const gapAnimated = useAnimatedNumber(gap)
  const adjustAnimated = useAnimatedNumber(score.paymentAdjustmentPercent)
  const qualityBonusCapped =
    score.smallPracticeBonus > 0 &&
    score.qualityRawPoints + score.smallPracticeBonus > score.qualityMaxPoints

  const cats = score.categories
  const assumptions = SEGMENTS.flatMap(({ key, label }) => {
    if (key === 'quality' || cats[key].weight === 0 || sources[key] === 'from-file') return []
    if (sources[key] === 'override') return [`${label} (manual override)`]
    if (sources[key] === 'simulated') return [`${label} (simulated)`]
    return [label]
  })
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

  const headline: ReactNode = crossedCliff ? (
    <>
      Crossed <span className="font-semibold tabular-nums">{threshold.toFixed(1)}</span>. Penalty
      avoided.
    </>
  ) : lostCliff ? (
    <>
      Dropped below <span className="font-semibold tabular-nums">{threshold.toFixed(1)}</span>.
      Penalty applies.
    </>
  ) : score.aboveThreshold ? (
    <>
      <span className="font-semibold tabular-nums">{fmtNumber(gap, 1)} pts</span> above the{' '}
      {threshold.toFixed(1)} threshold.
    </>
  ) : (
    <>
      <span className="font-semibold tabular-nums">{fmtNumber(gap, 1)} pts</span> below the{' '}
      {threshold.toFixed(1)} threshold.
    </>
  )

  const stateRule = score.aboveThreshold
    ? 'bg-care-600'
    : score.compositeScore >= 60
      ? 'bg-amber-500'
      : 'bg-alert-500'

  return (
    <section
      className="card stage-in relative min-w-0 overflow-hidden p-3 sm:p-3.5"
      aria-labelledby="composite-heading"
    >
      <div className={`absolute inset-x-0 top-0 h-[3px] ${stateRule}`} aria-hidden="true" />

      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <h2 id="composite-heading" className="card-title">
            {assumptions.length ? 'Estimated MIPS Score' : 'MIPS Score'}
          </h2>
          <span className="inline-flex items-center rounded-full bg-ink-100/70 px-2.5 py-0.5 text-[11px] font-medium leading-tight text-ink-600 tabular-nums">
            {measureYear} · Goal {threshold.toFixed(1)}
          </span>
          {simulation.topSixChanged ? (
            <span className="inline-flex items-center whitespace-nowrap rounded-full bg-clinical-50 px-2 py-0.5 text-[11px] font-semibold leading-tight text-clinical-700">
              Top 6 updated
            </span>
          ) : null}
        </div>

        {hasSimulation ? (
          <div
            className={`status-transition inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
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
              {fmtSignedPoints(delta, 1)}
            </span>
          </div>
        ) : (
          <span className="inline-flex items-center rounded-full bg-ink-100/70 px-2.5 py-0.5 text-[11px] font-medium leading-tight text-ink-600">
            Baseline
          </span>
        )}
      </div>

      <div className="mt-2 grid grid-cols-1 items-center gap-2.5 md:grid-cols-[minmax(0,185px)_minmax(0,1fr)] xl:gap-4">
        <div className="min-w-0">
          <CompositeGauge
            score={score.compositeScore}
            baselineScore={baseline.compositeScore}
            threshold={threshold}
            aboveThreshold={score.aboveThreshold}
          />
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`status-transition inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                score.aboveThreshold
                  ? 'border-care-200 bg-care-50 text-care-800'
                  : 'border-alert-200 bg-alert-50 text-alert-700'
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
              <span className="inline-flex items-center whitespace-nowrap rounded-full bg-care-50 px-2 py-0.5 text-[11px] font-semibold leading-tight text-care-800">
                Penalty avoided
              </span>
            ) : null}
          </div>

          <h3 className="mt-1 text-pretty font-display text-[24px] font-medium leading-[1.08] tracking-[-0.02em] text-ink-900 tabular-nums sm:text-[26px]">
            {headline}
          </h3>
          <p className="mt-0.5 max-w-[46ch] text-pretty text-[11.5px] leading-snug text-ink-600">
            {score.aboveThreshold
              ? 'Above the Medicare penalty threshold.'
              : 'Close the top gap below to avoid a penalty.'}
          </p>

          {assumptions.length > 0 ? (
            <p className="mt-1 text-[11.5px] leading-snug text-ink-600">
              Estimates included: {assumptions.join(', ')}.
            </p>
          ) : null}

          {/* Open hairline metric ledger */}
          <div className="mt-2 grid grid-cols-3 divide-x divide-rule border-y border-rule">
            <div className="min-w-0 py-1.5 pl-0 pr-2.5">
              <span className="block text-[11px] font-medium leading-tight text-ink-600">Quality points</span>
              <span className="mt-0.5 block font-mono text-[17px] font-bold leading-none tracking-[-0.03em] text-ink-900 tabular-nums">
                {fmtPoints(rawAnimated)}
                <span className="ml-0.5 text-[11px] font-medium tracking-normal text-ink-500">
                  /{score.qualityMaxPoints}
                </span>
              </span>
              <span className="mt-0.5 block truncate text-[11px] leading-tight text-ink-500">
                {score.qualitySelection.missingOutcomeOrHighPriority
                  ? `Top ${score.qualitySelection.countedCount} + 0 slot`
                  : score.qualitySelection.countedCount < 6
                    ? `Top ${score.qualitySelection.countedCount} counted`
                    : 'Top 6 counted'}
              </span>
              {score.smallPracticeBonus > 0 ? (
                <span
                  className="mt-0.5 block truncate text-[11px] font-medium leading-tight text-clinical-700 tabular-nums"
                  title={
                    qualityBonusCapped
                      ? `${fmtPoints(score.qualityRawPoints)} measure pts + ${score.smallPracticeBonus} small-practice bonus, capped at ${score.qualityMaxPoints}`
                      : `${fmtPoints(score.qualityRawPoints)} measure pts + ${score.smallPracticeBonus} small-practice bonus`
                  }
                >
                  Incl. +{score.smallPracticeBonus} bonus
                </span>
              ) : null}
            </div>
            <div className="min-w-0 px-2.5 py-1.5">
              <span className="block text-[11px] font-medium leading-tight text-ink-600">
                To {threshold.toFixed(1)}
              </span>
              <span
                className={`mt-0.5 block font-mono text-[17px] font-bold leading-none tracking-[-0.03em] tabular-nums ${
                  score.aboveThreshold ? 'text-care-700' : 'text-alert-700'
                }`}
              >
                {score.aboveThreshold ? '+' : '−'}
                {fmtNumber(gapAnimated, 1)}
              </span>
              <span className="mt-0.5 block truncate text-[11px] leading-tight text-ink-500">
                {score.aboveThreshold ? 'pts above' : 'pts needed'}
              </span>
            </div>
            <div className="min-w-0 py-1.5 pl-2.5">
              <span className="block text-[11px] font-medium leading-tight text-ink-600">Payment adj.</span>
              <span
                className={`mt-0.5 block font-mono text-[17px] font-bold leading-none tracking-[-0.03em] tabular-nums ${
                  score.paymentAdjustmentPercent >= 0 ? 'text-care-700' : 'text-alert-700'
                }`}
              >
                {fmtSignedPercent(adjustAnimated, 2)}
              </span>
              <span className="mt-0.5 block truncate text-[11px] leading-tight text-ink-500">Medicare Part B</span>
            </div>
          </div>

          {/* 4-category ruler bar */}
          <div className="mt-2">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px]">
              <span className="font-semibold text-ink-700">Score breakdown</span>
              <span
                className="font-mono text-[11px] text-ink-600 tabular-nums"
                title={
                  score.piReweighted
                    ? 'Small-practice automatic reweighting: PI shifted to Quality (40%) and IA (30%)'
                    : score.weightsNormalized
                      ? 'Weights adjusted to total 100%'
                      : undefined
                }
              >
                {cats.quality.weight} / {cats.pi.weight} / {cats.ia.weight} / {cats.cost.weight}%
                {score.piReweighted ? (
                  <span className="ml-1.5 font-sans text-[11px] font-medium text-clinical-700">
                    · PI reweighted
                  </span>
                ) : null}
              </span>
            </div>
            <div
              className="relative flex h-2 w-full overflow-hidden rounded-[3px] bg-ink-100"
              role="img"
              aria-label={`Stacked contribution: Quality ${fmtNumber(cats.quality.weightedPoints, 1)}, PI ${fmtNumber(cats.pi.weightedPoints, 1)}, IA ${fmtNumber(cats.ia.weightedPoints, 1)}, Cost ${fmtNumber(cats.cost.weightedPoints, 1)}`}
            >
              {stackedSegments
                .filter((seg) => seg.extent > 0)
                .map((seg) => (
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
              {/* Threshold marker */}
              <div
                className="pointer-events-none absolute inset-y-0 w-[2px] -translate-x-1/2 bg-ink-900"
                style={{ left: `${Math.max(0, Math.min(100, threshold))}%` }}
                aria-hidden="true"
              />
            </div>
            <div className="relative mt-1.5 h-4 w-full text-[11px] font-medium leading-none text-ink-500 tabular-nums" aria-hidden="true">
              {RULER_TICKS.map((tick) => {
                const isThresholdTick = tick === 75
                const translateClass =
                  tick === 0 ? '' : tick === 100 ? '-translate-x-full' : '-translate-x-1/2'
                return (
                  <span
                    key={tick}
                    className={`absolute top-0 font-mono ${translateClass} ${
                      isThresholdTick ? 'font-bold text-ink-900' : ''
                    }`}
                    style={{ left: `${tick}%` }}
                  >
                    {tick}
                  </span>
                )
              })}
              {RULER_TICKS.map((tick) => (
                <span
                  key={`mark-${tick}`}
                  className={`absolute top-0 h-1 w-px ${
                    tick === 75 ? 'bg-ink-900' : 'bg-ink-300'
                  }`}
                  style={{ left: `${tick}%` }}
                />
              ))}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] tabular-nums">
              {segmentData.map((seg) => {
                const zeroWeight = seg.weight === 0
                return (
                  <span
                    key={seg.key}
                    className={`inline-flex items-center gap-1 ${zeroWeight ? 'opacity-55' : ''}`}
                    title={
                      zeroWeight && seg.key === 'pi' && score.piReweighted
                        ? 'Reweighted to 0% (small practice without PI data)'
                        : undefined
                    }
                  >
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-[2px]"
                      style={{ backgroundColor: seg.color }}
                      aria-hidden="true"
                    />
                    <span className="font-medium text-ink-600">{seg.label}</span>
                    <span className="font-mono font-semibold text-ink-900">
                      {fmtNumber(seg.weighted, 1)}
                    </span>
                  </span>
                )
              })}
            </div>
          </div>
        </div>
      </div>
      <details className="mt-2 border-t border-rule-soft pt-2">
        <summary className="cursor-pointer text-[11px] font-semibold text-clinical-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-clinical-500">
          View category scores
        </summary>
        <div className="mt-2">
          <CategoryChart score={score} />
        </div>
      </details>
    </section>
  )
}
