import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { ScoreResult } from '../core/types'
import { fmtNumber } from '../lib/format'

interface CategoryChartProps {
  score: ScoreResult
}

const COLORS = {
  quality: '#0A4650',
  pi: '#1F7A8C',
  ia: '#2B8A6E',
  cost: '#7B878C',
}

const MONO_FONT = 'IBM Plex Mono, ui-monospace, monospace'

export default function CategoryChart({ score }: CategoryChartProps) {
  const categories = score.categories
  const rows = [
    {
      key: 'quality',
      name: 'Quality',
      score: categories.quality.score,
      weight: categories.quality.weight,
      weighted: categories.quality.weightedPoints,
      color: COLORS.quality,
    },
    {
      key: 'pi',
      name: 'PI',
      score: categories.pi.score,
      weight: categories.pi.weight,
      weighted: categories.pi.weightedPoints,
      color: COLORS.pi,
    },
    {
      key: 'ia',
      name: 'IA',
      score: categories.ia.score,
      weight: categories.ia.weight,
      weighted: categories.ia.weightedPoints,
      color: COLORS.ia,
    },
    {
      key: 'cost',
      name: 'Cost',
      score: categories.cost.score,
      weight: categories.cost.weight,
      weighted: categories.cost.weightedPoints,
      color: COLORS.cost,
    },
  ]

  return (
    <section className="card min-w-0 p-3" aria-labelledby="category-chart-heading">
      <div className="flex items-center justify-between gap-2">
        <h2 id="category-chart-heading" className="card-title text-[12.5px]">
          Score by category
        </h2>
        <span className="rounded-full border border-rule bg-ink-50 px-2 py-0.5 font-mono text-[10px] font-semibold leading-tight text-ink-700 tabular-nums">
          {fmtNumber(score.compositeScore, 1)} / 100
        </span>
      </div>

      <div className="mt-1.5 h-[120px] w-full" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={rows}
            layout="vertical"
            margin={{ top: 4, right: 14, bottom: 0, left: 0 }}
            barCategoryGap="24%"
          >
            <CartesianGrid strokeDasharray="2 4" horizontal={false} stroke="#ECEAE2" />
            <XAxis
              type="number"
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              tick={{ fontSize: 10, fill: '#525E63', fontFamily: MONO_FONT }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={48}
              interval={0}
              tick={{ fontSize: 11, fill: '#263238', fontWeight: 600 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: 'rgba(10, 70, 80, 0.05)' }}
              contentStyle={{
                borderRadius: 8,
                border: '1px solid #DFDDD4',
                background: '#FFFFFF',
                boxShadow: 'none',
                fontSize: 11.5,
                padding: '6px 10px',
                fontFamily: MONO_FONT,
                color: '#0D1418',
              }}
              labelStyle={{ color: '#0D1418', fontWeight: 600, marginBottom: 1 }}
              formatter={(value) => [`${fmtNumber(Number(value), 1)} / 100 pts`, 'Score']}
            />
            <Bar
              dataKey="score"
              name="Category score"
              radius={[0, 4, 4, 0]}
              barSize={12}
              isAnimationActive={false}
            >
              {rows.map((row) => (
                <Cell key={row.key} fill={row.color} fillOpacity={row.weight === 0 ? 0.25 : 1} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-1.5 grid grid-cols-2 gap-x-2.5 gap-y-1 border-t border-rule-soft pt-2 text-[10px] tabular-nums">
        {rows.map((row) => (
          <div
            key={row.key}
            className={`flex items-center gap-1.5 whitespace-nowrap ${
              row.weight === 0 ? 'opacity-60' : ''
            }`}
          >
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-medium text-ink-600">
              <span
                className="h-2 w-2 shrink-0 rounded-[2px]"
                style={{ backgroundColor: row.color }}
                aria-hidden="true"
              />
              {row.name}
            </span>
            <span className="min-w-0 truncate whitespace-nowrap font-mono font-semibold text-ink-800">
              {row.key === 'pi' && score.piReweighted
                ? '0% · reweighted'
                : `${row.weight}% · ${fmtNumber(row.weighted, 1)} pts`}
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}
