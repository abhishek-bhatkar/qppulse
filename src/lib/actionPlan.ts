import { DISCLAIMER } from './constants'
import { fmtComposite, fmtNumber, fmtPoints, fmtRate, fmtSignedPercent, fmtSignedUsd } from './format'
import type {
  EcqmData,
  ParsedQrda,
  ReadinessReport,
  RoiSummary,
  ScoreResult,
  ScoringOptions,
  SimulationResult,
  ValidationFinding,
} from '../core/types'

export interface ActionPlanInput {
  sourceName: string
  parsed: ParsedQrda
  findings: ValidationFinding[]
  score: ScoreResult
  baseline: ScoreResult
  simulation: SimulationResult
  roi: RoiSummary
  readiness: ReadinessReport | null
  data: EcqmData
  options: ScoringOptions
  partBRevenue: number
  generatedAt?: Date
}

function statusLabel(status: string): string {
  return status.replaceAll('-', ' ')
}

/**
 * Build a downloadable Markdown action plan from the current simulated state.
 * Pure string builder so it is easy to test and keeps PHI-free content local.
 */
export function buildActionPlanMarkdown(input: ActionPlanInput): string {
  const {
    sourceName,
    parsed,
    findings,
    score,
    baseline,
    simulation,
    roi,
    readiness,
    data,
    options,
    partBRevenue,
    generatedAt = new Date(),
  } = input
  const meta = data._meta
  const threshold = score.threshold
  const delta = score.compositeScore - baseline.compositeScore
  const blockers = findings.filter((f) => f.severity === 'fail')
  const warnings = findings.filter((f) => f.severity === 'warn')
  const revenueImpact = (partBRevenue * score.paymentAdjustmentPercent) / 100
  const changedMeasures = simulation.measures.filter((m) => m.appliedClosures > 0)

  const lines: string[] = []

  lines.push('# QPPulse Action Plan')
  lines.push('')
  lines.push(`> ${DISCLAIMER}`)
  lines.push('')
  lines.push(`- Generated: ${generatedAt.toISOString()}`)
  lines.push(`- Source file: ${sourceName}`)
  lines.push(`- Reporting period: ${parsed.reportingPeriod?.low ?? 'missing'} to ${parsed.reportingPeriod?.high ?? 'missing'}`)
  lines.push(`- CMS EHR Certification ID: ${parsed.ehrCertificationId ?? 'missing'}`)
  lines.push(`- Data snapshot: CMS ${meta.measureYear} eCQMs / ${meta.benchmarkYear} benchmarks (${meta.sourceRepo}@${meta.branch}${meta.commitSha ? `, ${meta.commitSha.slice(0, 12)}` : ''})`)
  lines.push('')

  lines.push('## Composite score')
  lines.push('')
  lines.push(`- Current composite: **${fmtComposite(score.compositeScore)} / 100** (baseline ${fmtComposite(baseline.compositeScore)}, change ${delta >= 0 ? '+' : ''}${fmtNumber(delta, 1)})`)
  lines.push(`- Performance threshold: ${fmtNumber(threshold, 1)} — ${score.aboveThreshold ? 'ABOVE threshold' : `BELOW threshold by ${fmtNumber(score.gapToThreshold, 1)} points`}`)
  lines.push(`- Estimated MIPS payment adjustment: **${fmtSignedPercent(score.paymentAdjustmentPercent, 3)}**`)
  lines.push(`- Illustrative Part B impact on ${partBRevenue.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })}: **${fmtSignedUsd(revenueImpact)} / year**`)
  lines.push(`- Quality category: ${fmtNumber(score.qualityRawPoints, 1)} / ${score.qualityMaxPoints} raw points across the top six measures (category score ${fmtNumber(score.qualityCategoryScore, 1)})`)
  lines.push(`- Weights used (normalized): Quality ${score.categories.quality.weight}% · PI ${score.categories.pi.weight}% · IA ${score.categories.ia.weight}% · Cost ${score.categories.cost.weight}%${score.weightsNormalized ? ' (normalized from entered values)' : ''}`)
  lines.push(`- Small practice floor: ${options.smallPractice ? 'ON (3 points for eligible measures without a usable benchmark / below case minimum / incomplete data)' : 'OFF'}`)
  lines.push(`- Assumed data completeness: ${options.completenessPercent}% (CMS threshold ${meta.dataCompletenessThreshold}%)`)
  lines.push('')

  lines.push('## Category contributions')
  lines.push('')
  lines.push('| Category | Score | Weight | Weighted points |')
  lines.push('| --- | ---: | ---: | ---: |')
  lines.push(`| Quality | ${fmtNumber(score.categories.quality.score, 1)} | ${score.categories.quality.weight}% | ${fmtNumber(score.categories.quality.weightedPoints, 1)} |`)
  lines.push(`| Promoting Interoperability | ${fmtNumber(score.categories.pi.score, 1)} | ${score.categories.pi.weight}% | ${fmtNumber(score.categories.pi.weightedPoints, 1)} |`)
  lines.push(`| Improvement Activities | ${fmtNumber(score.categories.ia.score, 1)} | ${score.categories.ia.weight}% | ${fmtNumber(score.categories.ia.weightedPoints, 1)} |`)
  lines.push(`| Cost | ${fmtNumber(score.categories.cost.score, 1)} | ${score.categories.cost.weight}% | ${fmtNumber(score.categories.cost.weightedPoints, 1)} |`)
  lines.push('')

  lines.push('## Measure snapshot (current simulation)')
  lines.push('')
  lines.push('| In top 6 | Measure | CMS ID | Rate | Eligible | Adjusted NUMER | Points | Status | Notes |')
  lines.push('| --- | --- | --- | ---: | ---: | ---: | ---: | --- | --- |')
  for (const m of simulation.measures) {
    const flags: string[] = []
    if (m.isInverse) flags.push('inverse')
    if (m.isCapped) flags.push('topped-out 7-pt cap')
    else if (m.isToppedOut) flags.push('topped-out, cap removed')
    if (m.cappedByToppedOut) flags.push('cap applied')
    if (m.appliedClosures > 0) flags.push(`+${m.appliedClosures} closure(s) simulated`)
    lines.push(
      `| ${m.inTopSix ? `Yes (#${m.rank})` : 'No'} | ${m.title.replaceAll('|', '/')} | ${m.measureId ?? '—'} ${m.cmsId ?? ''} | ${fmtRate(m.ratePercent)} | ${m.eligible ?? '—'} | ${m.populations.NUMER ?? '—'} | ${fmtPoints(m.points)} | ${statusLabel(m.status)} | ${flags.join('; ') || '—'} |`,
    )
  }
  lines.push('')

  lines.push('## Simulated gap closures')
  lines.push('')
  if (changedMeasures.length === 0) {
    lines.push('No care-gap closures are applied in the current simulation.')
  } else {
    lines.push('| Measure | Applied closures | Baseline points | Current points | Baseline rate | Current rate |')
    lines.push('| --- | ---: | ---: | ---: | ---: | ---: |')
    for (const m of changedMeasures) {
      const index = simulation.measures.indexOf(m)
      const base = baseline.measureScores[index]
      lines.push(
        `| ${m.measureId ?? m.uuid} ${m.title.replaceAll('|', '/')} | ${m.appliedClosures} | ${fmtPoints(base?.points ?? 0)} | ${fmtPoints(m.points)} | ${fmtRate(base?.ratePercent ?? null)} | ${fmtRate(m.ratePercent)} |`,
      )
    }
  }
  lines.push('')

  lines.push('## Highest-ROI opportunity')
  lines.push('')
  if (roi.best) {
    const best = roi.best
    const closures = best.closuresForOnePoint ?? best.closuresForHalfPoint ?? 1
    const deltaText =
      best.closuresForOnePoint !== null
        ? best.compositeDeltaAtOnePoint
        : best.compositeDeltaAtHalfPoint
    lines.push(`- **${best.measureId ?? 'Unknown'} — ${best.title}**`)
    lines.push(`- ${best.reason}`)
    lines.push(`- Suggested next move: close ${closures} remaining care gap(s) for about +${(deltaText ?? 0).toFixed(2)} composite points.`)
    lines.push(`- Remaining closable gaps on this measure: ${best.maxClosuresRemaining}.`)
  } else {
    lines.push(roi.bestReason)
  }
  const alternatives = roi.entries
    .filter((e) => e.status === 'opportunity' && e !== roi.best && e.compositePerClosure !== null && e.compositePerClosure > 0)
    .sort((a, b) => (b.compositePerClosure ?? 0) - (a.compositePerClosure ?? 0))
    .slice(0, 5)
  if (alternatives.length > 0) {
    lines.push('')
    lines.push('Other options (ranked by composite points per patient closure):')
    lines.push('')
    for (const alt of alternatives) {
      const clos = alt.closuresForOnePoint ?? alt.closuresForHalfPoint ?? 1
      lines.push(`- ${alt.measureId ?? '—'} ${alt.title}: ${clos} closure(s) → ${alt.reason}`)
    }
  }
  lines.push('')

  lines.push('## Pre-check findings')
  lines.push('')
  lines.push(`Blockers: ${blockers.length} · Warnings: ${warnings.length} · Passed checks: ${findings.length - blockers.length - warnings.length}`)
  lines.push('')
  if (blockers.length > 0) {
    lines.push('### Blockers to fix before submission')
    lines.push('')
    for (const f of blockers) {
      lines.push(`- **${f.title}** (${f.code}${f.measureId ? ` · ${f.measureId}` : ''}) — ${f.detail} Fix: ${f.fixHint}`)
    }
    lines.push('')
  }
  if (warnings.length > 0) {
    lines.push('### Warnings to review')
    lines.push('')
    for (const f of warnings) {
      lines.push(`- **${f.title}** (${f.code}${f.measureId ? ` · ${f.measureId}` : ''}) — ${f.detail} Next: ${f.fixHint}`)
    }
    lines.push('')
  }
  if (blockers.length === 0 && warnings.length === 0) {
    lines.push('No blockers or warnings in the current pre-check.')
    lines.push('')
  }

  lines.push(`## Year-over-year / ${meta.nextMeasureYear} readiness`)
  lines.push('')
  if (readiness) {
    lines.push(readiness.summary)
    lines.push('')
    for (const flag of readiness.flags) {
      const source = flag.source === 'cms-data' ? 'CMS data' : 'Policy reminder'
      lines.push(`- [${source} · ${flag.severity}] **${flag.title}** — ${flag.detail}`)
    }
  } else {
    lines.push('No readiness report was generated.')
  }
  lines.push('')

  lines.push('## Data provenance and limitations')
  lines.push('')
  lines.push(`- Source repository: ${meta.sourceRepo} (branch ${meta.branch}, commit ${meta.commitSha ?? 'unknown'})`)
  lines.push(`- Fetched at: ${meta.fetchedAt}`)
  lines.push(`- Files: ${meta.sourceFiles.measures}, ${meta.sourceFiles.benchmarks}, ${meta.sourceFiles.comparisonMeasures}, ${meta.sourceFiles.nextMeasures}`)
  lines.push(`- CMS ${meta.nextMeasureYear} benchmarks available in snapshot: ${meta.sourceFiles.nextBenchmarks ? 'yes' : 'no'}`)
  for (const note of meta.notes) {
    lines.push(`- ${note}`)
  }
  lines.push('')
  lines.push(`_${DISCLAIMER}_`)
  lines.push('')

  return lines.join('\n')
}
