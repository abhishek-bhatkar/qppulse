import type { ScoringWeights } from '../core/types'

export type ScoreSource = 'from-file' | 'override' | 'simulated' | 'estimate' | 'missing'
const optionalCategories = ['pi', 'ia', 'cost'] as const
export type EstimateKey = typeof optionalCategories[number]
export type ScoreSources = Record<EstimateKey, ScoreSource>

export function scoreSource(hasResult: boolean, override: number | null, simulated: boolean, estimatesEnabled: boolean): ScoreSource {
  if (override !== null) return 'override'
  if (!hasResult) return estimatesEnabled ? 'estimate' : 'missing'
  return simulated ? 'simulated' : 'from-file'
}

export const sourceLabels = {
  'from-file': 'From file',
  override: 'Override',
  simulated: 'Simulated',
  missing: 'Not provided',
  estimate: 'Estimated',
} satisfies Record<ScoreSource, string>

export function missingInputs(sources: ScoreSources, weights: ScoringWeights) {
  return optionalCategories.filter((key) => sources[key] === 'missing' && weights[key] > 0)
}
