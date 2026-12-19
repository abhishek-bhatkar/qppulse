import { fmtComposite } from '../lib/format'

interface CompositeGaugeProps {
  score: number
  threshold: number
  aboveThreshold: boolean
}

const WIDTH = 340
const HEIGHT = 194
const CX = 170
const CY = 154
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
  const span = Math.abs(to - from)
  const largeArc = span > 0.5 ? 1 : 0
  const sweep = to >= from ? 1 : 0
  return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} ${sweep} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`
}

export function CompositeGauge({ score, threshold, aboveThreshold }: CompositeGaugeProps) {
  const safeScore = Math.max(0, Math.min(100, score))
  const progress = safeScore / 100
  const thresholdT = Math.max(0, Math.min(1, threshold / 100))
  const tickInner = polar(thresholdT, R - 18)
  const tickOuter = polar(thresholdT, R + 15)
  const tickLabel = polar(thresholdT, R + 22)
  const progressArc = progress > 0.001 ? arcPath(0.003, Math.max(0.004, Math.min(0.997, progress))) : ''
  const strokeColor = aboveThreshold ? 'url(#gaugeAbove)' : safeScore >= 60 ? 'url(#gaugeBelow)' : '#c13a2b'
  const start = polar(0, R)
  const end = polar(1, R)

  return (
    <div className="mx-auto w-full max-w-[360px]">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`Composite score ${fmtComposite(safeScore)} out of 100 against a threshold of ${threshold.toFixed(1)}. ${aboveThreshold ? 'Above threshold.' : 'Below threshold.'}`}
        className="h-auto w-full overflow-visible"
      >
        <defs>
          <linearGradient id="gaugeAbove" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#3fac97" />
            <stop offset="100%" stopColor="#165c53" />
          </linearGradient>
          <linearGradient id="gaugeBelow" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#f1ae26" />
            <stop offset="100%" stopColor="#bc6d0b" />
          </linearGradient>
        </defs>

        <path d={arcPath(0, 1)} fill="none" stroke="#e8edf0" strokeWidth="18" strokeLinecap="round" />
        <path d={arcPath(0, thresholdT, R)} fill="none" stroke="#f1d4cf" strokeWidth="18" strokeLinecap="round" opacity="0.55" />
        {progressArc ? (
          <path d={progressArc} fill="none" stroke={strokeColor} strokeWidth="18" strokeLinecap="round" />
        ) : null}

        {/* threshold notch */}
        <line
          x1={tickInner.x}
          y1={tickInner.y}
          x2={tickOuter.x}
          y2={tickOuter.y}
          stroke="#0f171d"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx={tickOuter.x} cy={tickOuter.y} r="2.2" fill="#0f171d" />

        {/* endpoints */}
        <text x={start.x} y={start.y + 24} textAnchor="middle" fontSize="11" fill="#5d7a8c" fontWeight="600">
          0
        </text>
        <text x={end.x} y={end.y + 24} textAnchor="middle" fontSize="11" fill="#5d7a8c" fontWeight="600">
          100
        </text>

        {/* threshold label */}
        <text x={tickLabel.x + 2} y={tickLabel.y - 2} textAnchor="start" fontSize="11" fontWeight="750" fill="#0f171d">
          {threshold.toFixed(1)}
        </text>
        <text x={tickLabel.x + 2} y={tickLabel.y + 10} textAnchor="start" fontSize="9.5" fontWeight="600" fill="#5d7a8c">
          cliff
        </text>

        {/* score */}
        <text x={CX} y={CY - 32} textAnchor="middle" fontSize="50" fontWeight="760" letterSpacing="-1.5" fill="#0f171d">
          {fmtComposite(safeScore)}
        </text>
        <text x={CX} y={CY - 10} textAnchor="middle" fontSize="10.5" fontWeight="700" letterSpacing="1.2" fill="#5d7a8c">
          COMPOSITE / 100
        </text>
        <rect
          x={CX - 54}
          y={CY + 2}
          width="108"
          height="22"
          rx="11"
          fill={aboveThreshold ? '#d5efe7' : '#fcefc8'}
        />
        <text
          x={CX}
          y={CY + 17}
          textAnchor="middle"
          fontSize="10.5"
          fontWeight="750"
          letterSpacing="0.2"
          fill={aboveThreshold ? '#165c53' : '#964e0d'}
        >
          {aboveThreshold ? 'ABOVE CLIFF' : 'BELOW CLIFF'}
        </text>
      </svg>
      <div className="-mt-1 flex items-center justify-center gap-4 text-[10.5px] font-medium text-ink-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#c13a2b]/40" aria-hidden="true" />
          below {threshold.toFixed(1)} cliff
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-care-600" aria-hidden="true" />
          above cliff
        </span>
      </div>
    </div>
  )
}
