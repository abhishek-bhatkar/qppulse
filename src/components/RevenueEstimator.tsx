import { CircleDollarSign } from 'lucide-react'
import type { ScoreResult } from '../core/types'
import { fmtSignedPercent, fmtSignedUsd, fmtUsd } from '../lib/format'
import { useAnimatedNumber } from '../lib/useAnimatedNumber'

interface RevenueEstimatorProps {
  score: ScoreResult
  partBRevenue: number
  onPartBRevenueChange: (value: number) => void
}

const PRESETS = [
  { value: 100_000, label: '$100K' },
  { value: 500_000, label: '$500K' },
  { value: 1_000_000, label: '$1M' },
]

export function RevenueEstimator({ score, partBRevenue, onPartBRevenueChange }: RevenueEstimatorProps) {
  const adjustment = score.paymentAdjustmentPercent
  const annualImpact = (partBRevenue * adjustment) / 100
  const animatedImpact = useAnimatedNumber(annualImpact)
  const clamped = Math.max(-9, Math.min(9, adjustment))
  const position = 50 + (clamped / 9) * 50
  const barWidth = Math.abs(position - 50)
  const barScale = Math.min(1, barWidth / 50)
  const positive = adjustment >= 0

  return (
    <section
      className="card stage-in min-w-0 p-4 sm:p-5"
      style={{ animationDelay: '120ms' }}
      aria-labelledby="revenue-heading"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="revenue-heading" className="card-title">
          <CircleDollarSign className="h-3.5 w-3.5 text-ink-500" aria-hidden="true" />
          Medicare Part B Impact
        </h2>
        <span
          className={`status-transition font-mono text-[12px] font-bold tabular-nums ${
            positive ? 'text-care-700' : 'text-alert-700'
          }`}
        >
          {fmtSignedPercent(adjustment, 3)}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <p
            className={`status-transition font-mono text-[26px] font-bold leading-none tracking-[-0.03em] tabular-nums ${
              positive ? 'text-care-700' : 'text-alert-700'
            }`}
          >
            {fmtSignedUsd(animatedImpact)}
          </p>
          <p className="mt-1.5 text-[11px] text-ink-500">
            est. annual impact on {fmtUsd(partBRevenue)}
          </p>
        </div>

        <div className="flex items-center gap-1">
          {PRESETS.map((preset) => {
            const active = partBRevenue === preset.value
            return (
              <button
                key={preset.value}
                type="button"
                aria-pressed={active}
                onClick={() => onPartBRevenueChange(preset.value)}
                className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold transition-colors tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 focus-visible:ring-offset-2 ${
                  active
                    ? 'border-clinical-700 bg-clinical-700 text-white'
                    : 'border-rule bg-white text-ink-600 hover:border-ink-300 hover:text-ink-900'
                }`}
              >
                {preset.label}
              </button>
            )
          })}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <label htmlFor="part-b-revenue" className="sr-only">
          Annual Medicare Part B payments subject to MIPS
        </label>
        <div className="relative min-w-0 flex-1">
          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[12px] font-semibold text-ink-500">
            $
          </span>
          <input
            id="part-b-revenue"
            type="number"
            inputMode="numeric"
            min={0}
            step={1000}
            value={partBRevenue}
            onChange={(event) => onPartBRevenueChange(Math.max(0, Number(event.target.value) || 0))}
            className="input-field pl-6 font-mono text-[12px] font-semibold tabular-nums"
          />
        </div>
        <span className="shrink-0 text-[10.5px] font-medium text-ink-500">Part B / yr</span>
      </div>

      <div className="mt-3.5">
        <div className="relative h-1.5 rounded-full bg-ink-100" aria-hidden="true">
          <div className="absolute left-1/2 top-[-2px] h-2.5 w-px -translate-x-1/2 bg-ink-400" />
          {barWidth > 0.2 ? (
            positive ? (
              <div className="absolute left-1/2 top-0 h-1.5 w-1/2 overflow-hidden">
                <div
                  className="bar-segment h-full w-full origin-left rounded-r-full bg-care-600"
                  style={{ transform: `scaleX(${barScale})` }}
                />
              </div>
            ) : (
              <div className="absolute left-0 top-0 h-1.5 w-1/2 overflow-hidden">
                <div
                  className="bar-segment h-full w-full origin-right rounded-l-full bg-alert-500"
                  style={{ transform: `scaleX(${barScale})` }}
                />
              </div>
            )
          ) : null}
        </div>
        <div className="mt-1.5 flex justify-between font-mono text-[9.5px] text-ink-500 tabular-nums">
          <span>−9%</span>
          <span className="font-sans font-medium text-ink-600">0% at {score.threshold.toFixed(1)}</span>
          <span>+9%</span>
        </div>
      </div>

      <p className="mt-2 text-pretty text-[10.5px] leading-snug text-ink-500">
        Illustrative estimate only — actual CMS adjustments depend on budget neutrality and eligibility rules.
      </p>
    </section>
  )
}
