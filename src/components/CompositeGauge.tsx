import { useEffect, useRef, useState } from 'react'
import { fmtComposite, fmtNumber } from '../lib/format'
import { useAnimatedNumber } from '../lib/useAnimatedNumber'

interface CompositeGaugeProps {
  score: number
  baselineScore?: number
  threshold: number
  aboveThreshold: boolean
}

const WIDTH = 340
const HEIGHT = 206
const CX = 170
const CY = 164
const R = 112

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

const DEGREE_TICKS = Array.from({ length: 21 }, (_, index) => index)

export function CompositeGauge({ score, baselineScore, threshold, aboveThreshold }: CompositeGaugeProps) {
  const safeScore = Math.max(0, Math.min(100, score))
  const animatedScore = Math.max(0, Math.min(100, useAnimatedNumber(safeScore)))
  const thresholdT = Math.max(0, Math.min(1, threshold / 100))

  const [rippleKey, setRippleKey] = useState(0)
  const wasAboveRef = useRef(aboveThreshold)
  useEffect(() => {
    const wasAbove = wasAboveRef.current
    wasAboveRef.current = aboveThreshold
    if (!wasAbove && aboveThreshold) setRippleKey((key) => key + 1)
  }, [aboveThreshold])

  const baseline = typeof baselineScore === 'number' ? baselineScore : null
  const hasSimulation = baseline !== null && Math.abs(safeScore - baseline) > 0.05
  const baselineT =
    hasSimulation && baseline !== null ? Math.max(0, Math.min(1, baseline / 100)) : 0
  const currentT = Math.max(0, Math.min(1, safeScore / 100))
  const delta = hasSimulation && baseline !== null ? safeScore - baseline : 0

  const fullArc = arcPath(0, 1)
  const start = polar(0)
  const end = polar(1)
  const arcColor = aboveThreshold ? '#0A7A58' : safeScore >= 60 ? '#B36B00' : '#C43D2C'

  const thresholdOuter = polar(thresholdT, R + 27)
  const thresholdDot = polar(thresholdT, R + 22)
  const thresholdInner = polar(thresholdT, R + 13)
  const flagWidth = 44
  const flagHeight = 17
  const flagX = thresholdOuter.x + 4
  const flagY = thresholdOuter.y - flagHeight / 2

  const baselineOuter = polar(baselineT, R + 10)
  const baselineInner = polar(baselineT, R - 10)

  const currentKnob = polar(currentT, R)

  return (
    <div className="mx-auto w-full min-w-0 max-w-[340px]">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`Composite score ${fmtComposite(safeScore)} out of 100 against a ${threshold.toFixed(1)} Medicare threshold. Status: ${aboveThreshold ? 'SAFE' : 'AT RISK'}.`}
        className="h-auto w-full overflow-visible"
      >
        {/* Base track */}
        <path d={fullArc} fill="none" stroke="#ECEAE2" strokeWidth="14" strokeLinecap="round" />

        {/* Calibrated degree ring: minor ticks every 5 points, majors at 0/25/50/75/100 */}
        {DEGREE_TICKS.map((index) => {
          if (index === 15) return null
          const t = index / 20
          const major = index % 5 === 0
          const inner = polar(t, R + (major ? 17 : 20))
          const outer = polar(t, R + 26)
          return (
            <line
              key={index}
              x1={inner.x}
              y1={inner.y}
              x2={outer.x}
              y2={outer.y}
              stroke={major ? '#525E63' : '#C8C5BA'}
              strokeWidth={major ? 1.5 : 1}
              strokeLinecap="round"
            />
          )
        })}

        {/* Scale numerals */}
        <text
          x={start.x}
          y={CY + 28}
          textAnchor="middle"
          className="font-mono"
          fontSize="10.5"
          fontWeight="600"
          fill="#525E63"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          0
        </text>
        <text
          x={CX}
          y={CY - R - 34}
          textAnchor="middle"
          className="font-mono"
          fontSize="10.5"
          fontWeight="600"
          fill="#525E63"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          50
        </text>
        <text
          x={end.x}
          y={CY + 28}
          textAnchor="middle"
          className="font-mono"
          fontSize="10.5"
          fontWeight="600"
          fill="#525E63"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          100
        </text>

        {/* Animated progress arc using pathLength=100 */}
        <path
          d={fullArc}
          pathLength={100}
          fill="none"
          stroke={arcColor}
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={`${animatedScore} 100`}
          strokeOpacity={animatedScore > 0.1 ? 1 : 0}
          className="gauge-arc"
        />

        {/* One-shot emerald ripple when crossing from AT RISK into SAFE */}
        {rippleKey > 0 ? (
          <path
            key={rippleKey}
            d={fullArc}
            fill="none"
            stroke="#0A7A58"
            strokeWidth="14"
            strokeLinecap="round"
            className="cliff-ripple"
          />
        ) : null}

        {/* Subtle dashed reference arc from baseline → current when simulated */}
        {hasSimulation && baseline !== null ? (
          <path
            d={arcPath(baselineT, currentT, R - 12)}
            fill="none"
            stroke="#525E63"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeDasharray="3 3"
            opacity="0.9"
          />
        ) : null}

        {/* Baseline ghost tick */}
        {hasSimulation ? (
          <line
            x1={baselineInner.x}
            y1={baselineInner.y}
            x2={baselineOuter.x}
            y2={baselineOuter.y}
            stroke="#525E63"
            strokeWidth="2"
            strokeDasharray="2 2.4"
            strokeLinecap="round"
          />
        ) : null}

        {/* Current value knob */}
        {animatedScore > 0.1 ? (
          <circle
            cx={currentKnob.x}
            cy={currentKnob.y}
            r="4.6"
            fill="#FFFFFF"
            stroke={arcColor}
            strokeWidth="2.5"
          />
        ) : null}

        {/* Threshold connector line + highlighted 75.0 flag */}
        <line
          x1={thresholdInner.x}
          y1={thresholdInner.y}
          x2={thresholdOuter.x}
          y2={thresholdOuter.y}
          stroke="#0D1418"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx={thresholdDot.x} cy={thresholdDot.y} r="2.4" fill="#0D1418" />
        <rect
          x={flagX}
          y={flagY}
          width={flagWidth}
          height={flagHeight}
          rx="4"
          fill="#0D1418"
        />
        <text
          x={flagX + flagWidth / 2}
          y={flagY + 11.9}
          textAnchor="middle"
          className="font-mono"
          fontSize="10.5"
          fontWeight="700"
          fill="#F5E9CE"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {threshold.toFixed(1)}
        </text>

        {/* Center score */}
        <text
          x={CX}
          y={CY - 44}
          textAnchor="middle"
          className="font-mono"
          fontSize="48"
          fontWeight="700"
          letterSpacing="-1.8"
          fill="#0D1418"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {fmtComposite(animatedScore)}
        </text>
        <text
          x={CX}
          y={CY - 21}
          textAnchor="middle"
          className="font-mono"
          fontSize="10.5"
          fontWeight="600"
          letterSpacing="1.1"
          fill="#525E63"
        >
          / 100
        </text>
        {hasSimulation ? (
          <text
            x={CX}
            y={CY - 7}
            textAnchor="middle"
            className="font-mono"
            fontSize="9.5"
            fontWeight="600"
            fill={delta > 0 ? '#086349' : '#A83224'}
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {delta > 0 ? '+' : '−'}
            {fmtNumber(Math.abs(delta), 1)} vs baseline {fmtComposite(baseline ?? safeScore)}
          </text>
        ) : null}
      </svg>

      <div className="mt-1 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[10.5px] font-medium text-ink-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-3 rounded-full bg-alert-200 ring-1 ring-alert-300" aria-hidden="true" />
          &lt; {threshold.toFixed(1)} penalty zone
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-3 rounded-full bg-care-600" aria-hidden="true" />
          &ge; {threshold.toFixed(1)} safe
        </span>
        {hasSimulation ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-0 border-l-2 border-dashed border-ink-500" aria-hidden="true" />
            baseline {fmtComposite(baseline ?? safeScore)}
          </span>
        ) : null}
      </div>
    </div>
  )
}
