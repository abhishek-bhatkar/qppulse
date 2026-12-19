import { CircleDollarSign } from 'lucide-react'
import type { ScoreResult } from '../core/types'
import { fmtSignedPercent, fmtSignedUsd, fmtUsd } from '../lib/format'

interface RevenueEstimatorProps {
  score: ScoreResult
  partBRevenue: number
  onPartBRevenueChange: (value: number) => void
}

const PRESETS = [100_000, 500_000, 1_000_000]

export function RevenueEstimator({ score, partBRevenue, onPartBRevenueChange }: RevenueEstimatorProps) {
  const adjustment = score.paymentAdjustmentPercent
  const annualImpact = (partBRevenue * adjustment) / 100
  const clamped = Math.max(-9, Math.min(9, adjustment))
  const zeroPosition = 50
  const position = 50 + (clamped / 9) * 50
  const barLeft = Math.min(zeroPosition, position)
  const barWidth = Math.abs(position - zeroPosition)
  const positive = adjustment >= 0

  return (
    <section className="card p-5" aria-labelledby="revenue-heading">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="eyebrow flex items-center gap-1.5">
            <CircleDollarSign className="h-3.5 w-3.5" aria-hidden="true" />
            Part B revenue impact estimator
          </p>
          <h2 id="revenue-heading" className="mt-1 text-[15px] font-semibold tracking-[-0.01em] text-ink-950">
            What the adjustment means in dollars
          </h2>
        </div>
        <span className="meta-pill shrink-0">illustrative</span>
      </div>

      <div className="mt-3.5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] sm:items-end">
        <div>
          <label htmlFor="part-b-revenue" className="text-[11.5px] font-semibold text-ink-700">
            Annual Medicare Part B payments subject to MIPS
          </label>
          <div className="relative mt-1.5">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-ink-500">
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
              className="input-field pl-7 font-mono text-[13px] font-semibold"
            />
          </div>
          <div className="mt-2 flex gap-1.5">
            {PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onPartBRevenueChange(preset)}
                className={`rounded-md border px-2 py-1 text-[10.5px] font-semibold transition-colors ${
                  partBRevenue === preset
                    ? 'border-ink-800 bg-ink-900 text-white'
                    : 'border-ink-200 bg-white text-ink-600 hover:border-ink-300 hover:text-ink-900'
                }`}
              >
                {fmtUsd(preset)}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-ink-200/80 bg-ink-50/70 px-3.5 py-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-500">Payment adjustment</span>
            <span className={`font-mono text-[15px] font-bold ${positive ? 'text-care-700' : 'text-alert-700'}`}>
              {fmtSignedPercent(adjustment, 3)}
            </span>
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-500">Est. annual impact</span>
            <span className={`font-mono text-[19px] font-bold tracking-[-0.02em] ${positive ? 'text-care-700' : 'text-alert-700'}`}>
              {fmtSignedUsd(annualImpact)}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] leading-snug text-ink-500">
            On {fmtUsd(partBRevenue)} · {positive ? `positive adjustment above ${score.threshold.toFixed(1)}` : `negative adjustment below ${score.threshold.toFixed(1)}`}
          </p>
        </div>
      </div>

      <div className="mt-3.5">
        <div className="relative h-2 rounded-full bg-ink-100" aria-hidden="true">
          <div className="absolute left-1/2 top-[-3px] h-3.5 w-px -translate-x-1/2 bg-ink-300" />
          {barWidth > 0.2 ? (
            <div
              className={`absolute top-0 h-2 rounded-full ${positive ? 'bg-care-500' : 'bg-alert-500'}`}
              style={{ left: `${barLeft}%`, width: `${barWidth}%` }}
            />
          ) : null}
        </div>
        <div className="mt-1 flex justify-between font-mono text-[10px] text-ink-500">
          <span>−9% cap</span>
          <span className="font-sans font-semibold text-ink-700">0% at {score.threshold.toFixed(1)}</span>
          <span>+9% cap</span>
        </div>
      </div>

      <p className="mt-3 text-[11px] leading-relaxed text-ink-500">
        Illustrative only: applies the estimated MIPS payment adjustment percentage to your entered amount. Actual payment
        adjustments depend on CMS rules, budget neutrality, and which payments are subject to MIPS. Not financial advice.
      </p>
    </section>
  )
}
