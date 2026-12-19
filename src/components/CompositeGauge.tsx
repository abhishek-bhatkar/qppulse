import { fmtComposite } from '../lib/format'

interface CompositeGaugeProps {
  score: number
  baselineScore?: number
  threshold: number
  aboveThreshold: boolean
}

const WIDTH = 320
const HEIGHT = 182
const CX = 160
const CY = 148
const R = 104

function polar(t: number, radius = R) {
  const angle = Math.PI * (1 - t)
  return {
    x: CX + radius * Math.cos(angle),
    y: CY - radius * Math.sin(angle),
  }
}

function arcPath(from: number, to: number, radius = R): string {
  const p1 = polar(from, radius)
  const p2 = polar(to, radius)
  // The gauge spans 180°, so every sub-arc is ≤ 180° and always takes the minor arc.
  const sweep = to >= from ? 1 : 0
  return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${radius} ${radius} 0 0 ${sweep} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`
}

export function CompositeGauge({ score, baselineScore, threshold, aboveThreshold }: CompositeGaugeProps) {
  const safeScore = Math.max(0, Math.min(100, score))
  const thresholdT = Math.max(0, Math.min(1, threshold / 100))
  const tickInner = polar(thresholdT, R - 13)
  const tickOuter = polar(thresholdT, R + 12)
  const start = polar(0, R)
  const end = polar(1, R)
  const fullArc = arcPath(0, 1)

  const showBaselineTick =
    typeof baselineScore === 'number' && Math.abs(safeScore - baselineScore) > 0.05
  const baselineT = showBaselineTick ? Math.max(0, Math.min(1, baselineScore / 100)) : 0
  const baseOuter = polar(baselineT, R + 10)
  const baseInner = polar(baselineT, R - 10)

  const arcColor = aboveThreshold ? '#059669' : safeScore >= 60 ? '#D97706' : '#DC2626'
  const pillFill = aboveThreshold ? '#ECFDF5' : '#FEF2F2'
  const pillStroke = aboveThreshold ? '#A7F3D0' : '#FECACA'
  const pillText = aboveThreshold ? '#065F46' : '#991B1B'

  return (
    <div className="mx-auto w-full max-w-[320px]">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`Composite score ${fmtComposite(safeScore)} out of 100 against a ${threshold.toFixed(1)} Medicare threshold. Status: ${aboveThreshold ? 'SAFE' : 'AT RISK'}.`}
        className="h-auto w-full overflow-visible"
      >
        {/* Base track */}
        <path d={fullArc} fill="none" stroke="#E2E8F0" strokeWidth="14" strokeLinecap="round" />

        {/* Subtle risk band below threshold */}
        <path
          d={arcPath(0, thresholdT)}
          fill="none"
          stroke="#FEE2E2"
          strokeWidth="14"
          strokeLinecap="round"
          opacity="0.7"
        />

        {/* Animated progress arc using pathLength=100 */}
        <path
          d={fullArc}
          pathLength={100}
          fill="none"
          stroke={arcColor}
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={`${safeScore} 100`}
          strokeOpacity={safeScore > 0.1 ? 1 : 0}
          className="gauge-arc"
        />

        {/* Baseline ghost tick when simulated */}
        {showBaselineTick ? (
          <line
            x1={baseInner.x}
            y1={baseInner.y}
            x2={baseOuter.x}
            y2={baseOuter.y}
            stroke="#64748B"
            strokeWidth="2"
            strokeDasharray="2 2"
            strokeLinecap="round"
            opacity="0.8"
          />
        ) : null}

        {/* 75.0 Threshold tick */}
        <line
          x1={tickInner.x}
          y1={tickInner.y}
          x2={tickOuter.x}
          y2={tickOuter.y}
          stroke="#0F172A"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <circle cx={tickOuter.x} cy={tickOuter.y} r="2.6" fill="#0F172A" />

        {/* Threshold callout label */}
        <text
          x={tickOuter.x + 7}
          y={tickOuter.y - 3}
          textAnchor="start"
          fontSize="11"
          fontWeight="700"
          fill="#0F172A"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {threshold.toFixed(1)}
        </text>
        <text
          x={tickOuter.x + 7}
          y={tickOuter.y + 8.5}
          textAnchor="start"
          fontSize="9.5"
          fontWeight="600"
          fill="#64748B"
        >
          Threshold
        </text>

        {/* Scale anchors */}
        <text
          x={start.x}
          y={start.y + 20}
          textAnchor="middle"
          fontSize="10.5"
          fontWeight="600"
          fill="#64748B"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          0
        </text>
        <text
          x={end.x}
          y={end.y + 20}
          textAnchor="middle"
          fontSize="10.5"
          fontWeight="600"
          fill="#64748B"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          100
        </text>

        {/* Center score */}
        <text
          x={CX}
          y={CY - 34}
          textAnchor="middle"
          fontSize="48"
          fontWeight="700"
          letterSpacing="-1.6"
          fill="#0F172A"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {fmtComposite(safeScore)}
        </text>
        <text
          x={CX}
          y={CY - 15}
          textAnchor="middle"
          fontSize="10"
          fontWeight="600"
          letterSpacing="1.1"
          fill="#64748B"
        >
          COMPOSITE / 100
        </text>

        {/* Status badge pill */}
        <rect
          x={CX - 46}
          y={CY - 2}
          width="92"
          height="22"
          rx="11"
          fill={pillFill}
          stroke={pillStroke}
          strokeWidth="1"
          className="status-transition"
        />
        <text
          x={CX}
          y={CY + 12.5}
          textAnchor="middle"
          fontSize="10.5"
          fontWeight="700"
          letterSpacing="0.8"
          fill={pillText}
          className="status-transition"
        >
          {aboveThreshold ? 'SAFE' : 'AT RISK'}
        </text>
      </svg>

      <div className="flex items-center justify-center gap-4 text-[10.5px] font-medium text-ink-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-alert-200 ring-1 ring-alert-300" aria-hidden="true" />
          &lt; {threshold.toFixed(1)} penalty zone
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-care-600" aria-hidden="true" />
          &ge; {threshold.toFixed(1)} safe
        </span>
        {showBaselineTick && typeof baselineScore === 'number' ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-0 border-l-2 border-dashed border-ink-500" aria-hidden="true" />
            baseline {fmtComposite(baselineScore)}
          </span>
        ) : null}
      </div>
    </div>
  )
}
