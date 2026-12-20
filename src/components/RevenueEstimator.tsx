import { useState } from 'react'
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
  { value: 100_000, label: '100K' },
  { value: 500_000, label: '500K' },
  { value: 1_000_000, label: '1M' },
]

function formatRevenue(value: number): string {
  if (!Number.isFinite(value)) return ''
  return Math.max(0, Math.round(value)).toLocaleString('en-US')
}

function parseRevenue(raw: string): number | null {
  const digits = raw.replace(/[^\d]/g, '')
  if (!digits) return null
  const value = Number(digits)
  return Number.isFinite(value) ? value : null
}

export function RevenueEstimator({ score, partBRevenue, onPartBRevenueChange }: RevenueEstimatorProps) {
  const [revenueDraft, setRevenueDraft] = useState<string | null>(null)
  const revenueInputValue = revenueDraft ?? formatRevenue(partBRevenue)

  const handleRevenueChange = (raw: string) => {
    const sanitized = raw.replace(/[^\d,]/g, '')
    setRevenueDraft(sanitized)
    const parsed = parseRevenue(sanitized)
    if (parsed !== null) onPartBRevenueChange(parsed)
  }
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
      className="card stage-in min-w-0 p-2.5 sm:px-3 sm:py-2.5"
      style={{ animationDelay: '120ms' }}
      aria-labelledby="revenue-heading"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <h2 id="revenue-heading" className="card-title">
          <CircleDollarSign className="h-3.5 w-3.5 text-ink-500" aria-hidden="true" />
          Medicare payment impact
        </h2>
        <div className="no-print flex items-center gap-1">
          {PRESETS.map((preset) => {
            const active = partBRevenue === preset.value
            return (
              <button
                key={preset.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setRevenueDraft(null)
                  onPartBRevenueChange(preset.value)
                }}
                className={`inline-flex min-h-8 items-center justify-center rounded-full px-2.5 text-[11px] font-semibold leading-none transition-colors tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 focus-visible:ring-offset-2 sm:min-h-6 ${
                  active
                    ? 'bg-clinical-700 text-white'
                    : 'bg-ink-100/70 text-ink-600 hover:bg-ink-200/70 hover:text-ink-900'
                }`}
              >
                {preset.label}
              </button>
            )
          })}
        </div>
      </div>

      <div className="mt-1 grid grid-cols-1 items-end gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,1fr)_162px]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
            <p
              className={`status-transition font-mono text-[22px] font-bold leading-none tracking-[-0.03em] tabular-nums ${
                positive ? 'text-care-700' : 'text-alert-700'
              }`}
            >
              {fmtSignedUsd(animatedImpact)}
            </p>
            <span
              className={`status-transition font-mono text-[11px] font-bold tabular-nums ${
                positive ? 'text-care-700' : 'text-alert-700'
              }`}
            >
              {fmtSignedPercent(adjustment, 2)}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] leading-none text-ink-500">
            Annual impact on {fmtUsd(partBRevenue)}
          </p>
        </div>

        <div className="no-print min-w-0">
          <label
            htmlFor="part-b-revenue"
            className="block text-[11px] font-medium leading-none text-ink-500"
          >
            Annual Part B revenue
          </label>
          <div className="relative mt-0.5 min-w-0">
            <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[11.5px] font-semibold text-ink-500">
              $
            </span>
            <input
              id="part-b-revenue"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={revenueInputValue}
              onChange={(event) => handleRevenueChange(event.target.value)}
              onBlur={() => setRevenueDraft(null)}
              className="input-field h-8 pl-5 font-mono text-[11.5px] font-semibold tabular-nums sm:h-6"
            />
          </div>
        </div>
      </div>

      <div className="mt-1">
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
        <div className="mt-0.5 flex justify-between font-mono text-[11px] leading-none text-ink-500 tabular-nums">
          <span>−9%</span>
          <span className="font-sans font-medium text-ink-600">0% at {score.threshold.toFixed(1)}</span>
          <span>+9%</span>
        </div>
      </div>

      <p className="mt-0.5 text-pretty text-[11px] leading-snug text-ink-500">
        Estimate only. Actual CMS payment depends on final rules.
      </p>
    </section>
  )
}
