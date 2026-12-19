import { DISCLAIMER } from './constants'
import {
  friendlyReadinessSummary,
  formatReportingPeriod,
  humanizeDataNote,
  humanizeFinding,
  humanizeReadinessFlag,
  measureStatusLabel,
} from './copy'
import { fmtComposite, fmtNumber, fmtPoints, fmtRate, fmtSignedPercent, fmtSignedUsd } from './format'
import type {
  EcqmData,
  ParsedQrda,
  ReadinessFlag,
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

function humanizeReason(reason: string): string {
  return reason
    .replace(/eMeasureUuids?/g, (match) => (match.endsWith('s') ? 'measure UUIDs' : 'measure UUID'))
    .replaceAll('closure(s)', 'patient gap(s)')
    .replaceAll('composite point(s)', 'score point(s)')
    .replaceAll('composite points', 'score points')
    .replaceAll('composite score', 'score')
}

function flagSeverityLabel(severity: ReadinessFlag['severity']): string {
  switch (severity) {
    case 'fail':
      return 'Fix first'
    case 'warn':
      return 'Review'
    case 'pass':
      return 'Passed'
    default:
      return 'Info'
  }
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

  lines.push('# QPPulse action plan')
  lines.push('')
  lines.push(`> ${DISCLAIMER}`)
  lines.push('')
  lines.push(`- Generated: ${generatedAt.toISOString()}`)
  lines.push(`- Source file: ${sourceName}`)
  lines.push(
    `- Reporting period: ${formatReportingPeriod(parsed.reportingPeriod?.low, parsed.reportingPeriod?.high)}`,
  )
  lines.push(`- EHR Certification ID: ${parsed.ehrCertificationId ?? 'missing'}`)
  lines.push(`- Data snapshot: CMS ${meta.measureYear} eCQM benchmarks`)
  lines.push('')

  lines.push('## MIPS score')
  lines.push('')
  lines.push(
    `- Current score: **${fmtComposite(score.compositeScore)} / 100** (baseline ${fmtComposite(baseline.compositeScore)}, change ${delta >= 0 ? '+' : ''}${fmtNumber(delta, 1)})`,
  )
  lines.push(
    `- Threshold ${fmtNumber(threshold, 1)}: ${score.aboveThreshold ? `${fmtNumber(Math.abs(score.gapToThreshold), 1)} points above` : `${fmtNumber(Math.abs(score.gapToThreshold), 1)} points below`}`,
  )
  lines.push(`- Estimated Medicare payment adjustment: **${fmtSignedPercent(score.paymentAdjustmentPercent, 3)}**`)
  lines.push(
    `- Illustrative Part B impact on ${partBRevenue.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })}: **${fmtSignedUsd(revenueImpact)} / year**`,
  )
  lines.push(
    `- Quality: ${fmtNumber(score.qualityRawPoints, 1)} / ${score.qualityMaxPoints} points across the top 6 measures (category score ${fmtNumber(score.qualityCategoryScore, 1)})`,
  )
  lines.push(
    `- Category weights used: Quality ${score.categories.quality.weight}% · PI ${score.categories.pi.weight}% · IA ${score.categories.ia.weight}% · Cost ${score.categories.cost.weight}%${score.weightsNormalized ? ' (adjusted to total 100%)' : ''}`,
  )
  lines.push(`- Small-practice 3-point floor: ${options.smallPractice ? 'On' : 'Off'}`)
  lines.push(
    `- Assumed data completeness: ${options.completenessPercent}% (CMS minimum ${meta.dataCompletenessThreshold}%)`,
  )
  lines.push('')

  lines.push('## Score by category')
  lines.push('')
  lines.push('| Category | Score | Weight | Weighted points |')
  lines.push('| --- | ---: | ---: | ---: |')
  lines.push(`| Quality | ${fmtNumber(score.categories.quality.score, 1)} | ${score.categories.quality.weight}% | ${fmtNumber(score.categories.quality.weightedPoints, 1)} |`)
  lines.push(`| Promoting Interoperability | ${fmtNumber(score.categories.pi.score, 1)} | ${score.categories.pi.weight}% | ${fmtNumber(score.categories.pi.weightedPoints, 1)} |`)
  lines.push(`| Improvement Activities | ${fmtNumber(score.categories.ia.score, 1)} | ${score.categories.ia.weight}% | ${fmtNumber(score.categories.ia.weightedPoints, 1)} |`)
  lines.push(`| Cost | ${fmtNumber(score.categories.cost.score, 1)} | ${score.categories.cost.weight}% | ${fmtNumber(score.categories.cost.weightedPoints, 1)} |`)
  lines.push('')

  lines.push('## Measure scores')
  lines.push('')
  lines.push('| In top 6 | Measure | Measure ID | CMS ID | Rate | Eligible patients | Patients treated | Points | Status | Notes |')
  lines.push('| --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- | --- |')
  for (const m of simulation.measures) {
    const flags: string[] = []
    if (m.isInverse) flags.push('lower is better')
    if (m.isCapped) flags.push('capped at 7.0')
    else if (m.isToppedOut) flags.push('topped out; cap removed')
    if (m.cappedByToppedOut) flags.push('cap applied')
    if (m.appliedClosures > 0) flags.push(`+${m.appliedClosures} patient gap(s) simulated`)
    const status = m.status === 'scored' ? 'Scored' : measureStatusLabel(m.status)
    lines.push(
      `| ${m.inTopSix ? `Yes (#${m.rank})` : 'No'} | ${m.title.replaceAll('|', '/')} | ${m.measureId ?? '—'} | ${m.cmsId ?? '—'} | ${fmtRate(m.ratePercent)} | ${m.eligible ?? '—'} | ${m.populations.NUMER ?? '—'} | ${fmtPoints(m.points)} | ${status} | ${flags.join('; ') || '—'} |`,
    )
  }
  lines.push('')

  lines.push('## Simulated patient gaps')
  lines.push('')
  if (changedMeasures.length === 0) {
    lines.push('No patient gaps are simulated in this scenario.')
  } else {
    lines.push('| Measure | Patients simulated | Baseline points | Current points | Baseline rate | Current rate |')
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

  lines.push('## Best next step')
  lines.push('')
  if (roi.best) {
    const best = roi.best
    const closures = best.closuresForOnePoint ?? best.closuresForHalfPoint ?? 1
    const deltaText =
      best.closuresForOnePoint !== null
        ? best.compositeDeltaAtOnePoint
        : best.compositeDeltaAtHalfPoint
    lines.push(`- **Measure ${best.measureId ?? 'Unknown'} — ${best.title}**`)
    lines.push(`- ${humanizeReason(best.reason)}`)
    lines.push(
      `- Suggested move: simulate ${closures} patient gap${closures === 1 ? '' : 's'} for about +${(deltaText ?? 0).toFixed(2)} score points.`,
    )
    lines.push(`- Remaining patient gaps on this measure: ${best.maxClosuresRemaining}.`)
  } else {
    lines.push(humanizeReason(roi.bestReason))
  }
  const alternatives = roi.entries
    .filter((e) => e.status === 'opportunity' && e !== roi.best && e.compositePerClosure !== null && e.compositePerClosure > 0)
    .sort((a, b) => (b.compositePerClosure ?? 0) - (a.compositePerClosure ?? 0))
    .slice(0, 5)
  if (alternatives.length > 0) {
    lines.push('')
    lines.push('Other measures to consider (ranked by score points per patient gap):')
    lines.push('')
    for (const alt of alternatives) {
      const clos = alt.closuresForOnePoint ?? alt.closuresForHalfPoint ?? 1
      lines.push(`- ${alt.measureId ?? '—'} ${alt.title}: ${clos} patient gap(s) → ${humanizeReason(alt.reason)}`)
    }
  }
  lines.push('')

  lines.push('## File check')
  lines.push('')
  lines.push(
    `Issues to fix first: ${blockers.length} · Review: ${warnings.length} · Passed: ${findings.length - blockers.length - warnings.length}`,
  )
  lines.push('')
  if (blockers.length > 0) {
    lines.push('### Fix before uploading to CMS')
    lines.push('')
    for (const f of blockers) {
      const display = humanizeFinding(f)
      lines.push(
        `- **${display.title}**${display.measureId ? ` (Measure ${display.measureId})` : ''} — ${display.detail} Fix: ${display.fixHint}`,
      )
    }
    lines.push('')
  }
  if (warnings.length > 0) {
    lines.push('### Review these warnings')
    lines.push('')
    for (const f of warnings) {
      const display = humanizeFinding(f)
      lines.push(
        `- **${display.title}**${display.measureId ? ` (Measure ${display.measureId})` : ''} — ${display.detail} Next step: ${display.fixHint}`,
      )
    }
    lines.push('')
  }
  if (blockers.length === 0 && warnings.length === 0) {
    lines.push('No issues to fix or warnings to review in this file check.')
    lines.push('')
  }

  lines.push(`## What changes in ${meta.nextMeasureYear}`)
  lines.push('')
  if (readiness) {
    lines.push(friendlyReadinessSummary(readiness))
    lines.push('')
    for (const flag of readiness.flags) {
      const display = humanizeReadinessFlag(flag, readiness)
      const source = flag.source === 'cms-data' ? 'CMS data' : 'Policy note'
      lines.push(
        `- [${source} · ${flagSeverityLabel(display.severity)}] **${display.title}** — ${display.detail}`,
      )
    }
  } else {
    lines.push(`No ${meta.nextMeasureYear} comparison was generated.`)
  }
  lines.push('')

  lines.push('## Data provenance and limitations')
  lines.push('')
  lines.push(`- Source repository: ${meta.sourceRepo} (branch ${meta.branch}, commit ${meta.commitSha ?? 'unknown'})`)
  lines.push(`- Fetched at: ${meta.fetchedAt}`)
  lines.push(`- Files: ${meta.sourceFiles.measures}, ${meta.sourceFiles.benchmarks}, ${meta.sourceFiles.comparisonMeasures}, ${meta.sourceFiles.nextMeasures}`)
  lines.push(`- ${meta.nextMeasureYear} benchmarks available in snapshot: ${meta.sourceFiles.nextBenchmarks ? 'yes' : 'not published yet'}`)
  for (const note of meta.notes) {
    lines.push(`- ${humanizeDataNote(note)}`)
  }
  lines.push('')
  lines.push(`_${DISCLAIMER}_`)
  lines.push('')

  return lines.join('\n')
}
