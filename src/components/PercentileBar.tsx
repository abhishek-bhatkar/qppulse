import type { PercentileMap } from '../core/types'

interface PercentileBarProps {
  percentiles: PercentileMap
  currentRate: number | null
  baselineRate: number | null
  isInverse: boolean
  isCapped?: boolean
  /** Slim bar without top margin (for table cells). */
  compact?: boolean
  /** Hide the 10th / Median / 90th legend (compact table cells show a decile label instead). */
  hideLegend?: boolean
}

const DECILE_KEYS = [10, 20, 30, 40, 50, 60, 70, 80, 90] as const

function val(percentiles: PercentileMap, key: number): number | null {
  const v = percentiles[String(key)]
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

function fmtShortPct(n: number): string {
  if (!Number.isFinite(n)) return '—'
  if (n > 0 && n < 10) return `${n.toFixed(1)}%`
  return `${Math.round(n)}%`
}

export function PercentileBar({
  percentiles,
  currentRate,
  baselineRate,
  isInverse,
  isCapped = false,
  compact = false,
  hideLegend = false,
}: PercentileBarProps) {
  const p1 = val(percentiles, 1) ?? 0
  const p10 = val(percentiles, 10)
  const p50 = val(percentiles, 50)
  const p90 = val(percentiles, 90)
  const p99 = val(percentiles, 99) ?? 100

  if (p10 === null || p90 === null) return null

  const safeCurrentRate = currentRate !== null && Number.isFinite(currentRate) ? currentRate : null
  const safeBaselineRate = baselineRate !== null && Number.isFinite(baselineRate) ? baselineRate : null

  const anchors: number[] = [p1, p10, p90, p99]
  if (p50 !== null) anchors.push(p50)
  if (safeCurrentRate !== null) anchors.push(safeCurrentRate)
  if (safeBaselineRate !== null) anchors.push(safeBaselineRate)

  const rawMin = Math.min(...anchors)
  const rawMax = Math.max(...anchors)
  const span = Math.max(4, rawMax - rawMin)
  const pad = span * 0.06
  const minDom = rawMin - pad <= 4 ? 0 : Math.floor(rawMin - pad)
  const maxDom = rawMax + pad >= 96 ? 100 : Math.ceil(rawMax + pad)
  const domSpan = Math.max(1, maxDom - minDom)

  const toPct = (v: number) => Math.max(0, Math.min(100, ((v - minDom) / domSpan) * 100))

  const hasDelta =
    safeCurrentRate !== null &&
    safeBaselineRate !== null &&
    Math.abs(safeCurrentRate - safeBaselineRate) > 0.005

  const curPos = safeCurrentRate !== null ? toPct(safeCurrentRate) : null
  const basePos = safeBaselineRate !== null ? toPct(safeBaselineRate) : null

  const d10Left = isInverse ? 0 : toPct(p90)
  const d10Width = isInverse ? toPct(p10) : 100 - toPct(p90)
  const floorLeft = isInverse ? toPct(p99) : 0
  const floorWidth = isInverse ? 100 - toPct(p99) : toPct(p1)
  const bandLeft = isInverse ? toPct(p10) : toPct(p1)
  const bandWidth = isInverse ? toPct(p99) - toPct(p10) : toPct(p90) - toPct(p1)

  const inTopDecile =
    safeCurrentRate !== null && (isInverse ? safeCurrentRate <= p10 : safeCurrentRate >= p90)
  const inFloor =
    safeCurrentRate !== null && (isInverse ? safeCurrentRate > p99 : safeCurrentRate < p1)

  const markerColor = inTopDecile
    ? isCapped
      ? '#B36B00'
      : '#0A7A58'
    : inFloor
      ? '#C43D2C'
      : '#0A4650'

  return (
    <div className={compact ? 'min-w-0' : 'mt-2.5 min-w-0'}>
      <div
        className="relative -mx-2 h-5 overflow-hidden px-2"
        role="img"
        aria-label={`Benchmark range ${fmtShortPct(minDom)} to ${fmtShortPct(maxDom)}. 10th percentile ${fmtShortPct(p10)}, median ${p50 !== null ? fmtShortPct(p50) : 'not available'}, 90th percentile ${fmtShortPct(p90)}. Current rate ${safeCurrentRate !== null ? `${safeCurrentRate.toFixed(2)}%` : 'unavailable'}.`}
        title={`Scale view: ${minDom}–${maxDom}%`}
      >
        <div className="relative h-full w-full">
          {/* Track base */}
          <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 overflow-hidden rounded-full bg-ink-100 ring-1 ring-inset ring-rule">
            {/* Floor zone */}
            {floorWidth > 0.3 ? (
              <div
                className="absolute inset-y-0 bg-alert-100"
                style={{ left: `${floorLeft}%`, width: `${floorWidth}%` }}
              />
            ) : null}
            {/* Deciles 2..9 span */}
            {bandWidth > 0.3 ? (
              <div
                className="absolute inset-y-0 bg-clinical-50"
                style={{ left: `${bandLeft}%`, width: `${bandWidth}%` }}
              />
            ) : null}
            {/* Decile 10 zone */}
            {d10Width > 0.3 ? (
              <div
                className={`absolute inset-y-0 ${isCapped ? 'bg-amber-100' : 'bg-care-100'}`}
                style={{ left: `${d10Left}%`, width: `${d10Width}%` }}
              />
            ) : null}
          </div>

          {/* Decile ticks (p10..p90) */}
          {DECILE_KEYS.map((key) => {
            const anchor = val(percentiles, key)
            if (anchor === null) return null
            const x = toPct(anchor)
            const major = key === 10 || key === 50 || key === 90
            return (
              <span
                key={key}
                className={`pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                  major ? 'h-3.5 w-[1.5px] bg-ink-500/70' : 'h-2 w-px bg-ink-400/50'
                }`}
                style={{ left: `${x}%` }}
                aria-hidden="true"
              />
            )
          })}

          {/* Simulated delta connector */}
          {hasDelta && curPos !== null && basePos !== null ? (
            <div
              className="pointer-events-none absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-care-600/70"
              style={{
                left: `${Math.min(curPos, basePos)}%`,
                width: `${Math.abs(curPos - basePos)}%`,
              }}
              aria-hidden="true"
            />
          ) : null}

          {/* Baseline ghost marker */}
          {hasDelta && basePos !== null && safeBaselineRate !== null ? (
            <span
              className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink-500 bg-white"
              style={{ left: `${basePos}%` }}
              title={`Baseline: ${safeBaselineRate.toFixed(2)}%`}
              aria-hidden="true"
            />
          ) : null}

          {/* Current rate marker */}
          {curPos !== null && safeCurrentRate !== null ? (
            <span
              className="pointer-events-none absolute inset-0 transition-transform duration-150 ease-out"
              style={{ transform: `translateX(${curPos}%)` }}
              aria-hidden="true"
            >
              <span
                className="pointer-events-auto absolute left-0 top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white ring-1 ring-ink-900/25"
                style={{ backgroundColor: markerColor }}
                title={`Current: ${safeCurrentRate.toFixed(2)}%`}
              />
            </span>
          ) : null}
        </div>
      </div>

      {/* Clean non-overlapping benchmark legend */}
      {hideLegend ? null : (
      <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] text-ink-500 tabular-nums">
        <div className="flex flex-wrap items-center gap-x-2">
          <span>
            <span className="font-semibold text-ink-600">10th</span> {fmtShortPct(p10)}
          </span>
          {p50 !== null ? (
            <span>
              <span className="font-semibold text-ink-600">Median</span> {fmtShortPct(p50)}
            </span>
          ) : null}
          <span>
            <span className="font-semibold text-ink-600">90th</span> {fmtShortPct(p90)}
          </span>
        </div>
        <span className="text-[9.5px] font-medium text-ink-500">
          {isInverse ? 'lower is better' : 'higher is better'}
        </span>
      </div>
      )}
    </div>
  )
}
