import { describe, expect, it } from 'vitest'
import { missingInputs, scoreSource } from '../scoreSources'
import type { ScoringWeights } from '../../core/types'

describe('scoreSource', () => {
  it('uses uploaded file results when present', () => {
    expect(scoreSource(true, null, false, false)).toBe('from-file')
  })

  it('distinguishes simulated file scores from original file scores', () => {
    expect(scoreSource(true, null, true, false)).toBe('simulated')
  })

  it('prefers an explicit override over uploaded or estimated scores', () => {
    expect(scoreSource(true, 0, true, true)).toBe('override')
    expect(scoreSource(false, 42, false, false)).toBe('override')
  })

  it('marks absent results as estimate only when estimates are enabled', () => {
    expect(scoreSource(false, null, false, true)).toBe('estimate')
    expect(scoreSource(false, null, false, false)).toBe('missing')
  })
})

describe('missingInputs', () => {
  const weights: ScoringWeights = { quality: 30, pi: 25, ia: 15, cost: 30 }

  it('reports missing inputs only for positively weighted categories', () => {
    expect(missingInputs({ pi: 'missing', ia: 'missing', cost: 'missing' }, weights)).toEqual(['pi', 'ia', 'cost'])
    expect(missingInputs({ pi: 'missing', ia: 'missing', cost: 'missing' }, { ...weights, pi: 0, cost: 0 })).toEqual(['ia'])
  })

  it('does not report partial-consent categories with an estimate or an uploaded file score', () => {
    expect(missingInputs({ pi: 'estimate', ia: 'from-file', cost: 'missing' }, weights)).toEqual(['cost'])
  })

  it('does not report available overrides or simulated scores as missing', () => {
    expect(missingInputs({ pi: 'override', ia: 'simulated', cost: 'missing' }, weights)).toEqual(['cost'])
  })
})
