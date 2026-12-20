export type ScoreSource = 'from-file' | 'override' | 'simulated' | 'estimate'
export type ScoreSources = Record<'pi' | 'ia' | 'cost', ScoreSource>

export function scoreSource(hasResult: boolean, override: number | null, simulated: boolean): ScoreSource {
  if (override !== null) return 'override'
  if (!hasResult) return 'estimate'
  return simulated ? 'simulated' : 'from-file'
}

export const sourceLabels = {
  'from-file': 'From file',
  override: 'Override',
  simulated: 'Simulated',
  estimate: 'Estimated',
} satisfies Record<ScoreSource, string>
