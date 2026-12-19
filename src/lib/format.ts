import type { PercentileMap } from '../core/types'

export function fmtNumber(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '—'
  return value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

export function fmtComposite(value: number): string {
  return fmtNumber(value, 1)
}

export function fmtPoints(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return (Math.round(value * 10) / 10).toFixed(1)
}

export function fmtRate(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—'
  return `${value.toFixed(2)}%`
}

export function fmtSignedPoints(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '—'
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toFixed(digits)}`
}

export function fmtSignedPercent(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '—'
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toFixed(digits)}%`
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

export function decileBadgeLabel(
  ratePercent: number | null,
  percentiles: PercentileMap | null,
  isInverse: boolean,
): string | null {
  if (ratePercent === null || !percentiles) return null
  const p10 = percentileNum(percentiles, 10)
  const p90 = percentileNum(percentiles, 90)
  if (p10 === null || p90 === null) return null

  if (!isInverse) {
    if (ratePercent >= p90) return '≥ p90 · D10'
    const p1 = percentileNum(percentiles, 1) ?? 0
    if (ratePercent < p1) return '< p1 · floor'
    if (ratePercent < p10) return 'p1–p10 · D1'
    for (let k = 20; k <= 90; k += 10) {
      const lo = percentileNum(percentiles, k - 10)
      const hi = percentileNum(percentiles, k)
      if (lo !== null && hi !== null && ratePercent >= lo && ratePercent < hi) {
        return `p${k - 10}–p${k} · D${k / 10}`
      }
    }
    return null
  }

  const p99 = percentileNum(percentiles, 99) ?? 100
  if (ratePercent <= p10) return '≤ p10 · D10'
  if (ratePercent > p99) return '> p99 · floor'
  if (ratePercent > p90) return 'p90–p99 · D1'
  for (let d = 2; d <= 9; d += 1) {
    const hiKey = 100 - (d - 1) * 10
    const loKey = 100 - d * 10
    const hi = percentileNum(percentiles, hiKey)
    const lo = percentileNum(percentiles, loKey)
    if (hi !== null && lo !== null && ratePercent <= hi && ratePercent > lo) {
      return `p${loKey}–p${hiKey} · D${d}`
    }
  }
  return null
}
