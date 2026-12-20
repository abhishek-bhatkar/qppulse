import { activeEngagementLevelFor } from '../core/piIaScorer'
import type {
  IaMeasureScoreItem,
  MeasureScore,
  ParsedIaMeasure,
  ParsedPiMeasure,
  PiMeasureScoreItem,
  SimulatedMeasure,
} from '../core/types'
import { selectionColumnLabel, type ActionPlanInput } from './actionPlan'
import { DISCLAIMER } from './constants'
import {
  activeEngagementLabel,
  humanizeFinding,
  iaMeasureStatusLabel,
  measureStatusLabel,
  piMeasureStatusLabel,
  programNameLabel,
} from './copy'
import { fmtComposite, fmtNumber, fmtRate, fmtSignedPercent } from './format'

const WORKLIST_HEADERS = [
  'Category',
  'Measure ID',
  'CMS / Alt ID',
  'Title',
  'Selection / Engagement',
  'Status',
  'Current Result',
  'Eligible / Required',
  'Current Pts',
  'Max Pts',
  'Simulated Change',
  'Simulated Pts',
  'Est. Composite Gain',
  'Action / Notes',
] as const

type CsvCell = string | number | boolean | null | undefined

function csvRow(cells: readonly CsvCell[]): string {
  return cells
    .map((cell) =>
      typeof cell === 'string' ? cell.replace(/\r\n?|\n/g, ' ').replace(/\s+/g, ' ').trim() : cell,
    )
    .map(sanitizeCsvCell)
    .join(',')
}

function roundNumber(value: number, digits = 2): number {
  if (!Number.isFinite(value)) return 0
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

/**
 * Safe RFC-4180 CSV cell. Keeps finite JS numbers as sortable numbers,
 * neutralizes spreadsheet formula leads, and quotes when needed.
 */
export function sanitizeCsvCell(value: CsvCell): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'

  let text = value
  if (/^[\s]*[=+\-@]|^[\t\r]/.test(text)) {
    text = `'${text}`
  }
  if (/[",\n\r]/.test(text)) {
    text = `"${text.replaceAll('"', '""')}"`
  }
  return text
}

function qualityStatusAction(m: MeasureScore, measureYear: number, completenessThreshold: number): string {
  switch (m.status) {
    case 'no-benchmark':
      return `No CMS ${measureYear} EHR benchmark for this measure — closing gaps does not add points.`
    case 'below-case-minimum':
      return 'Fewer than 20 eligible patients — below the case minimum.'
    case 'incomplete-data':
      return `Assumed data completeness below ${completenessThreshold}% — raise completeness before points count.`
    case 'ambiguous-multi-strata':
      return 'Multiple entries share this measure — counts are kept separate and not scored.'
    case 'unknown-measure':
      return `Not in the CMS ${measureYear} quality measure list.`
    case 'zero-denominator':
      return 'No eligible patients remain after exclusions and exceptions.'
    case 'invalid-counts':
      return 'Patient counts must be whole numbers.'
    default:
      return ''
  }
}

function piResultText(raw: ParsedPiMeasure | undefined, item: PiMeasureScoreItem): string {
  if (!raw) return 'Missing'
  if (raw.kind === 'proportion') {
    if (raw.numerator !== undefined && raw.denominator !== undefined) {
      const pct = item.ratePercent !== null ? ` (${fmtNumber(item.ratePercent, 1)}%)` : ''
      return `${raw.numerator} of ${raw.denominator}${pct}`
    }
    return 'Missing'
  }
  if (raw.valueBool === true) return 'Yes'
  if (raw.valueBool === false) return 'No'
  return 'Missing'
}

function iaResultText(item: IaMeasureScoreItem): string {
  if (item.attested === true) return 'Yes'
  if (item.attested === false) return 'No'
  return 'Missing'
}

function piRawChanged(current: ParsedPiMeasure | undefined, baseline: ParsedPiMeasure | undefined): boolean {
  if (!current && !baseline) return false
  if (!current || !baseline) return true
  if (current.kind !== baseline.kind) return true
  if (current.kind === 'proportion') {
    return current.numerator !== baseline.numerator || current.denominator !== baseline.denominator
  }
  return current.valueBool !== baseline.valueBool
}

function iaRawChanged(current: ParsedIaMeasure | undefined, baseline: ParsedIaMeasure | undefined): boolean {
  if (!current && !baseline) return false
  if (!current || !baseline) return true
  return current.valueBool !== baseline.valueBool
}

function piRole(item: PiMeasureScoreItem): string {
  if (item.isRequired) return 'Required'
  if (item.isBonus) return 'Bonus'
  if (/_EX_/.test(item.measureId) || item.title.endsWith('Exclusion')) return 'Exclusion'
  return 'Optional'
}

/**
 * Build a spreadsheet-ready CSV worklist from the current simulated state.
 * Includes a UTF-8 BOM so Excel reads punctuation cleanly, and uses CRLF rows.
 */
export function buildActionPlanCsv(input: ActionPlanInput): string {
  const {
    sourceName,
    parsed,
    findings,
    score,
    baseline,
    simulation,
    roi,
    data,
    options,
    piResult = null,
    iaResult = null,
    piBaselineResult = null,
    iaBaselineResult = null,
    piWhatIfActive = false,
    iaWhatIfActive = false,
    piWhatIfMeasures,
    iaWhatIfMeasures,
  } = input
  const meta = data._meta
  const threshold = score.threshold
  const delta = score.compositeScore - baseline.compositeScore
  const hasQualityClosures = simulation.measures.some((m) => m.appliedClosures > 0)
  const whatIfActive = piWhatIfActive || iaWhatIfActive || hasQualityClosures
  const rows: string[] = []

  /* --------------------------- Top metadata block -------------------------- */

  const weightModeNote =
    score.piReweightReason === 'small-practice-auto'
      ? ' · PI reweighted for small practice'
      : score.piReweightReason === 'custom'
        ? ' · custom'
        : ''
  rows.push(csvRow(['Report', 'QPPulse action plan']))
  rows.push(csvRow(['Disclaimer', DISCLAIMER]))
  rows.push(csvRow(['File', sourceName]))
  rows.push(csvRow(['Program', parsed.programName ? programNameLabel(parsed.programName) : 'Not listed']))
  rows.push(
    csvRow([
      'Composite Score',
      `${fmtComposite(score.compositeScore)} / 100 (baseline ${fmtComposite(baseline.compositeScore)}, change ${delta >= 0 ? '+' : ''}${fmtNumber(delta, 1)})`,
    ]),
  )
  rows.push(csvRow(['Threshold', fmtNumber(threshold, 1)]))
  rows.push(
    csvRow([
      'Status',
      `${score.aboveThreshold ? 'Above' : 'Below'} threshold by ${fmtNumber(Math.abs(score.gapToThreshold), 1)} points`,
    ]),
  )
  rows.push(
    csvRow([
      'Payment Adj.',
      // CSV keeps ASCII "-" so spreadsheet cells stay parseable.
      fmtSignedPercent(score.paymentAdjustmentPercent, 3).replaceAll('\u2212', '-'),
    ]),
  )
  rows.push(
    csvRow([
      'Category Weights',
      `Quality ${score.categories.quality.weight}% · PI ${score.categories.pi.weight}% · IA ${score.categories.ia.weight}% · Cost ${score.categories.cost.weight}%${weightModeNote}${score.weightsNormalized ? ' (adjusted to 100%)' : ''}`,
    ]),
  )
  rows.push(
    csvRow([
      'Small Practice',
      options.smallPractice
        ? `On (3-point floor${score.smallPracticeBonus > 0 ? `, +${score.smallPracticeBonus} Quality bonus` : ''}, 1 IA activity)`
        : 'Off',
    ]),
  )
  rows.push(
    csvRow([
      'Data Source',
      whatIfActive ? 'Includes what-if simulations — not official EHR/CMS submission data' : 'Original file',
    ]),
  )

  rows.push('')
  rows.push(csvRow(WORKLIST_HEADERS))

  /* --------------------------------- Quality -------------------------------- */

  const qSel = score.qualitySelection
  const displacedKeys = new Set(qSel.displacedByRequirementKeys)
  const baselineByKey = new Map(baseline.measureScores.map((m) => [m.scoreKey, m]))
  const weightsSum =
    score.weightsUsed.quality +
    score.weightsUsed.pi +
    score.weightsUsed.ia +
    score.weightsUsed.cost
  const qualityShare = score.weightsUsed.quality / (weightsSum > 0 ? weightsSum : 100)
  const qualityAtCap =
    score.qualityTotalWithBonus >= score.qualityMaxPoints &&
    baseline.qualityTotalWithBonus >= baseline.qualityMaxPoints
  const roiBest = roi.best

  const topSix = simulation.measures
    .filter((m) => m.inTopSix)
    .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
  const backups = simulation.measures.filter((m) => !m.inTopSix)

  const qualityRow = (m: SimulatedMeasure): string => {
    const base = baselineByKey.get(m.scoreKey)
    const basePoints = base?.points ?? m.points
    const deltaPoints = m.points - basePoints
    const maxPoints = m.isCapped ? 7 : 10
    const compositeGain =
      m.appliedClosures > 0 && !qualityAtCap
        ? roundNumber(deltaPoints * (100 / score.qualityMaxPoints) * qualityShare, 2)
        : 0
    const currentResult =
      m.ratePercent !== null
        ? `${m.populations.NUMER ?? '—'} of ${m.eligible ?? '—'} (${fmtRate(m.ratePercent)})`
        : '—'
    const simulatedChange =
      m.appliedClosures > 0
        ? `${m.isInverse ? 'Reduce' : 'Close'} ${m.appliedClosures} patient gap${m.appliedClosures === 1 ? '' : 's'}`
        : ''

    const noteParts: string[] = []
    if (m.status !== 'scored') {
      const statusNote = qualityStatusAction(m, meta.measureYear, meta.dataCompletenessThreshold)
      if (statusNote) noteParts.push(statusNote)
    }
    if (m.isInverse) noteParts.push('Lower rate earns a higher score')
    if (m.isCapped) {
      noteParts.push(m.cappedByToppedOut ? 'Capped at 7.0 points by topped-out cap' : 'Capped at 7.0 points')
    } else if (m.isToppedOut) {
      noteParts.push('Topped out; cap removed')
    }
    if (displacedKeys.has(m.scoreKey)) {
      noteParts.push('Moved out of top 6 to keep required outcome or high-priority measure')
    }
    if (roiBest?.scoreKey === m.scoreKey) {
      const bestClosures = roiBest.closuresForOnePoint ?? roiBest.closuresForHalfPoint
      const bestDelta =
        roiBest.closuresForOnePoint !== null
          ? roiBest.compositeDeltaAtOnePoint
          : roiBest.compositeDeltaAtHalfPoint
      if (bestClosures !== null) {
        noteParts.push(
          `Best next step: ${bestClosures} patient gap${bestClosures === 1 ? '' : 's'} for about +${fmtNumber(bestDelta ?? 0, 1)} score points`,
        )
      }
    }

    return csvRow([
      'Quality',
      m.measureId ?? '',
      m.cmsId ?? '',
      m.title,
      selectionColumnLabel(m.selectionReason, m.rank, m.inTopSix),
      m.status === 'scored' ? 'Scored' : measureStatusLabel(m.status),
      currentResult,
      m.eligible ?? '',
      roundNumber(basePoints, 2),
      maxPoints,
      simulatedChange,
      roundNumber(m.points, 2),
      compositeGain,
      noteParts.join(' · '),
    ])
  }

  for (const m of topSix) rows.push(qualityRow(m))

  if (qSel.missingOutcomeOrHighPriority) {
    rows.push(
      csvRow([
        'Quality',
        '',
        '',
        'Empty required slot — missing outcome or high-priority measure',
        'Empty required slot',
        'Not counted',
        'No outcome or high-priority measure in this file. Add one to unlock the 10-point slot.',
        '1 slot',
        0,
        10,
        '',
        0,
        0,
        'Add an outcome measure (preferred) or high-priority measure to unlock this slot.',
      ]),
    )
  }

  for (const m of backups) rows.push(qualityRow(m))

  /* ----------------------- Promoting Interoperability ---------------------- */

  if (parsed.piSectionPresent && piResult) {
    const piSource = piWhatIfActive && piWhatIfMeasures ? piWhatIfMeasures : parsed.piMeasures
    const currentById = new Map(piSource.map((m) => [m.measureId, m]))
    const baselineById = new Map(parsed.piMeasures.map((m) => [m.measureId, m]))
    const baselinePiItemById = new Map((piBaselineResult?.items ?? []).map((i) => [i.measureId, i]))

    for (const item of piResult.items) {
      const raw = currentById.get(item.measureId)
      const baseRaw = baselineById.get(item.measureId)
      const baseItem = baselinePiItemById.get(item.measureId)
      const level = activeEngagementLabel(activeEngagementLevelFor(item.measureId))
      const title =
        level && !item.title.includes(level.label) ? `${item.title} (${level.label})` : item.title
      const changed = piWhatIfActive && piRawChanged(raw, baseRaw)
      const currentPoints = roundNumber(baseItem ? baseItem.earnedPoints : item.earnedPoints, 2)
      const simulatedPoints = roundNumber(item.earnedPoints, 2)

      rows.push(
        csvRow([
          'PI',
          item.measureId,
          '',
          title,
          piRole(item),
          piMeasureStatusLabel(item.status),
          piResultText(raw, item),
          '',
          currentPoints,
          roundNumber(item.maxPoints, 2),
          changed ? 'What-if simulated' : '',
          changed ? simulatedPoints : '',
          '',
          item.note ?? '',
        ]),
      )
    }

    const totalNotes: string[] = [
      `Base ${fmtNumber(piResult.rawEarnedPoints, 1)} pts${piResult.bonusPoints > 0 ? ` + ${fmtNumber(piResult.bonusPoints, 1)} bonus` : ''}`,
    ]
    if (piResult.zeroScoreRisk) {
      const reasons: string[] = []
      if (piResult.failedRequiredIds.length > 0) {
        reasons.push(`not met: ${piResult.failedRequiredIds.join(', ')}`)
      }
      if (piResult.missingRequiredIds.length > 0) {
        reasons.push(`missing: ${piResult.missingRequiredIds.join(', ')}`)
      }
      totalNotes.push(
        `Zero-score risk — required check(s) ${reasons.join('; ') || 'not met'} (${fmtNumber(Math.min(100, piResult.rawEarnedPoints + piResult.bonusPoints), 1)} pts earned before check)`,
      )
    }

    const baselinePiScore = roundNumber(
      piBaselineResult ? piBaselineResult.effectiveScore : piResult.effectiveScore,
      2,
    )
    const simulatedPiScore = roundNumber(piResult.effectiveScore, 2)

    rows.push(
      csvRow([
        'PI',
        '',
        '',
        'PI Total',
        'Summary',
        piResult.zeroScoreRisk ? 'Zero-score risk' : 'Summary',
        `${fmtNumber(piResult.effectiveScore, 1)} / 100`,
        '',
        baselinePiScore,
        roundNumber(piResult.maxPoints, 2),
        piWhatIfActive ? 'What-if simulated' : '',
        piWhatIfActive ? simulatedPiScore : '',
        '',
        totalNotes.join(' · '),
      ]),
    )
  }

  /* -------------------------- Improvement Activities ----------------------- */

  if (parsed.iaSectionPresent && iaResult) {
    const iaSource = iaWhatIfActive && iaWhatIfMeasures ? iaWhatIfMeasures : parsed.iaMeasures
    const currentById = new Map(iaSource.map((m) => [m.measureId, m]))
    const baselineById = new Map(parsed.iaMeasures.map((m) => [m.measureId, m]))

    for (const item of iaResult.items) {
      const raw = currentById.get(item.measureId)
      const baseRaw = baselineById.get(item.measureId)
      const changed = iaWhatIfActive && iaRawChanged(raw, baseRaw)

      rows.push(
        csvRow([
          'IA',
          item.measureId,
          '',
          item.title,
          '',
          iaMeasureStatusLabel(item.status),
          iaResultText(item),
          '',
          '',
          '',
          changed ? 'What-if simulated' : '',
          '',
          '',
          '',
        ]),
      )
    }

    const knownAttested = iaResult.items.filter((i) => !i.isUnknown && i.attested === true).length
    const extraIaCount = Math.max(0, iaResult.attestedCount - knownAttested)

    const baselineIaScore = roundNumber(
      iaBaselineResult ? iaBaselineResult.score : iaResult.score,
      2,
    )
    const simulatedIaScore = roundNumber(iaResult.score, 2)

    rows.push(
      csvRow([
        'IA',
        '',
        '',
        'IA Total',
        'Summary',
        iaResult.meetsRequirement ? 'Requirement met' : 'More activities needed',
        `${iaResult.attestedCount} of ${iaResult.requiredCount} required`,
        `${iaResult.requiredCount} required`,
        baselineIaScore,
        100,
        iaWhatIfActive ? 'What-if simulated' : '',
        iaWhatIfActive ? simulatedIaScore : '',
        '',
        iaResult.meetsRequirement
          ? `Score ${fmtNumber(iaResult.score, 1)} / 100`
          : `Score ${fmtNumber(iaResult.score, 1)} / 100 — attest to at least ${iaResult.requiredCount} required ${iaResult.requiredCount === 1 ? 'activity' : 'activities'}.`,
      ]),
    )

    if (extraIaCount > 0) {
      rows.push(
        csvRow([
          'IA',
          '',
          '',
          'Extra simulated activities',
          'What-if preview',
          'Simulated',
          `${extraIaCount} extra simulated ${extraIaCount === 1 ? 'activity' : 'activities'}`,
          '',
          '',
          '',
          'What-if simulated',
          '',
          '',
          'What-if preview only — not in file or CMS JSON export.',
        ]),
      )
    }
  }

  /* -------------------------------- File check ----------------------------- */

  for (const finding of findings) {
    if (finding.severity !== 'fail' && finding.severity !== 'warn') continue
    const display = humanizeFinding(finding)
    rows.push(
      csvRow([
        'File Check',
        display.measureId ?? '',
        '',
        display.title,
        '',
        finding.severity === 'fail' ? 'Fix first' : 'Review',
        display.detail,
        '',
        '',
        '',
        '',
        '',
        '',
        display.fixHint,
      ]),
    )
  }

  return `\uFEFF${rows.join('\r\n')}\r\n`
}
