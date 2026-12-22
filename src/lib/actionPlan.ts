import { activeEngagementLevelFor } from '../core/piIaScorer'
import { DISCLAIMER } from './constants'
import {
  activeEngagementLabel,
  friendlyReadinessSummary,
  formatReportingPeriod,
  hiePathwayLabel,
  humanizeDataNote,
  humanizeFinding,
  humanizeReadinessFlag,
  iaMeasureStatusLabel,
  measureStatusLabel,
  piMeasureStatusLabel,
  programNameLabel,
} from './copy'
import { fmtComposite, fmtGap, fmtNumber, fmtPoints, fmtRate, fmtSignedPercent, fmtSignedUsd } from './format'
import type {
  EcqmData,
  IaScoreResult,
  MeasureSelectionReason,
  ParsedIaMeasure,
  ParsedPiMeasure,
  ParsedQrda,
  PiScoreResult,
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
  piResult?: PiScoreResult | null
  iaResult?: IaScoreResult | null
  piBaselineResult?: PiScoreResult | null
  iaBaselineResult?: IaScoreResult | null
  piManualOverride?: number | null
  iaManualOverride?: number | null
  piWhatIfActive?: boolean
  iaWhatIfActive?: boolean
  piWhatIfMeasures?: ParsedPiMeasure[]
  iaWhatIfMeasures?: ParsedIaMeasure[]
  generatedAt?: Date
}

export function planSources(input: ActionPlanInput): string {
  const { score, simulation, options } = input
  const quality = simulation.measures.some(m => m.appliedClosures !== 0) ? 'simulated' : 'file counts'
  const category = (key: 'pi' | 'ia') => {
    if (!score.categories[key].weight) return 'zero weight'
    if (input[`${key}ManualOverride`] != null) return 'manual override'
    if (input[`${key}WhatIfActive`]) return 'simulated'
    return input[`${key}Result`] ? 'provisional from file' : 'estimate'
  }
  return [
    'Hypothetical scenario',
    `Quality ${quality}`,
    `PI ${category('pi')} ${score.categories.pi.weight ? score.categories.pi.score + '%' : ''}`.trim(),
    `IA ${category('ia')} ${score.categories.ia.weight ? score.categories.ia.score + '%' : ''}`.trim(),
    score.categories.cost.weight ? `Cost estimate ${options.costScore}%` : 'Cost zero weight',
    `Assumed completeness ${options.completenessPercent}%`,
    ...Object.entries(options.coverage ?? {}).map(([id, pair]) => `${id} user coverage ${pair.reported}/${pair.eligible}`),
    options.smallPractice || options.oneActivityStatus ? 'One-activity IA scenario' : 'Standard IA scenario',
    `Weights ${score.piReweightReason} ${score.weightsUsed.quality}/${score.weightsUsed.pi}/${score.weightsUsed.ia}/${score.weightsUsed.cost}`,
    `Original modeled baseline ${fmtComposite(input.baseline.compositeScore)} with original counts, standard weights, 100% assumed coverage, PI ${input.baseline.categories.pi.score}% (${input.piBaselineResult ? 'file' : 'estimate'}), IA ${input.baseline.categories.ia.score}% (${input.iaBaselineResult ? 'file' : 'estimate'}), Cost ${input.baseline.categories.cost.score}% (estimate)`,
  ].join(' · ')
}

export function selectionColumnLabel(reason: MeasureSelectionReason, rank: number | null, inTopSix: boolean): string {
  switch (reason) {
    case 'outcome-required':
      return `Yes (#${rank} · Outcome)`
    case 'high-priority-fallback':
      return `Yes (#${rank} · High priority)`
    case 'top-score':
      return inTopSix ? `Yes (#${rank})` : 'No'
    case 'displaced-by-requirement':
      return 'No (Displaced)'
    case 'not-selected-rank':
    default:
      return inTopSix ? `Yes (#${rank})` : 'No (Backup)'
  }
}

export function humanizeReason(reason: string): string {
  return reason
    .replace(/eMeasureUuids?/g, (match) => (match.endsWith('s') ? 'measure UUIDs' : 'measure UUID'))
    .replaceAll('closure(s)', 'patient gap(s)')
    .replaceAll('composite point(s)', 'score point(s)')
    .replaceAll('composite points', 'score points')
    .replaceAll('composite score', 'score')
}

export function flagSeverityLabel(severity: ReadinessFlag['severity']): string {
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
    piResult = null,
    iaResult = null,
    piManualOverride = null,
    iaManualOverride = null,
    piWhatIfActive = false,
    iaWhatIfActive = false,
    piWhatIfMeasures,
    iaWhatIfMeasures,
    generatedAt = new Date(),
  } = input
  const meta = data._meta
  const threshold = score.threshold
  const delta = score.compositeScore - baseline.compositeScore
  const blockers = findings.filter((f) => f.severity === 'fail')
  const warnings = findings.filter((f) => f.severity === 'warn')
  const revenueImpact = score.paymentAdjustmentPercent === null ? null : (partBRevenue * score.paymentAdjustmentPercent) / 100
  const changedMeasures = simulation.measures.filter((m) => m.appliedClosures > 0)

  const lines: string[] = []

  lines.push('# QPPulse action plan')
  lines.push('')
  lines.push(`> ${DISCLAIMER}`)
  lines.push('')
  lines.push(`- Generated: ${generatedAt.toISOString()}`)
  lines.push(`- Source file: ${sourceName}`)
  if (parsed.programName) {
    lines.push(`- Reporting program: ${programNameLabel(parsed.programName)}`)
  }
  lines.push(
    `- Reporting period: ${formatReportingPeriod(parsed.reportingPeriod?.low, parsed.reportingPeriod?.high)}`,
  )
  lines.push(`- EHR Certification ID: ${parsed.ehrCertificationId ?? 'missing'}`)
  lines.push(`- Data snapshot: CMS ${meta.measureYear} eCQM benchmarks`)
  lines.push('')

  lines.push('## MIPS scenario', '', planSources(input), '', 'Individual eCQM model only. Eligibility, supporting evidence and CMS adjustments are unverified.')
  lines.push('')
  lines.push(
    `- Projected score: **${fmtComposite(score.compositeScore)} / 100** (baseline ${fmtComposite(baseline.compositeScore)}, change ${delta >= 0 ? '+' : ''}${fmtNumber(delta, 1)})`,
  )
  lines.push(
    `- Threshold ${fmtNumber(threshold, 1)}: ${score.gapToThreshold === 0 ? 'At threshold' : `${fmtGap(score.gapToThreshold)} points ${score.aboveThreshold ? 'above' : 'below'}`}`,
  )
  lines.push(`- 2028 Medicare payment scenario: **${score.paymentAdjustmentPercent === null ? 'Positive adjustment subject to CMS scaling' : fmtSignedPercent(score.paymentAdjustmentPercent, 2)}**`)
  if (revenueImpact !== null) lines.push(
    `- Illustrative impact on covered Part B services on ${partBRevenue.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })}: **${fmtSignedUsd(revenueImpact)} / year**`,
  )
  const qSel = score.qualitySelection
  const requiredMeasure = qSel.requiredMeasureKey
    ? simulation.measures.find((m) => m.scoreKey === qSel.requiredMeasureKey)
    : null
  const displacedMeasures = qSel.displacedByRequirementKeys
    .map((key) => simulation.measures.find((m) => m.scoreKey === key))
    .filter((m): m is (typeof simulation.measures)[number] => Boolean(m))
  const qualityCountText = qSel.missingOutcomeOrHighPriority
    ? `${qSel.countedCount} counted + 1 missing required slot (0 pts)`
    : `${qSel.countedCount} counted`
  if (score.smallPracticeBonus > 0) {
    const bonusNote =
      score.qualityRawPoints + score.smallPracticeBonus > score.qualityMaxPoints
        ? `${fmtNumber(score.qualityRawPoints, 1)} measure pts + ${score.smallPracticeBonus} small-practice bonus, capped at ${score.qualityMaxPoints}`
        : `${fmtNumber(score.qualityRawPoints, 1)} measure pts + ${score.smallPracticeBonus} small-practice bonus`
    lines.push(
      `- Quality: ${fmtNumber(score.qualityTotalWithBonus, 1)} / ${score.qualityMaxPoints} points (${bonusNote}; ${qualityCountText}${qSel.extraCount > 0 ? `, ${qSel.extraCount} backup` : ''}; category score ${fmtNumber(score.qualityCategoryScore, 1)})`,
    )
  } else {
    lines.push(
      `- Quality: ${fmtNumber(score.qualityRawPoints, 1)} / ${score.qualityMaxPoints} points (${qualityCountText}${qSel.extraCount > 0 ? `, ${qSel.extraCount} backup` : ''}; category score ${fmtNumber(score.qualityCategoryScore, 1)})`,
    )
  }
  if (qSel.missingOutcomeOrHighPriority) {
    lines.push(
      '- Quality selection rule: **Missing outcome or high-priority measure** — at most 5 measures count and 1 slot scores 0.',
    )
  } else if (qSel.usedHighPriorityFallback && requiredMeasure) {
    lines.push(
      `- Quality selection rule: High-priority measure ${requiredMeasure.measureId ?? requiredMeasure.uuid} fills the required slot (no outcome measure in file).`,
    )
  } else if (requiredMeasure) {
    lines.push(
      `- Quality selection rule: Outcome measure ${requiredMeasure.measureId ?? requiredMeasure.uuid} fills the required slot.`,
    )
  }
  if (displacedMeasures.length > 0 && requiredMeasure) {
    const moved = displacedMeasures.map((m) => `Measure ${m.measureId ?? m.uuid}`).join(', ')
    lines.push(
      `- Selection adjustment: Kept Measure ${requiredMeasure.measureId ?? requiredMeasure.uuid} (${qSel.hasOutcomeMeasure ? 'outcome' : 'high priority'}) and moved ${moved} out of the top 6.`,
    )
  }
  const weightModeNote =
    score.piReweightReason === 'small-practice-auto'
      ? ' (auto-reweighted for small practice without a qualifying PI submission)'
      : score.piReweightReason === 'small-practice-pi-submitted'
        ? ' (standard weights kept assuming a qualifying PI submission)'
        : score.piReweightReason === 'custom'
          ? ' (custom weights)'
          : ''
  lines.push(
    `- Category weights used: Quality ${score.categories.quality.weight}% · PI ${score.categories.pi.weight}% · IA ${score.categories.ia.weight}% · Cost ${score.categories.cost.weight}%${weightModeNote}${score.weightsNormalized ? ' (adjusted to total 100%)' : ''}`,
  )
  lines.push(
    `- Small-practice mode: ${options.smallPractice ? `On (3-point floor${score.smallPracticeBonus > 0 ? `, +${score.smallPracticeBonus} Quality bonus` : ''}, 1 IA activity)` : 'Off'}`,
  )
  lines.push(
    `- Assumed data completeness: ${options.completenessPercent}% (CMS minimum ${meta.dataCompletenessThreshold}%)`,
  )
  lines.push('')

  lines.push('## Score by category')
  lines.push('')
  lines.push('| Category | Score | Weight | Weighted points |')
  lines.push('| --- | ---: | ---: | ---: |')
  lines.push(`| Quality | ${fmtNumber(score.categories.quality.score, 1)} | ${score.categories.quality.weight}% | ${fmtNumber(score.categories.quality.weightedPoints, 1)} |`)
  lines.push(`| Promoting Interoperability | ${score.categories.pi.weight === 0 ? 'N/A' : fmtNumber(score.categories.pi.score, 1)} | ${score.categories.pi.weight}% | ${fmtNumber(score.categories.pi.weightedPoints, 1)} |`)
  lines.push(`| Improvement Activities | ${score.categories.ia.weight === 0 ? 'N/A' : fmtNumber(score.categories.ia.score, 1)} | ${score.categories.ia.weight}% | ${fmtNumber(score.categories.ia.weightedPoints, 1)} |`)
  lines.push(`| Cost | ${score.categories.cost.weight === 0 ? 'N/A' : fmtNumber(score.categories.cost.score, 1)} | ${score.categories.cost.weight}% | ${fmtNumber(score.categories.cost.weightedPoints, 1)} |`)
  lines.push('')

  lines.push('## Measure scores')
  lines.push('')
  lines.push('| In top 6 | Measure | Measure ID | CMS ID | Rate | Eligible patients | Numerator cases | Points | Status | Notes |')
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
      `| ${selectionColumnLabel(m.selectionReason, m.rank, m.inTopSix)} | ${m.title.replaceAll('|', '/')} | ${m.measureId ?? '—'} | ${m.cmsId ?? '—'} | ${fmtRate(m.ratePercent)} | ${m.eligible ?? '—'} | ${m.populations.NUMER ?? '—'} | ${fmtPoints(m.points)} | ${status} | ${flags.join('; ') || '—'} |`,
    )
  }
  lines.push('')

  if (parsed.piSectionPresent && piResult) {
    const piSource = piWhatIfActive && piWhatIfMeasures ? piWhatIfMeasures : parsed.piMeasures
    const parsedPiById = new Map(piSource.map((m) => [m.measureId, m]))
    const hieLabel = hiePathwayLabel(piResult.hiePathway)
    lines.push('## Promoting Interoperability (PI)')
    lines.push('')
    lines.push(
      `- ${piWhatIfActive ? 'Score (What-if simulation)' : 'Provisional from file'}: **${fmtNumber(piResult.effectiveScore, 1)} / 100** (${fmtNumber(piResult.rawEarnedPoints, 1)} base${piResult.bonusPoints > 0 ? ` + ${fmtNumber(piResult.bonusPoints, 1)} pts bonus` : ''})`,
    )
    if (piWhatIfActive) {
      lines.push('- What-if simulation: Preview only — original EHR file is unchanged.')
    }
    if (piManualOverride !== null) {
      lines.push(`- Simulator override used: **${fmtNumber(piManualOverride, 1)} / 100**`)
    }
    lines.push(
      `- Reporting period: ${formatReportingPeriod(parsed.piReportingPeriod?.low, parsed.piReportingPeriod?.high)}${piResult.reportingDays !== null ? ` (${piResult.reportingDays} days)` : ''}`,
    )
    if (hieLabel) {
      lines.push(`- HIE option: ${hieLabel}`)
    }
    if (piResult.zeroScoreRisk) {
      const reasons: string[] = []
      if (piResult.failedRequiredIds.length > 0) reasons.push(`not met: ${piResult.failedRequiredIds.join(', ')}`)
      if (piResult.missingRequiredIds.length > 0) reasons.push(`missing: ${piResult.missingRequiredIds.join(', ')}`)
      lines.push(
        `- **Zero-score risk**: CMS scores 0 because required check(s) are ${reasons.join('; ')} (${fmtNumber(Math.min(100, piResult.rawEarnedPoints + piResult.bonusPoints), 1)} pts earned before check).`,
      )
    }
    if (piResult.notes.length > 0) {
      lines.push('- Notes:')
      for (const note of piResult.notes) {
        lines.push(`  - ${note}`)
      }
    }
    lines.push('')
    lines.push('| Measure | ID | Result | Status | Points |')
    lines.push('| --- | --- | --- | --- | ---: |')
    for (const item of piResult.items) {
      const raw = parsedPiById.get(item.measureId)
      const level = activeEngagementLabel(activeEngagementLevelFor(item.measureId))
      const measureTitle = `${item.title.replaceAll('|', '/')}${level && !item.title.includes(level.label) ? ` (${level.label})` : ''}`
      const resultText =
        raw?.kind === 'proportion' && raw.numerator !== undefined && raw.denominator !== undefined
          ? `${raw.numerator} of ${raw.denominator}${item.ratePercent !== null ? ` (${fmtNumber(item.ratePercent, 1)}%)` : ''}`
          : raw?.valueBool === true
            ? 'Yes'
            : raw?.valueBool === false
              ? 'No'
              : 'Missing'
      const ptsText =
        item.maxPoints > 0
          ? `${fmtNumber(item.earnedPoints, 1)} / ${fmtNumber(item.maxPoints, 1)}`
          : '—'
      lines.push(
        `| ${measureTitle} | ${item.measureId} | ${resultText} | ${piMeasureStatusLabel(item.status)} | ${ptsText} |`,
      )
    }
    lines.push('')
  }

  if (parsed.iaSectionPresent && iaResult) {
    const iaSource = iaWhatIfActive && iaWhatIfMeasures ? iaWhatIfMeasures : parsed.iaMeasures
    const parsedIaById = new Map(iaSource.map((m) => [m.measureId, m]))
    lines.push('## Improvement Activities (IA)')
    lines.push('')
    lines.push(
      `- ${iaWhatIfActive ? 'Score (What-if simulation)' : 'Provisional from file'}: **${fmtNumber(iaResult.score, 1)} / 100** (${iaResult.attestedCount} of ${iaResult.requiredCount} required${options.smallPractice ? ', small practice' : ''})`,
    )
    if (iaWhatIfActive) {
      lines.push('- What-if simulation: Preview only — original EHR file is unchanged.')
    }
    if (iaManualOverride !== null) {
      lines.push(`- Simulator override used: **${fmtNumber(iaManualOverride, 1)} / 100**`)
    }
    lines.push(
      `- Reporting period: ${formatReportingPeriod(parsed.iaReportingPeriod?.low, parsed.iaReportingPeriod?.high)}${iaResult.reportingDays !== null ? ` (${iaResult.reportingDays} days)` : ''}`,
    )
    if (iaResult.notes.length > 0) {
      lines.push('- Notes:')
      for (const note of iaResult.notes) {
        lines.push(`  - ${note}`)
      }
    }
    lines.push('')
    lines.push('| Activity | ID | Attested | Status |')
    lines.push('| --- | --- | --- | --- |')
    for (const item of iaResult.items) {
      const raw = parsedIaById.get(item.measureId)
      const attestedText = raw?.valueBool === true ? 'Yes' : raw?.valueBool === false ? 'No' : 'Missing'
      lines.push(
        `| ${item.title.replaceAll('|', '/')} | ${item.measureId} | ${attestedText} | ${iaMeasureStatusLabel(item.status)} |`,
      )
    }
    lines.push('')
  }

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
  lines.push(`- ${meta.nextMeasureYear} benchmarks available in snapshot: ${meta.sourceFiles.nextBenchmarks ? 'yes' : 'absent from snapshot'}`)
  for (const note of meta.notes) {
    lines.push(`- ${humanizeDataNote(note)}`)
  }
  lines.push('')
  lines.push(`_${DISCLAIMER}_`)
  lines.push('')

  return lines.join('\n')
}
