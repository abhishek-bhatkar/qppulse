import { expect, it } from 'vitest'
import { fmtComposite } from '../format'
import { paymentAdjustmentPercent } from '../../core/scorer'
import { buildReadinessReport } from '../../core/readiness2027'
import { cmsData } from '../../core/__tests__/fixtures'

it('preserves which side of 75 the modeled result is on', () => {
  for (const value of [74.975, 74.9999, 75, 75.001]) {
    expect(Number(fmtComposite(value))).toBe(value)
  }
  expect(paymentAdjustmentPercent(75.001, 75)).toBeNull()
})

it('only warns about missing UUIDs when the snapshot lacks them', () => {
  const data = structuredClone(cmsData)
  data.yearDiff.counts.ecqmWithUuid2027 = 3
  data.yearDiff.nextBenchmarksAvailable = true
  const report = buildReadinessReport({ measures: [] }, data)
  expect(report.flags.map(f => f.code)).not.toContain('NEXT_YEAR_ECQM_UUIDS_NOT_PUBLISHED')
  expect(report.summary).not.toContain('No 2027 benchmarks')
})
