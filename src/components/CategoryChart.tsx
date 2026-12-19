import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { ScoreResult } from '../core/types'
import { fmtNumber } from '../lib/format'

interface CategoryChartProps {
  score: ScoreResult
}

const COLORS = {
  quality: '#1a7365',
  pi: '#258f7d',
  ia: '#74c9b8',
  cost: '#5d7a8c',
}

export function CategoryChart({ score }: CategoryChartProps) {
  const categories = score.categories
  const rows = [
    {
      name: 'Quality',
      score: Number(categories.quality.score.toFixed(1)),
      weight: categories.quality.weight,
      weighted: categories.quality.weightedPoints,
      note: `${score.qualityRawPoints.toFixed(1)} / ${score.qualityMaxPoints} raw pts from top 6`,
      color: COLORS.quality,
    },
    {
      name: 'PI',
      score: Number(categories.pi.score.toFixed(1)),
      weight: categories.pi.weight,
      weighted: categories.pi.weightedPoints,
      note: 'Promoting Interoperability scenario score',
      color: COLORS.pi,
    },
    {
      name: 'IA',
      score: Number(categories.ia.score.toFixed(1)),
      weight: categories.ia.weight,
      weighted: categories.ia.weightedPoints,
      note: 'Improvement Activities scenario score',
      color: COLORS.ia,
    },
    {
      name: 'Cost',
      score: Number(categories.cost.score.toFixed(1)),
      weight: categories.cost.weight,
      weighted: categories.cost.weightedPoints,
      note: 'Cost performance scenario score',
      color: COLORS.cost,
    },
  ]

  return (
    <section className="card flex h-full flex-col p-5 sm:p-6" aria-labelledby="category-chart-heading">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Where the points come from</p>
          <h2 id="category-chart-heading" className="mt-1 text-[17px] font-semibold tracking-[-0.015em] text-ink-950">
            Category scores &amp; weights
          </h2>
        </div>
        <span className="rounded-full bg-ink-100 px-2.5 py-1 text-[11px] font-semibold text-ink-700">
          sum {fmtNumber(score.compositeScore, 1)}
        </span>
      </div>

      <div className="mt-3 h-[176px] w-full" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ top: 2, right: 18, bottom: 2, left: 0 }} barCategoryGap="26%">
            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e8edf0" />
            <XAxis
              type="number"
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              tick={{ fontSize: 10.5, fill: '#7f98a8' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={54}
              tick={{ fontSize: 11.5, fill: '#2c3a45', fontWeight: 650 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: 'rgba(15, 23, 29, 0.04)' }}
              contentStyle={{
                borderRadius: 10,
                border: '1px solid #d3dde3',
                boxShadow: '0 8px 24px rgba(15,23,29,0.10)',
                fontSize: 12,
                padding: '8px 10px',
              }}
              labelStyle={{ color: '#0f171d', fontWeight: 700, marginBottom: 2 }}
              formatter={(value) => [`${Number(value).toFixed(1)} / 100`, 'Category score']}
            />
            <Bar dataKey="score" name="Category score" radius={[0, 6, 6, 0]} barSize={14} isAnimationActive={false}>
              {rows.map((row) => (
                <Cell key={row.name} fill={row.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-3 space-y-1.5 border-t border-ink-200/70 pt-3">
        {rows.map((row) => (
          <div key={row.name} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-2.5 text-[11.5px]">
            <span className="inline-flex w-[58px] items-center gap-1.5 font-semibold text-ink-800">
              <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: row.color }} aria-hidden="true" />
              {row.name}
            </span>
            <span className="truncate text-ink-500">{row.note}</span>
            <span className="whitespace-nowrap font-mono text-[11px] font-semibold text-ink-800">
              {row.weight}% · +{fmtNumber(row.weighted, 1)}
            </span>
          </div>
        ))}
      </div>

      <p className="mt-3 rounded-lg bg-ink-50 px-3 py-2 text-[11px] leading-relaxed text-ink-600">
        Weighted points are each category score × normalized weight. Quality is derived from the QRDA-III; PI, IA, and Cost
        are scenario inputs because a QRDA-III does not carry those categories.
      </p>
    </section>
  )
}
