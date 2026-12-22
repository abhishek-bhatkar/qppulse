import { useState } from 'react'
import { CircleDollarSign } from 'lucide-react'
import type { ScoreResult } from '../core/types'
import { fmtSignedPercent, fmtSignedUsd, fmtUsd } from '../lib/format'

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
  if (adjustment === null) {
    return (
      <section className="p-2.5 sm:px-3 sm:py-2.5" aria-labelledby="revenue-heading">
        <h2 id="revenue-heading" className="card-title">2028 Medicare payment scenario</h2>
        <p className="mt-1 text-sm">Above threshold. CMS determines the positive adjustment through budget-neutral scaling.</p>
        <p className="mt-1 text-xs text-ink-600">Eligibility and the amount cannot be determined from this file.</p>
      </section>
    )
  }
  const annualImpact = (partBRevenue * adjustment) / 100
  const positive = adjustment === 0

  return (
    <section
      className="stage-in min-w-0 p-2.5 sm:px-3 sm:py-2.5"
      style={{ animationDelay: '120ms' }}
      aria-labelledby="revenue-heading"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <h2 id="revenue-heading" className="card-title">
          <CircleDollarSign className="h-3.5 w-3.5 text-ink-500" aria-hidden="true" />
          2028 Medicare payment scenario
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
              {fmtSignedUsd(annualImpact)}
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
            Covered Part B services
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

      <p className="mt-0.5 text-pretty text-[11px] leading-snug text-ink-500">
        Hypothetical impact on covered professional services. Eligibility is unverified.
      </p>
    </section>
  )
}
