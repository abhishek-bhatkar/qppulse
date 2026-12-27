import { lookupMeasureRecord, scoreMeasures, type ScoringMeasureInput } from './scorer'
import { applyClosures, simulate } from './simulator'
import type { EcqmData, ScoringOptions, SimulationAdjustment } from './types'

export interface SearchInput {
  inputs: ScoringMeasureInput[]
  data: EcqmData
  adjustments: SimulationAdjustment
  options: Partial<ScoringOptions>
}

interface Step {
  key: string
  label: string
  extra: number
}

interface State {
  points: number
  steps: Step[]
}

export type Plan =
  | { status: 'met' | 'unsupported' }
  | { status: 'unreachable'; maximum: number }
  | { status: 'found'; count: number; steps: Step[]; projected: number; adjustments: SimulationAdjustment }

export function minimumClosures({ inputs, data, adjustments, options }: SearchInput): Plan {
  const current = simulate(inputs, data, adjustments, options)
  if (current.score.aboveThreshold) return { status: 'met' }
  const { qualitySelection, topSixKeys } = current.score
  const groups = new Map<string, typeof current.measures>()
  const full = { ...adjustments }
  for (const m of current.measures) {
    if (['invalid-counts', 'zero-denominator', 'ambiguous-multi-strata', 'unknown-measure'].includes(m.status)) continue
    const id = m.measureId ?? m.uuid.toUpperCase()
    const group = groups.get(id) ?? []
    group.push(m)
    groups.set(id, group)
    if (m.status === 'scored') full[m.scoreKey] = m.maxClosures
  }
  const required = (m: typeof current.measures[number]) =>
    qualitySelection.hasOutcomeMeasure ? m.isOutcome : m.isHighPriority
  for (const group of groups.values()) {
    if (group.some(m => required(m) !== required(group[0]))) return { status: 'unsupported' }
  }
  const evaluate = (next: SimulationAdjustment) => simulate(inputs, data, next, options, current.score).score
  const ceiling = evaluate(full)
  if (!ceiling.aboveThreshold) return { status: 'unreachable', maximum: ceiling.compositeScore }

  // For each distinct measure ID choose at most one row. For a fixed budget,
  // slot count and required-slot flag, only the highest raw total can win.
  // Expanding budgets keep small solutions cheap even on large denominators.
  const slots = topSixKeys.length
  const goal = slots * 2 + Number(qualitySelection.requiredMeasureKey !== null)
  for (let budget = 1; ; budget *= 2) {
    const dp = Array.from({ length: slots * 2 + 2 }, () => new Map<number, State>())
    dp[0].set(0, { points: 0, steps: [] })
    for (const group of groups.values()) {
      const choices = new Map<number, { points: number; step: Step }>()
      for (const m of group) {
        const record = lookupMeasureRecord(data, m.uuid)
        const limit = m.status === 'scored' ? Math.min(budget, m.maxClosures - m.appliedClosures) : 0
        for (let extra = 0; extra <= limit; extra++) {
          const points = extra === 0 ? m.points : scoreMeasures([{
            eMeasureUuid: m.uuid,
            populations: applyClosures(m.populations, extra, record).populations,
          }], data, options).measureScores[0].points
          if (points <= (choices.get(extra)?.points ?? -1)) continue
          choices.set(extra, { points, step: { key: m.scoreKey, label: m.measureId ?? m.title, extra } })
        }
      }
      // A more expensive choice with no extra points cannot improve a minimum.
      let best = -1
      for (const [cost, choice] of choices) {
        if (choice.points <= best) choices.delete(cost)
        else best = choice.points
      }
      // State index = twice the number of slots plus the required-slot flag.
      // Descending slot order prevents counting the same ID twice.
      for (let i = slots * 2 - 1; i >= 0; i--) {
        const next = dp[(i + 2) | Number(required(group[0]))]
        for (const [spent, state] of dp[i]) {
          for (const [extra, choice] of choices) {
            const cost = spent + extra
            if (cost > budget) break
            const points = state.points + Math.round(choice.points * 10000)
            if (points <= (next.get(cost)?.points ?? -1)) continue
            next.set(cost, { points, steps: extra ? [...state.steps, choice.step] : state.steps })
          }
        }
      }
    }
    // Re-score the chosen edits so caps, bonus, weights and rounding match the UI.
    for (let count = 1; count <= budget; count++) {
      const state = dp[goal].get(count)
      if (!state) continue
      const next = { ...adjustments }
      for (const { key, extra } of state.steps) {
        next[key] = current.measures.find(m => m.scoreKey === key)!.appliedClosures + extra
      }
      const score = evaluate(next)
      if (score.aboveThreshold) return { status: 'found', count, steps: state.steps, projected: score.compositeScore, adjustments: next }
    }
    if (budget >= 2048) return { status: 'unsupported' }
  }
}
