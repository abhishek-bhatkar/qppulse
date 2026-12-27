import type { ScoreResult, SimulatedMeasure } from '../core/types'
import { fmtRate } from '../lib/format'

const number = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 4 })

export function GapExplanation({ before, after, measures }: {
  before: ScoreResult
  after: ScoreResult
  measures: SimulatedMeasure[]
}) {
  const delta = after.compositeScore - before.compositeScore
  const old = new Map(before.measureScores.map(m => [m.scoreKey, m]))
  const entered = measures.filter(m => m.inTopSix && !old.get(m.scoreKey)?.inTopSix)
  const left = measures.filter(m => !m.inTopSix && old.get(m.scoreKey)?.inTopSix)
  const labels = (rows: SimulatedMeasure[]) => rows.map(m => m.measureId ?? m.title).join(', ')
  const quality = after.categories.quality
  const totalWeight = Object.values(after.categories).reduce((sum, c) => sum + c.weight, 0)
  const weight = quality.weight * 100 / (totalWeight || 100)
  return (
    <details className="mt-2 rounded-lg bg-clinical-50 px-3 py-2 text-xs leading-relaxed text-ink-700">
      <summary id="gap-explanation" className="cursor-pointer scroll-mt-24 font-semibold text-clinical-700">
        How care gaps affect the score · {delta === 0 ? 'No change' : (delta > 0 ? '+' : '') + number(delta) + ' pts'}
      </summary>
      <div className="mt-2 space-y-2 break-words">
        <p>With all other settings held fixed, the score goes from <strong>{number(before.compositeScore)} to {number(after.compositeScore)}</strong>. The model compares each rate with its measure’s benchmark to assign points.</p>
        {measures.map(m => {
          if (!m.appliedClosures) return null
          const start = old.get(m.scoreKey)!
          return <div key={m.scoreKey}>
            <strong>Measure {m.measureId ?? m.cmsId} · {m.title}</strong>
            <p>{m.appliedClosures} {m.appliedClosures === 1 ? 'gap' : 'gaps'} closed · {start.numerator}/{start.eligible} ({fmtRate(start.ratePercent)}) → {m.numerator}/{m.eligible} ({fmtRate(m.ratePercent)}). {m.isInverse ? 'Lower is better.' : 'Higher is better.'}</p>
            <p>Benchmark points {number(start.points)} → {number(m.points)}.
              {m.cappedByToppedOut && ' The topped-out cap limits the points awarded.'}
              {!m.inTopSix && ' This measure is outside the counted set.'}
              {m.status !== 'scored' && ' This measure cannot earn benchmark points under the current settings.'}</p>
          </div>
        })}
        <p><strong>Top 6. </strong>{entered.length || left.length
          ? <>Measure {labels(entered)} replaced {labels(left)} among the measures that count.</>
          : 'The same measures count.'} Counted points went from {number(before.qualityRawPoints)} to {number(after.qualityRawPoints)}.</p>
        <p><strong>Quality contribution. </strong>
          {after.smallPracticeBonus > 0 && <>Add the {after.smallPracticeBonus}-point practice bonus, up to {after.qualityMaxPoints} points. </>}
          Quality carries {number(weight)}% of the score. {number(after.qualityTotalWithBonus)} ÷ {after.qualityMaxPoints} × {number(weight)} = {number(quality.weightedPoints)} composite points
          {' '}(previously {number(before.categories.quality.weightedPoints)}).
          {weight === 0 && ' Quality has zero weight in this scenario.'}
          {after.qualityTotalWithBonus === after.qualityMaxPoints && ' Quality has reached its maximum.'}</p>
      </div>
    </details>
  )
}
