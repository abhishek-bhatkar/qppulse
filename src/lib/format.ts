import type { PercentileMap } from '../core/types'

export function fmtNumber(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '—'
  return value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

export function fmtComposite(value: number): string {
  return fmtNumber(value, value !== 75 && Math.abs(value - 75) < 0.05 ? 4 : 1)
}

export function fmtGap(value: number): string {
  return fmtNumber(Math.abs(value), value !== 0 && Math.abs(value) < 0.05 ? 4 : 1)
}

export function fmtPoints(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return (Math.round(value * 10) / 10).toFixed(1)
}

/** Typographic minus for display text. Exports and inputs keep ASCII "-". */
const MINUS = '\u2212'

export function fmtRate(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—'
  return `${value.toFixed(1)}%`
}

export function fmtSignedPoints(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '—'
  if (value > 0) return `+${value.toFixed(digits)}`
  if (value < 0) return `${MINUS}${Math.abs(value).toFixed(digits)}`
  return value.toFixed(digits)
}

export function fmtSignedPercent(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—'
  if (value > 0) return `+${value.toFixed(digits)}%`
  if (value < 0) return `${MINUS}${Math.abs(value).toFixed(digits)}%`
  return `${value.toFixed(digits)}%`
}

export function fmtUsd(value: number, options: { cents?: boolean } = {}): string {
  if (!Number.isFinite(value)) return '—'
  return value.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: options.cents ? 2 : 0,
    maximumFractionDigits: options.cents ? 2 : 0,
  })
}

export function fmtSignedUsd(value: number): string {
  if (!Number.isFinite(value)) return '—'
  const abs = Math.abs(value)
  const formatted = fmtUsd(abs)
  if (value > 0) return `+${formatted}`
  if (value < 0) return `−${formatted}`
  return formatted
}

export function fmtBytes(chars: number): string {
  if (!Number.isFinite(chars)) return '—'
  if (chars < 1024) return `${chars} B`
  return `${(chars / 1024).toFixed(1)} KB`
}

export function fmtDateTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function percentileNum(percentiles: PercentileMap, key: number): number | null {
  const v = percentiles[String(key)]
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

export interface DecileBadge {
  label: string
  /** Plain percentile range for the tooltip. */
  range: string
}

export function decileBadge(
  ratePercent: number | null,
  percentiles: PercentileMap | null,
  isInverse: boolean,
): DecileBadge | null {
  if (ratePercent === null || !percentiles) return null
  const p10 = percentileNum(percentiles, 10)
  const p90 = percentileNum(percentiles, 90)
  if (p10 === null || p90 === null) return null

  const ordinal = (n: number) => {
    const mod10 = n % 10
    const mod100 = n % 100
    if (mod10 === 1 && mod100 !== 11) return `${n}st`
    if (mod10 === 2 && mod100 !== 12) return `${n}nd`
    if (mod10 === 3 && mod100 !== 13) return `${n}rd`
    return `${n}th`
  }
  const band = (lo: number, hi: number) => `${ordinal(lo)}–${ordinal(hi)} percentile`

  if (!isInverse) {
    if (ratePercent >= p90) return { label: 'Decile 10', range: '90th percentile and above' }
    const p1 = percentileNum(percentiles, 1) ?? 0
    if (ratePercent < p1) return { label: 'Decile 1', range: 'below 1st percentile' }
    if (ratePercent < p10) return { label: 'Decile 1', range: band(1, 10) }
    for (let k = 20; k <= 90; k += 10) {
      const lo = percentileNum(percentiles, k - 10)
      const hi = percentileNum(percentiles, k)
      if (lo !== null && hi !== null && ratePercent >= lo && ratePercent < hi) {
        return { label: `Decile ${k / 10}`, range: band(k - 10, k) }
      }
    }
    return null
  }

  const p99 = percentileNum(percentiles, 99) ?? 100
  if (ratePercent <= p10) return { label: 'Decile 10', range: '10th percentile and below' }
  if (ratePercent > p99) return { label: 'Decile 1', range: 'above 99th percentile' }
  if (ratePercent > p90) return { label: 'Decile 1', range: band(90, 99) }
  for (let d = 2; d <= 9; d += 1) {
    const hiKey = 100 - (d - 1) * 10
    const loKey = 100 - d * 10
    const hi = percentileNum(percentiles, hiKey)
    const lo = percentileNum(percentiles, loKey)
    if (hi !== null && lo !== null && ratePercent <= hi && ratePercent > lo) {
      return { label: `Decile ${d}`, range: band(loKey, hiKey) }
    }
  }
  return null
}
