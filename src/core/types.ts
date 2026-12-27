/**
 * QPPulse core types. Pure TypeScript — no React imports.
 */

export const POPULATION_CODES = ['IPOP', 'IPP', 'DENOM', 'NUMER', 'DENEX', 'DENEXCEP'] as const
export type PopulationCode = (typeof POPULATION_CODES)[number]

export const CMS_TEMPLATE_ROOTS = {
  qrda3: '2.16.840.1.113883.10.20.27.1.2',
  qrda3Legacy: '2.16.840.1.113883.10.20.27.1.1',
  reportingParametersSection: '2.16.840.1.113883.10.20.27.2.1',
  reportingParametersAct: '2.16.840.1.113883.10.20.17.3.8',
  measureSection: '2.16.840.1.113883.10.20.27.2.3',
  measureReferenceOrganizer: '2.16.840.1.113883.10.20.27.3.1',
  measureReferenceResults: '2.16.840.1.113883.10.20.27.3.17',
  measureData: '2.16.840.1.113883.10.20.27.3.16',
  measureDataLegacy: '2.16.840.1.113883.10.20.27.3.5',
  piSection: '2.16.840.1.113883.10.20.27.2.5',
  piProportionOrganizer: '2.16.840.1.113883.10.20.27.3.28',
  piMeasurePerformedOrganizer: '2.16.840.1.113883.10.20.27.3.29',
  piNumerator: '2.16.840.1.113883.10.20.27.3.31',
  piDenominator: '2.16.840.1.113883.10.20.27.3.32',
  piAggregateCount: '2.16.840.1.113883.10.20.27.3.3',
  iaSection: '2.16.840.1.113883.10.20.27.2.4',
  iaMeasureOrganizer: '2.16.840.1.113883.10.20.27.3.33',
  measurePerformed: '2.16.840.1.113883.10.20.27.3.27',
  eMeasureIdRoot: '2.16.840.1.113883.4.738',
  ehrCertificationIdRoot: '2.16.840.1.113883.3.2074.1',
  ehrCertificationIdRootLegacy: '2.16.840.1.113883.3.72.1.1',
  programNameRoot: '2.16.840.1.113883.3.249.7',
  npiRoot: '2.16.840.1.113883.4.6',
  tinRoot: '2.16.840.1.113883.4.2',
} as const

/** CMS 2026 QRDA-III IG extension (e.g. ClinicalDocument .27.1.2). */
export const CMS_2026_TEMPLATE_EXTENSION = '2025-05-01' as const

/** Allowed programName values from the CMS 2026 converter (Program.setOfAliases). */
export const CMS_PROGRAM_NAMES = [
  'SSP_PI_GROUP',
  'SSP_PI_INDIV',
  'SSP_PI_APMENTITY',
  'MIPS',
  'MIPS_INDIV',
  'MIPS_GROUP',
  'MIPS_VIRTUALGROUP',
  'MIPS_APMENTITY',
  'MIPS_SUBGROUP',
  'MIPS_APP1_INDIV',
  'MIPS_APP1_GROUP',
  'MIPS_APP1_APMENTITY',
  'APP_PLUS_INDIV',
  'APP_PLUS_GROUP',
  'APP_PLUS_APMENTITY',
] as const

export type EhrCertIdOidSource = 'cms-2026' | 'legacy' | 'none'

export interface TemplateIdRef {
  root: string
  extension: string | null
}

/* -------------------------------------------------------------------------- */
/* CMS data snapshot (public/data/ecqm-compact.json)                          */
/* -------------------------------------------------------------------------- */

export interface PercentileMap {
  /** CMS publishes keys "1", "10", "20", ..., "90", "99". Values are percentages 0-100. */
  [key: string]: number
}

export interface MeasureRecord {
  cmsId: string | null
  measureId: string
  title: string
  description: string
  eMeasureUuid: string
  rawEMeasureUuid: string
  collectionType: string
  isInverse: boolean
  isHighPriority: boolean
  measureType: string | null
  isRegistryMeasure: boolean
  isRiskAdjusted: boolean
  metricType: string | null
  strataCount: number
  overallAlgorithm: string | null
  sevenPointCapRemoved: boolean
  isToppedOut: boolean | null
  isToppedOutByProgram: boolean | null
  isCapped: boolean | null
  benchmarkYear: number | null
  benchmarkStatus: 'available' | 'no-benchmark'
  percentiles: PercentileMap | null
  deciles: number[] | null
  decilesDerived: boolean
  inComparisonYear: boolean
  inNextYear: boolean
  nextCmsId: string | null
  nextIsCoreMeasure: boolean | null
}

export interface YearDiffRemovedMeasure {
  measureId: string
  cmsId: string | null
  title: string
  isEcqm?: boolean
  reason: string
}

export interface YearDiffAddedMeasure {
  measureId: string
  cmsId: string | null
  title: string
  isCoreMeasure?: boolean
  reason: string
}

export interface CmsIdChange {
  measureId: string
  fromCmsId: string | null
  toCmsId: string | null
  title: string
}

export interface CoreMeasureNext {
  measureId: string
  cmsId: string | null
  title: string
  isEcqmIn2026: boolean
}

export interface YearDiff {
  fromYear: number
  toYear: number
  comparisonYear: number
  counts: {
    quality2026: number
    quality2025: number
    quality2027: number
    ecqm2026: number
    ecqm2025: number
    ecqmWithUuid2027: number
    coreMeasures2027: number
  }
  removedInNext: YearDiffRemovedMeasure[]
  addedInNext: YearDiffAddedMeasure[]
  cmsIdChangedInNext: CmsIdChange[]
  coreMeasuresNext: CoreMeasureNext[]
  addedInComparison: YearDiffAddedMeasure[]
  removedSinceComparison: YearDiffAddedMeasure[]
  ecqmUuidFieldDroppedInNext: {
    count: number
    detail: string
  }
  nextBenchmarksAvailable: boolean
}

export interface EcqmMeta {
  sourceRepo: string
  branch: string
  commitSha: string | null
  measureYear: number
  benchmarkYear: number | number[]
  comparisonYear: number
  nextMeasureYear: number
  fetchedAt: string
  dataCompletenessThreshold: number
  caseMinimum: number
  performanceThreshold: number
  collectionType: string
  benchmarkFormat: string
  sourceFiles: {
    measures: string
    benchmarks: string
    comparisonMeasures: string
    nextMeasures: string
    nextBenchmarks: string | null
    comparisonBenchmarks: string | null
  }
  notes: string[]
}

export interface EcqmData {
  _meta: EcqmMeta
  measures: Record<string, MeasureRecord>
  indexes: {
    byMeasureId: Record<string, string>
    byCmsId: Record<string, string>
  }
  yearDiff: YearDiff
}

/* -------------------------------------------------------------------------- */
/* CMS PI & IA snapshot (public/data/pi-ia-compact.json)                      */
/* -------------------------------------------------------------------------- */

export interface PiMeasureRecord {
  measureId: string
  title: string
  description: string
  objective: string | null
  metricType: 'proportion' | 'boolean' | string | null
  isRequired: boolean
  isBonus: boolean
  reportingCategory: 'required' | 'exclusion' | 'bonus' | string | null
  substitutes: string[]
  exclusion: string[]
  firstPerformanceYear: number | null
  lastPerformanceYear: number | null
  specificationUrl: string | null
}

export interface IaMeasureRecord {
  measureId: string
  title: string
  description: string
  subcategoryId: string | null
  metricType: 'boolean' | string | null
  firstPerformanceYear: number | null
  lastPerformanceYear: number | null
}

export interface PiIaMeta {
  sourceRepo: string
  branch: string
  commitSha: string | null
  measureYear: number
  fetchedAt: string
  counts: {
    piCount: number
    iaCount: number
  }
  piReportingPeriodMinDays: number
  iaReportingPeriodMinDays: number
  iaRequiredActivities: {
    standard: number
    smallPractice: number
  }
  iaWeightsRemoved: boolean
  sourceFiles: {
    measures: string
  }
  notes: string[]
}

export interface PiIaData {
  _meta: PiIaMeta
  piMeasures: Record<string, PiMeasureRecord>
  iaMeasures: Record<string, IaMeasureRecord>
}

/* -------------------------------------------------------------------------- */
/* QRDA-III parsing                                                           */
/* -------------------------------------------------------------------------- */

export type PopulationCounts = Partial<Record<PopulationCode, number>>

export interface ParsedMeasure {
  /** Normalized uppercase eMeasureUuid from externalDocument/id[@root=2.16.840.1.113883.4.738]. */
  eMeasureUuid: string
  /** Original UUID text as found in the file. */
  rawUuid: string
  /** Number of organizer entries found for this UUID. More than 1 can mean multi-stratum. */
  organizerCount: number
  observations?: Array<{ organizer: number; code: PopulationCode; populationUuid: string | null; raw: string | null }>
  /** Counts from the first organizer (only used when organizerCount === 1). */
  populations: PopulationCounts
  /** All organizer population sets, in document order. */
  populationSets: PopulationCounts[]
  /** True when the same UUID appears in more than one organizer. */
  ambiguous: boolean
  /** Notes about strata/multi-population handling. */
  notes: string[]
  /** Raw count strings keyed by population code for validator checks. */
  rawValues: Partial<Record<PopulationCode, string>>
  /** Population UUIDs from reference/externalObservation/id/@root, keyed by population code. */
  populationUuids: Partial<Record<PopulationCode, string>>
  /** Number of populations that carried a population UUID. */
  populationUuidCount: number
  /** True when at least one population carried a population UUID. */
  hasPopulationUuid: boolean
  /** TemplateIds on the measure organizer(s). */
  organizerTemplateIds: TemplateIdRef[]
  /** TemplateIds on the measure data observations. */
  observationTemplateIds: TemplateIdRef[]
}

export interface ParseError {
  code: 'XML_EMPTY' | 'XML_MALFORMED' | 'XML_NO_ROOT' | 'PARSER_UNAVAILABLE'
  message: string
  detail?: string
}

export interface ReportingPeriod {
  low?: string
  high?: string
}

export type ReportingPeriodSource = 'reportingParametersAct' | 'serviceEvent' | 'reportingParametersSection'

export interface ParsedPiMeasure {
  measureId: string
  title: string | null
  kind: 'proportion' | 'boolean' | 'unknown'
  numerator?: number
  denominator?: number
  performanceRate?: number
  valueBool?: boolean | null
  rawValue?: string
  organizerTemplateRoot: string
  organizerTemplateExtension: string | null
}

export interface ParsedIaMeasure {
  measureId: string
  title: string | null
  valueBool: boolean | null
  rawValue?: string
  organizerTemplateRoot: string
  organizerTemplateExtension: string | null
}

export interface ParsedQrda {
  ok: boolean
  error?: ParseError
  rootLocalName?: string
  namespaceUri?: string | null
  qrdaTemplateIds: string[]
  documentTemplateIds: TemplateIdRef[]
  sectionTemplateIds: string[]
  sectionTemplates: TemplateIdRef[]
  reportingPeriod?: ReportingPeriod
  reportingPeriodSource?: ReportingPeriodSource
  hasReportingParametersAct: boolean
  programName: string | null
  mvpPresent?: boolean
  ehrCertificationId: string | null
  ehrCertIdOidSource: EhrCertIdOidSource
  npi: string | null
  tin: string | null
  measures: ParsedMeasure[]
  piSectionPresent: boolean
  piMeasures: ParsedPiMeasure[]
  piReportingPeriod?: ReportingPeriod
  iaSectionPresent: boolean
  iaMeasures: ParsedIaMeasure[]
  iaReportingPeriod?: ReportingPeriod
  warnings: string[]
  sourceLength: number
}

/* -------------------------------------------------------------------------- */
/* Validation                                                                 */
/* -------------------------------------------------------------------------- */

export type Severity = 'pass' | 'warn' | 'fail'

export interface ValidationFinding {
  severity: Severity
  code: string
  measureId?: string
  title: string
  detail: string
  fixHint: string
}

export interface ValidationOptions {
  /**
   * Optional assumed data completeness percentage (all-payer denominator coverage).
   * QRDA-III files do not reliably carry total all-payer denominators, so when this
   * is omitted the validator emits an honest warning instead of guessing.
   */
  completenessPercent?: number
  /** Optional CMS 2026 PI/IA metadata snapshot for validating PI and IA IDs. */
  piIaData?: PiIaData
  oneActivityStatus?: boolean
  /** Optional small-practice toggle (affects IA required activity count: 1 vs 2). */
  smallPractice?: boolean
}

/* -------------------------------------------------------------------------- */
/* Scoring                                                                    */
/* -------------------------------------------------------------------------- */

export interface ScoringWeights {
  /** Percent weight for Quality (default 30). */
  quality: number
  /** Percent weight for Promoting Interoperability (default 25). */
  pi: number
  /** Percent weight for Improvement Activities (default 15). */
  ia: number
  /** Percent weight for Cost (default 30). */
  cost: number
}

export type PiReweightReason =
  | 'small-practice-auto'
  | 'small-practice-pi-submitted'
  | 'custom'
  | 'standard'

export interface ScoringOptions {
  weights: ScoringWeights
  /** PI category score, 0-100. */
  piScore: number
  /** IA category score, 0-100. */
  iaScore: number
  /** Cost category score, 0-100. */
  costScore: number
  /** Small-practice toggle: 3-point floor, +6 Quality bonus, and auto PI reweighting when PI is omitted. */
  smallPractice: boolean
  oneActivityStatus?: boolean
  /** Explicit scenario assumption of a qualifying PI submission. */
  piSubmitted?: boolean
  /** Explicit user-customized category weights, or null to follow automatic rules. */
  customWeights?: ScoringWeights | null
  /** Optional reported / all-payer eligible counts keyed by Quality measure ID. */
  coverage?: Record<string, { reported: number; eligible: number }>
  /** Assumed all-payer data completeness, 0-100 (default 100). */
  completenessPercent: number
  /** Performance threshold (default 75.0). */
  threshold: number
}

export type MeasureScoreStatus =
  | 'scored'
  | 'no-benchmark'
  | 'below-case-minimum'
  | 'incomplete-data'
  | 'ambiguous-multi-strata'
  | 'unknown-measure'
  | 'invalid-counts'
  | 'zero-denominator'

export type MeasureSelectionReason =
  | 'outcome-required'
  | 'high-priority-fallback'
  | 'top-score'
  | 'not-selected-rank'
  | 'displaced-by-requirement'

export interface MeasureScore {
  /** Stable key: `${uuid}#${index}`. */
  scoreKey: string
  uuid: string
  measureId: string | null
  cmsId: string | null
  title: string
  populations: PopulationCounts
  eligible: number | null
  numerator: number | null
  ratePercent: number | null
  /** Awarded achievement points after every rule (cap, floor, etc.). */
  points: number
  /** Points before topped-out cap (or floor). */
  uncappedPoints: number
  /** True when a topped-out cap limited the points. */
  cappedByToppedOut: boolean
  status: MeasureScoreStatus
  inTopSix: boolean
  rank: number | null
  isInverse: boolean
  isHighPriority: boolean
  isOutcome: boolean
  selectionReason: MeasureSelectionReason
  isCapped: boolean
  isToppedOut: boolean
  benchmarkYear: number | null
  measureType: string | null
  notes: string[]
}

export interface QualitySelectionSummary {
  totalSubmitted: number
  countedCount: number
  extraCount: number
  hasOutcomeMeasure: boolean
  hasHighPriorityMeasure: boolean
  usedHighPriorityFallback: boolean
  missingOutcomeOrHighPriority: boolean
  requiredMeasureKey: string | null
  displacedByRequirementKeys: string[]
  selectionRuleNote: string
}

export interface CategoryScore {
  score: number
  weight: number
  weightedPoints: number
}

export interface ScoreResult {
  measureScores: MeasureScore[]
  topSixKeys: string[]
  qualitySelection: QualitySelectionSummary
  qualityRawPoints: number
  smallPracticeBonus: number
  qualityTotalWithBonus: number
  qualityMaxPoints: number
  qualityCategoryScore: number
  categories: {
    quality: CategoryScore
    pi: CategoryScore
    ia: CategoryScore
    cost: CategoryScore
  }
  compositeScore: number
  threshold: number
  aboveThreshold: boolean
  gapToThreshold: number
  paymentAdjustmentPercent: number | null
  weightsUsed: ScoringWeights
  weightsNormalized: boolean
  piReweighted: boolean
  piReweightReason: PiReweightReason
  smallPractice: boolean
  completenessPercent: number
}

/* -------------------------------------------------------------------------- */
/* Promoting Interoperability & Improvement Activities scoring                */
/* -------------------------------------------------------------------------- */

export type PiHiePathway = 'option-a' | 'option-b' | 'option-c' | 'none'

export type PiActiveEngagementLevel = 'level-1' | 'level-2' | null

export interface PiWhatIfOverrides {
  attestations: Record<string, boolean>
  exclusions: Record<string, boolean>
}

export interface IaWhatIfOverrides {
  activities: Record<string, boolean>
  extraSimulatedCount: number
}

export type PiMeasureScoreStatus =
  | 'scored'
  | 'attested-yes'
  | 'reported-no'
  | 'attested-no'
  | 'excluded'
  | 'bonus-earned'
  | 'bonus-capped'
  | 'bonus-not-earned'
  | 'zero-denominator'
  | 'missing-value'
  | 'unknown-measure'
  | 'not-selected-pathway'

export interface PiMeasureScoreItem {
  measureId: string
  title: string
  objective: string | null
  kind: 'proportion' | 'boolean' | 'unknown'
  reportingCategory: string | null
  maxPoints: number
  earnedPoints: number
  isBonus: boolean
  isRequired: boolean
  isExcluded: boolean
  isUnknown: boolean
  status: PiMeasureScoreStatus
  ratePercent: number | null
  note: string | null
}

/** Blocked means a known failed input; provisional means eligibility and underlying evidence are unverified. */
export type CategoryEvidenceStatus = 'blocked' | 'provisional'

export interface PiScoreResult {
  evidenceStatus: CategoryEvidenceStatus
  sectionPresent: boolean
  rawEarnedPoints: number
  maxPoints: number
  bonusPoints: number
  effectiveScore: number
  zeroScoreRisk: boolean
  missingRequiredIds: string[]
  failedRequiredIds: string[]
  excludedIds: string[]
  hiePathway: PiHiePathway
  hasHieConflict: boolean
  unknownIds: string[]
  reportingDays: number | null
  meetsMinDays: boolean | null
  items: PiMeasureScoreItem[]
  notes: string[]
}

export type IaMeasureScoreStatus =
  | 'attested-yes'
  | 'attested-no'
  | 'missing-value'
  | 'unknown-measure'

export interface IaMeasureScoreItem {
  measureId: string
  title: string
  subcategoryId: string | null
  attested: boolean | null
  isUnknown: boolean
  status: IaMeasureScoreStatus
}

export interface IaScoreResult {
  evidenceStatus: CategoryEvidenceStatus
  sectionPresent: boolean
  attestedCount: number
  requiredCount: number
  score: number
  meetsRequirement: boolean
  unknownIds: string[]
  reportingDays: number | null
  meetsMinDays: boolean | null
  items: IaMeasureScoreItem[]
  notes: string[]
}

export interface SimulationAdjustment {
  [scoreKey: string]: number
}

export interface SimulatedMeasure extends MeasureScore {
  /** Clamped integer patient closures applied. */
  appliedClosures: number
  /** Closures requested before clamping. */
  requestedClosures: number
  /** Maximum possible closures (integer patients). */
  maxClosures: number
  basePopulations: PopulationCounts
}

export interface SimulationResult {
  score: ScoreResult
  baseline: ScoreResult
  measures: SimulatedMeasure[]
  compositeDelta: number
  topSixChanged: boolean
  enteredTopSix: string[]
  leftTopSix: string[]
}

/* -------------------------------------------------------------------------- */
/* ROI ranker                                                                 */
/* -------------------------------------------------------------------------- */

export type RoiStatus =
  | 'opportunity'
  | 'already-at-max'
  | 'no-benchmark'
  | 'below-case-minimum'
  | 'not-scoreable'
  | 'cannot-reach-one-point-half'

export interface RoiEntry {
  scoreKey: string
  measureId: string | null
  title: string
  status: RoiStatus
  inTopSix: boolean
  basePoints: number
  maxPoints: number
  recommendedPoints: number
  /** Integer patient closures needed for >= +0.5 raw measure points, or null. */
  closuresForHalfPoint: number | null
  /** Integer patient closures needed for >= +1.0 raw measure points, or null. */
  closuresForOnePoint: number | null
  /** Composite point gain if closuresForOnePoint (or max achievable) is applied alone. */
  compositeDeltaAtOnePoint: number | null
  /** Composite point gain at the minimum closures for +0.5 raw measure points. */
  compositeDeltaAtHalfPoint: number | null
  /** Remaining integer patient closures available from the current adjusted state. */
  maxClosuresRemaining: number
  /** Composite gain per patient closure (higher is better). */
  compositePerClosure: number | null
  reason: string
}

export interface RoiSummary {
  entries: RoiEntry[]
  best: RoiEntry | null
  bestReason: string
}

/* -------------------------------------------------------------------------- */
/* 2027 readiness                                                             */
/* -------------------------------------------------------------------------- */

export interface SampleMeasureReadiness {
  scoreKey: string
  measureId: string | null
  cmsId: string | null
  title: string
  status: 'present-in-next' | 'removed-in-next' | 'no-next-metadata'
  nextCmsId: string | null
  cmsIdChanged: boolean
  nextIsCoreMeasure: boolean | null
}

export interface ReadinessFlag {
  severity: 'pass' | 'warn' | 'fail' | 'info'
  code: string
  title: string
  detail: string
  source: 'cms-data' | 'policy-reminder'
}

export interface ReadinessReport {
  measureYear: number
  nextYear: number
  hasNextYearData: boolean
  hasNextYearBenchmarks: boolean
  counts: YearDiff['counts']
  sampleImpact: SampleMeasureReadiness[]
  removedInSample: SampleMeasureReadiness[]
  versionChangedInSample: Array<{ measureId: string | null; fromCmsId: string | null; toCmsId: string | null; title: string }>
  coreMeasuresInSample: Array<{ measureId: string | null; nextCmsId: string | null; title: string }>
  nonCoreInSample: Array<{ measureId: string | null; nextCmsId: string | null; title: string }>
  flags: ReadinessFlag[]
  summary: string
}
