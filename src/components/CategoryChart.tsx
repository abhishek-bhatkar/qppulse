import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { ScoreResult } from '../core/types'
import { fmtNumber } from '../lib/format'

interface CategoryChartProps {
  score: ScoreResult
}

const COLORS = {
  quality: '#0F4C5C',
  pi: '#0E7490',
  ia: '#34D399',
  cost: '#94A3B8',
}

export default function CategoryChart({ score }: CategoryChartProps) {
  const categories = score.categories
  const rows = [
    {
      name: 'Quality',
      score: Number(categories.quality.score.toFixed(1)),
      weight: categories.quality.weight,
      weighted: categories.quality.weightedPoints,
      color: COLORS.quality,
    },
    {
      name: 'PI',
      score: Number(categories.pi.score.toFixed(1)),
      weight: categories.pi.weight,
      weighted: categories.pi.weightedPoints,
      color: COLORS.pi,
    },
    {
      name: 'IA',
      score: Number(categories.ia.score.toFixed(1)),
      weight: categories.ia.weight,
      weighted: categories.ia.weightedPoints,
      color: COLORS.ia,
    },
    {
      name: 'Cost',
      score: Number(categories.cost.score.toFixed(1)),
      weight: categories.cost.weight,
      weighted: categories.cost.weightedPoints,
      color: COLORS.cost,
    },
  ]

  return (
    <section className="card p-4" aria-labelledby="category-chart-heading">
      <div className="flex items-center justify-between gap-2">
        <h2 id="category-chart-heading" className="eyebrow">
          Category Breakdown
        </h2>
        <span className="rounded-full bg-ink-100 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-ink-700 tabular-nums">
          {fmtNumber(score.compositeScore, 1)} / 100
        </span>
      </div>

      <div className="mt-2 h-[144px] w-full" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={rows}
            layout="vertical"
            margin={{ top: 4, right: 14, bottom: 0, left: 0 }}
            barCategoryGap="24%"
          >
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
            <XAxis
              type="number"
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              tick={{ fontSize: 10, fill: '#64748B' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={48}
              tick={{ fontSize: 11, fill: '#334155', fontWeight: 600 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: 'rgba(15, 23, 42, 0.04)' }}
              contentStyle={{
                borderRadius: 8,
                border: '1px solid #CBD5E1',
                boxShadow: '0 6px 20px rgba(15,23,42,0.08)',
                fontSize: 11.5,
                padding: '6px 10px',
              }}
              labelStyle={{ color: '#0F172A', fontWeight: 700, marginBottom: 1 }}
              formatter={(value) => [`${Number(value).toFixed(1)} / 100`, 'Score']}
            />
            <Bar
              dataKey="score"
              name="Category score"
              radius={[0, 5, 5, 0]}
              barSize={12}
              isAnimationActive={false}
            >
              {rows.map((row) => (
                <Cell key={row.name} fill={row.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-ink-100 pt-2.5 text-[11px] tabular-nums">
        {rows.map((row) => (
          <div key={row.name} className="flex items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1.5 font-medium text-ink-600">
              <span
                className="h-2 w-2 shrink-0 rounded-sm"
                style={{ backgroundColor: row.color }}
                aria-hidden="true"
              />
              {row.name}
            </span>
            <span className="font-mono font-semibold text-ink-800">
              {row.weight}% · +{fmtNumber(row.weighted, 1)}
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}
