import { describe, expect, it } from 'vitest'
import { applyIaWhatIf, applyPiWhatIf, scoreIa, scorePi } from '../../core/piIaScorer'
import { parseQrda } from '../../core/qrdaParser'
import { buildReadinessReport } from '../../core/readiness2027'
import {
  DEFAULT_SCORING_OPTIONS,
  DEFAULT_WEIGHTS,
  type ScoringMeasureInput,
} from '../../core/scorer'
import { rankRoi, simulate } from '../../core/simulator'
import type {
  EcqmData,
  IaWhatIfOverrides,
  ParsedMeasure,
  PiWhatIfOverrides,
  ScoringOptions,
  SimulationAdjustment,
} from '../../core/types'
import { validateQrda } from '../../core/validator'
import { cmsData, piIaData, sampleXml } from '../../core/__tests__/fixtures'
import type { ActionPlanInput } from '../actionPlan'
import { DISCLAIMER } from '../constants'
import { buildActionPlanCsv, sanitizeCsvCell } from '../exportCsv'

const HEADER = [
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
]

interface BuildOptions {
  completenessPercent?: number
  adjustments?: SimulationAdjustment
  piWhatIf?: PiWhatIfOverrides
  iaWhatIf?: IaWhatIfOverrides
  filterMeasures?: (measure: ParsedMeasure) => boolean
  dataTransform?: (data: EcqmData) => EcqmData
}

function buildInput(fileName: string, opts: BuildOptions = {}): ActionPlanInput {
  const parsedBase = parseQrda(sampleXml(fileName))
  expect(parsedBase.ok).toBe(true)
  const parsed = opts.filterMeasures
    ? { ...parsedBase, measures: parsedBase.measures.filter(opts.filterMeasures) }
    : parsedBase
  const inputs: ScoringMeasureInput[] = parsed.measures.map((m) => ({
    eMeasureUuid: m.eMeasureUuid,
    populations: m.populations,
    ambiguous: m.ambiguous,
  }))

  const piBaselineResult = parsed.piSectionPresent
    ? scorePi(parsed.piMeasures, piIaData, {
        sectionPresent: parsed.piSectionPresent,
        reportingPeriod: parsed.piReportingPeriod,
      })
    : null
  const piApplied = opts.piWhatIf
    ? applyPiWhatIf(parsed.piMeasures, opts.piWhatIf)
    : { measures: parsed.piMeasures, simulatedIds: [], hasChanges: false }
  const piResult = parsed.piSectionPresent
    ? piApplied.hasChanges
      ? scorePi(piApplied.measures, piIaData, {
          sectionPresent: parsed.piSectionPresent,
          reportingPeriod: parsed.piReportingPeriod,
        })
      : piBaselineResult
    : null

  const iaBaselineResult = parsed.iaSectionPresent
    ? scoreIa(parsed.iaMeasures, piIaData, {
        sectionPresent: parsed.iaSectionPresent,
        reportingPeriod: parsed.iaReportingPeriod,
      })
    : null
  const iaApplied = opts.iaWhatIf
    ? applyIaWhatIf(parsed.iaMeasures, opts.iaWhatIf)
    : { measures: parsed.iaMeasures, simulatedIds: [], extraCount: 0, hasChanges: false }
  const iaResult = parsed.iaSectionPresent
    ? iaApplied.hasChanges
      ? scoreIa(iaApplied.measures, piIaData, {
          sectionPresent: parsed.iaSectionPresent,
          reportingPeriod: parsed.iaReportingPeriod,
          extraAttestedCount: iaApplied.extraCount,
        })
      : iaBaselineResult
    : null

  const options: ScoringOptions = {
    ...DEFAULT_SCORING_OPTIONS,
    weights: { ...DEFAULT_WEIGHTS },
    completenessPercent: opts.completenessPercent ?? 100,
    piSubmitted: parsed.piSectionPresent && parsed.piMeasures.length > 0,
    piScore: piResult ? piResult.effectiveScore : DEFAULT_SCORING_OPTIONS.piScore,
    iaScore: iaResult ? iaResult.score : DEFAULT_SCORING_OPTIONS.iaScore,
  }

  const ecqm = opts.dataTransform ? opts.dataTransform(cmsData) : cmsData
  const adjustments = opts.adjustments ?? {}
  const simulation = simulate(inputs, ecqm, adjustments, options)
  const roi = rankRoi(inputs, ecqm, adjustments, options)
  const findings = validateQrda(parsed, ecqm, {
    completenessPercent: options.completenessPercent,
    piIaData,
    smallPractice: options.smallPractice,
  })
  const readiness = parsed.ok ? buildReadinessReport(parsed, ecqm) : null

  return {
    sourceName: fileName,
    parsed,
    findings,
    score: simulation.score,
    baseline: simulation.baseline,
    simulation,
    roi,
    readiness,
    data: ecqm,
    options,
    partBRevenue: 500_000,
    piResult,
    iaResult,
    piBaselineResult,
    iaBaselineResult,
    piWhatIfActive: piApplied.hasChanges,
    iaWhatIfActive: iaApplied.hasChanges,
    piWhatIfMeasures: piApplied.hasChanges ? piApplied.measures : undefined,
    iaWhatIfMeasures: iaApplied.hasChanges ? iaApplied.measures : undefined,
    generatedAt: new Date('2026-12-20T12:00:00.000Z'),
  }
}

/** Small RFC-4180 parser used only to inspect generated output in tests. */
function parseCsv(csv: string): string[][] {
  const text = csv.startsWith('\uFEFF') ? csv.slice(1) : csv
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        cell += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\r' && text[i + 1] === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
      i += 1
    } else if (ch === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += ch
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

function tableParts(csv: string) {
  const rows = parseCsv(csv)
  const headerIndex = rows.findIndex((row) => row[0] === 'Category' && row[1] === 'Measure ID')
  expect(headerIndex).toBeGreaterThan(0)
  const meta = new Map(
    rows
      .slice(0, headerIndex)
      .filter((row) => row.length >= 2)
      .map((row) => [row[0], row[1]]),
  )
  const dataRows = rows.slice(headerIndex + 1)
  const col = (row: string[], name: string) => row[HEADER.indexOf(name)]
  const byCategory = (category: string) => dataRows.filter((row) => row[0] === category)
  return { rows, headerIndex, meta, dataRows, col, byCategory }
}

describe('sanitizeCsvCell', () => {
  it('keeps finite JS numbers as unprefixed sortable numbers', () => {
    expect(sanitizeCsvCell(42)).toBe('42')
    expect(sanitizeCsvCell(-3.3)).toBe('-3.3')
    expect(sanitizeCsvCell(-2640)).toBe('-2640')
    expect(sanitizeCsvCell(0)).toBe('0')
  })

  it('returns empty cells for null, undefined, and non-finite numbers', () => {
    expect(sanitizeCsvCell(null)).toBe('')
    expect(sanitizeCsvCell(undefined)).toBe('')
    expect(sanitizeCsvCell(Number.NaN)).toBe('')
    expect(sanitizeCsvCell(Number.POSITIVE_INFINITY)).toBe('')
    expect(sanitizeCsvCell(Number.NEGATIVE_INFINITY)).toBe('')
  })

  it('formats booleans as Yes / No', () => {
    expect(sanitizeCsvCell(true)).toBe('Yes')
    expect(sanitizeCsvCell(false)).toBe('No')
  })

  it('neutralizes spreadsheet formula leads on strings', () => {
    expect(sanitizeCsvCell('=SUM(A1)')).toBe("'=SUM(A1)")
    expect(sanitizeCsvCell('+cmd')).toBe("'+cmd")
    expect(sanitizeCsvCell('-1+1')).toBe("'-1+1")
    expect(sanitizeCsvCell('@foo')).toBe("'@foo")
    expect(sanitizeCsvCell('\t=1')).toBe("'\t=1")
    expect(sanitizeCsvCell('\r=1')).toBe(`"'\r=1"`)
    expect(sanitizeCsvCell(' =SUM(A1)')).toBe("' =SUM(A1)")
    expect(sanitizeCsvCell('  +cmd')).toBe("'  +cmd")
  })

  it('quotes commas, quotes, and newlines per RFC 4180', () => {
    expect(sanitizeCsvCell('a,b')).toBe('"a,b"')
    expect(sanitizeCsvCell('He said "hi"')).toBe('"He said ""hi"""')
    expect(sanitizeCsvCell('line1\nline2')).toBe('"line1\nline2"')
    expect(sanitizeCsvCell('a\r\nb')).toBe('"a\r\nb"')
    expect(sanitizeCsvCell('+cmd,stop')).toBe(`"'+cmd,stop"`)
    expect(sanitizeCsvCell('"=HYPERLINK(1)"')).toBe('"""=HYPERLINK(1)"""')
  })
})

describe('buildActionPlanCsv', () => {
  it('starts with a UTF-8 BOM and uses CRLF line endings', () => {
    const csv = buildActionPlanCsv(buildInput('complete-with-pi-ia.xml'))
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/)
    expect(csv.endsWith('\r\n')).toBe(true)
  })

  it('writes the compact metadata block with verbatim disclaimer', () => {
    const csv = buildActionPlanCsv(buildInput('complete-with-pi-ia.xml'))
    const { meta, rows, headerIndex } = tableParts(csv)

    expect(meta.get('Report')).toBe('QPPulse action plan')
    expect(meta.get('Disclaimer')).toBe(DISCLAIMER)
    expect(csv).toContain(DISCLAIMER)
    expect(meta.get('File')).toBe('complete-with-pi-ia.xml')
    expect(meta.get('Program')).toBe('MIPS Individual')
    expect(meta.get('Composite Score')).toContain('81.7 / 100')
    expect(meta.get('Composite Score')).toContain('baseline 81.7')
    expect(meta.get('Threshold')).toBe('75.0')
    expect(meta.get('Status')).toBe('Above threshold by 6.7 points')
    expect(meta.get('Payment Adj.')).toBe("'+2.412%")
    expect(meta.get('Category Weights')).toBe('Quality 30% · PI 25% · IA 15% · Cost 30%')
    expect(meta.get('Small Practice')).toBe('Off')
    expect(meta.get('Data Source')).toBe('Original file')
    expect(rows[headerIndex]).toEqual(HEADER)
  })

  it('orders Quality top-6 by rank, then backups, with sortable numeric points', () => {
    const input = buildInput('complete-with-pi-ia.xml')
    const csv = buildActionPlanCsv(input)
    const { byCategory, col } = tableParts(csv)
    const quality = byCategory('Quality')

    expect(quality).toHaveLength(input.parsed.measures.length)
    expect(quality).toHaveLength(7)

    for (let i = 0; i < 6; i += 1) {
      const selection = col(quality[i], 'Selection / Engagement')
      expect(selection).toMatch(/^Yes \(#/)
      expect(selection).toContain(`#${i + 1}`)
      expect(col(quality[i], 'Category')).toBe('Quality')
    }
    expect(col(quality[6], 'Selection / Engagement')).toBe('No (Backup)')
    expect(col(quality[6], 'Measure ID')).toBe('377')

    for (const row of quality) {
      for (const name of ['Current Pts', 'Max Pts', 'Simulated Pts', 'Est. Composite Gain']) {
        expect(col(row, name)).toMatch(/^-?\d+(\.\d+)?$/)
      }
      expect(col(row, 'Eligible / Required')).toMatch(/^\d+$/)
    }

    // Baseline points equal simulated points when no closures are applied.
    const first = quality[0]
    expect(col(first, 'Current Pts')).toBe(col(first, 'Simulated Pts'))
    expect(col(first, 'Simulated Change')).toBe('')
  })

  it('includes PI rows with active engagement labels, exclusions, results, and PI Total', () => {
    const csv = buildActionPlanCsv(buildInput('complete-with-pi-ia.xml'))
    const { byCategory, col } = tableParts(csv)
    const pi = byCategory('PI')
    const findPi = (measureId: string) => pi.find((row) => col(row, 'Measure ID') === measureId)

    // 10 PI items + 1 PI Total summary row.
    expect(pi).toHaveLength(11)

    const ep1 = findPi('PI_EP_1')
    expect(ep1).toBeDefined()
    expect(col(ep1!, 'Current Result')).toBe('170 of 200 (85.0%)')
    expect(col(ep1!, 'Status')).toBe('Scored')
    expect(col(ep1!, 'Current Pts')).toBe('17')
    expect(col(ep1!, 'Max Pts')).toBe('20')

    const level2 = findPi('PI_PHCDRR_1_PROD')
    expect(level2).toBeDefined()
    expect(col(level2!, 'Title')).toContain('Level 2')
    expect(level2!.join('|')).not.toContain('Level 2 (Level 2)')
    expect((level2!.join('|').match(/Level 2/g) ?? []).length).toBe(1)
    expect(col(level2!, 'Status')).toBe('Met')
    expect(col(level2!, 'Current Result')).toBe('Yes')

    const exclusion = findPi('PI_EP_2_EX_1')
    expect(exclusion).toBeDefined()
    expect(col(exclusion!, 'Selection / Engagement')).toBe('Exclusion')
    expect(col(exclusion!, 'Status')).toBe('Met')
    expect(col(exclusion!, 'Current Result')).toBe('Yes')
    expect(col(exclusion!, 'Current Pts')).toBe('0')
    expect(col(exclusion!, 'Max Pts')).toBe('0')

    const total = pi.find((row) => col(row, 'Title') === 'PI Total')
    expect(total).toBeDefined()
    expect(col(total!, 'Status')).toBe('Summary')
    expect(col(total!, 'Current Result')).toBe('96.0 / 100')
    expect(col(total!, 'Current Pts')).toBe('96')
    expect(col(total!, 'Max Pts')).toBe('100')
    expect(col(total!, 'Action / Notes')).toBe('Base 91.0 pts + 5.0 bonus')
  })

  it('includes IA rows and totals, without an extra simulated row when none were added', () => {
    const csv = buildActionPlanCsv(buildInput('complete-with-pi-ia.xml'))
    const { byCategory, col } = tableParts(csv)
    const ia = byCategory('IA')

    for (const id of ['IA_CC_10', 'IA_EPA_3']) {
      const row = ia.find((r) => col(r, 'Measure ID') === id)
      expect(row).toBeDefined()
      expect(col(row!, 'Status')).toBe('Attested')
      expect(col(row!, 'Current Result')).toBe('Yes')
    }

    const total = ia.find((row) => col(row, 'Title') === 'IA Total')
    expect(total).toBeDefined()
    expect(col(total!, 'Status')).toBe('Requirement met')
    expect(col(total!, 'Current Result')).toBe('2 of 2 required')
    expect(ia.find((row) => col(row, 'Title') === 'Extra simulated activities')).toBeUndefined()
  })

  it('adds a File Check row for each fail and warn finding', () => {
    const csv = buildActionPlanCsv(buildInput('complete-with-pi-ia.xml', { completenessPercent: 50 }))
    const { byCategory, col } = tableParts(csv)
    const fileRows = byCategory('File Check')

    expect(fileRows.length).toBeGreaterThan(0)
    for (const row of fileRows) {
      expect(['Fix first', 'Review']).toContain(col(row, 'Status'))
    }
    expect(fileRows.some((row) => col(row, 'Title').toLowerCase().includes('completeness'))).toBe(true)
    expect(csv).not.toContain('DATA_COMPLETENESS_LOW')
  })

  it('writes an Empty required slot row when no outcome or high-priority measure is present', () => {
    const input = buildInput('complete-with-pi-ia.xml', {
      dataTransform: (source) => ({
        ...source,
        measures: Object.fromEntries(
          Object.entries(source.measures).map(([key, measure]) => [
            key,
            { ...measure, isOutcome: false, isHighPriority: false, measureType: 'process' },
          ]),
        ),
      }),
    })
    expect(input.simulation.score.qualitySelection.missingOutcomeOrHighPriority).toBe(true)

    const csv = buildActionPlanCsv(input)
    const { byCategory, col } = tableParts(csv)
    const quality = byCategory('Quality')
    const counted = quality.filter((row) => col(row, 'Selection / Engagement').startsWith('Yes (#'))
    const emptySlot = quality.find((row) => col(row, 'Selection / Engagement') === 'Empty required slot')

    expect(counted).toHaveLength(5)
    expect(emptySlot).toBeDefined()
    expect(col(emptySlot!, 'Title')).toContain('Empty required slot')
    expect(col(emptySlot!, 'Status')).toBe('Not counted')
    expect(col(emptySlot!, 'Current Pts')).toBe('0')
    expect(col(emptySlot!, 'Max Pts')).toBe('10')
    // Empty slot appears right after the counted top-5 rows, before backups.
    expect(quality.indexOf(emptySlot!)).toBe(5)
  })

  it('marks PI what-if changes and the simulated data source', () => {
    const csv = buildActionPlanCsv(
      buildInput('complete-with-pi-ia.xml', {
        piWhatIf: { attestations: { PI_PHCDRR_1_PROD: false }, exclusions: {} },
      }),
    )
    const { meta, byCategory, col } = tableParts(csv)
    const pi = byCategory('PI')

    expect(meta.get('Data Source')).toBe(
      'Includes what-if simulations — not official EHR/CMS submission data',
    )
    const row = pi.find((r) => col(r, 'Measure ID') === 'PI_PHCDRR_1_PROD')
    expect(row).toBeDefined()
    expect(col(row!, 'Status')).toBe('Not met')
    expect(col(row!, 'Current Result')).toBe('No')
    expect(col(row!, 'Simulated Change')).toBe('What-if simulated')
    const total = pi.find((r) => col(r, 'Title') === 'PI Total')
    expect(col(total!, 'Simulated Change')).toBe('What-if simulated')
  })

  it('marks IA what-if changes and adds an Extra simulated activities row', () => {
    const csv = buildActionPlanCsv(
      buildInput('complete-with-pi-ia.xml', {
        iaWhatIf: { activities: { IA_EPA_3: false }, extraSimulatedCount: 2 },
      }),
    )
    const { meta, byCategory, col } = tableParts(csv)
    const ia = byCategory('IA')

    expect(meta.get('Data Source')).toBe(
      'Includes what-if simulations — not official EHR/CMS submission data',
    )
    const toggled = ia.find((r) => col(r, 'Measure ID') === 'IA_EPA_3')
    expect(toggled).toBeDefined()
    expect(col(toggled!, 'Status')).toBe('Not attested')
    expect(col(toggled!, 'Current Result')).toBe('No')
    expect(col(toggled!, 'Simulated Change')).toBe('What-if simulated')

    const extra = ia.find((r) => col(r, 'Title') === 'Extra simulated activities')
    expect(extra).toBeDefined()
    expect(col(extra!, 'Current Result')).toBe('2 extra simulated activities')
    expect(col(extra!, 'Simulated Change')).toBe('What-if simulated')
    expect(col(extra!, 'Action / Notes')).toContain('not in file or CMS JSON export')
  })

  it('marks Data Source as simulated when Quality gap closures are active without PI/IA what-if', () => {
    const baseInput = buildInput('complete-with-pi-ia.xml')
    const targetMeasure = baseInput.simulation.measures.find(
      (m) => m.inTopSix && m.status === 'scored' && m.eligible !== null && m.eligible > 0,
    )
    expect(targetMeasure).toBeDefined()
    const input = buildInput('complete-with-pi-ia.xml', {
      adjustments: { [targetMeasure!.scoreKey]: 1 },
    })
    expect(input.piWhatIfActive).toBe(false)
    expect(input.iaWhatIfActive).toBe(false)
    expect(input.simulation.measures.some((m) => m.appliedClosures > 0)).toBe(true)

    const csv = buildActionPlanCsv(input)
    const { meta } = tableParts(csv)
    expect(meta.get('Data Source')).toBe(
      'Includes what-if simulations — not official EHR/CMS submission data',
    )
  })

  it('preserves baseline Current Pts vs simulated Simulated Pts when SRA is toggled Y → N', () => {
    const csv = buildActionPlanCsv(
      buildInput('complete-with-pi-ia.xml', {
        piWhatIf: { attestations: { PI_PPHI_1: false }, exclusions: {} },
      }),
    )
    const { byCategory, col } = tableParts(csv)
    const pi = byCategory('PI')
    const sra = pi.find((r) => col(r, 'Measure ID') === 'PI_PPHI_1')
    const total = pi.find((r) => col(r, 'Title') === 'PI Total')

    expect(sra).toBeDefined()
    expect(col(sra!, 'Status')).toBe('Not met')
    expect(col(sra!, 'Current Result')).toBe('No')
    expect(col(sra!, 'Simulated Change')).toBe('What-if simulated')

    expect(total).toBeDefined()
    expect(col(total!, 'Status')).toBe('Zero-score risk')
    expect(col(total!, 'Current Pts')).toBe('96')
    expect(col(total!, 'Simulated Change')).toBe('What-if simulated')
    expect(col(total!, 'Simulated Pts')).toBe('0')
  })
})
