import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from 'react'
import {
  ChartBar,
  CircleX,
  ClipboardCheck,
  FileSearch,
  GitCompareArrows,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react'
import { Banner } from './components/Banner'
import { DataFooter } from './components/DataFooter'
import { MeasureTable } from './components/MeasureTable'
import { PiIaSection } from './components/PiIaSection'
import { RevenueEstimator } from './components/RevenueEstimator'
import { TargetPlan } from './components/TargetPlan'
import { RoiCallout } from './components/RoiCallout'
import { ScenarioControls } from './components/ScenarioControls'
import { QuickStart } from './components/QuickStart'
import { ScoreHero } from './components/ScoreHero'
import { ExportMenu, SampleSwitcher, UploadTrigger, WorkspaceDropOverlay } from './components/UploadBar'
import { UploadDialog } from './components/UploadDialog'
import { applyIaWhatIf, applyPiWhatIf, scoreIa, scorePi } from './core/piIaScorer'
import { parseQrda } from './core/qrdaParser'
import { buildReadinessReport } from './core/readiness2027'
import {
  DEFAULT_SCORING_OPTIONS,
  DEFAULT_WEIGHTS,
  resolveEffectiveWeights,
  scoreMeasures,
  validCoverage,
  type ScoringMeasureInput,
} from './core/scorer'
import { rankRoi, simulate } from './core/simulator'
import type {
  EcqmData,
  IaWhatIfOverrides,
  PiIaData,
  PiWhatIfOverrides,
  ScoringOptions,
  ScoringWeights,
  SimulationAdjustment,
} from './core/types'
import { blocksModel, isSupportedProgram, summarizeFindings, validateQrda } from './core/validator'
import { planSources, buildActionPlanMarkdown, type ActionPlanInput } from './lib/actionPlan'
import { missingInputs, scoreSource, sourceLabels, type EstimateKey, type ScoreSources } from './lib/scoreSources'
import { SAMPLE_FILES } from './lib/constants'
import { programNameLabel } from './lib/copy'
import { buildActionPlanCsv } from './lib/exportCsv'
import { fmtDateTime, fmtNumber } from './lib/format'

const PreCheckInspector = lazy(() =>
  import('./components/PreCheckInspector').then((m) => ({ default: m.PreCheckInspector })),
)
const Readiness2027 = lazy(() =>
  import('./components/Readiness2027').then((m) => ({ default: m.Readiness2027 })),
)

type TabId = 'overview' | 'precheck' | 'readiness'

const DATA_URL = `${import.meta.env.BASE_URL}data/ecqm-compact.json`
const PI_IA_DATA_URL = `${import.meta.env.BASE_URL}data/pi-ia-compact.json`
const sampleUrl = (sampleId: string) => `${import.meta.env.BASE_URL}samples/${sampleId}`
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024
const DEFAULT_PART_B_REVENUE = 500_000
const UNDO_WINDOW_MS = 5000

interface ResetSnapshot {
  label: string
  simulation?: { adjustments: SimulationAdjustment; partBRevenue: number }
  estimatesAdded: EstimateKey[]
  options: ScoringOptions
  customWeights: ScoringWeights | null
  piManualOverride: number | null
  iaManualOverride: number | null
  piWhatIf: PiWhatIfOverrides
  iaWhatIf: IaWhatIfOverrides
}

function defaultOptions(): ScoringOptions {
  return { ...DEFAULT_SCORING_OPTIONS, weights: { ...DEFAULT_WEIGHTS } }
}

function emptyPiWhatIf(): PiWhatIfOverrides {
  return { attestations: {}, exclusions: {} }
}

function emptyIaWhatIf(): IaWhatIfOverrides {
  return { activities: {}, extraSimulatedCount: 0 }
}

function exportStamp(now = new Date()): string {
  return now.toISOString().replace(/[:T]/g, '-').slice(0, 16)
}

function downloadTextFile(content: string, mimeType: string, fileName: string) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function scrollToSection(id: string) {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  document
    .getElementById(id)
    ?.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' })
}

const TABS: Array<{ id: TabId; label: string; shortLabel: string; icon: typeof ChartBar }> = [
  { id: 'precheck', label: 'QRDA-III Analysis', shortLabel: 'QRDA-III', icon: FileSearch },
  { id: 'overview', label: 'Score Simulator', shortLabel: 'Simulator', icon: ChartBar },
  { id: 'readiness', label: '2027 Preview', shortLabel: '2027', icon: GitCompareArrows },
]

function QppulseMark() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      className="h-7 w-7 shrink-0 sm:h-8 sm:w-8"
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="8" fill="#0A4650" />
      <path
        d="M5 17.5h4.2l2.3-6.5 3.6 11 2.9-7.5 1.9 3H27"
        stroke="#ECF7F3"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="27" cy="17.5" r="1.4" fill="#ECF7F3" />
    </svg>
  )
}

function TabPanelSkeleton() {
  return (
    <div className="card animate-pulse space-y-4 p-5 sm:p-6" aria-hidden="true">
      <div className="flex items-center justify-between gap-3">
        <div className="h-5 w-48 rounded bg-ink-200" />
        <div className="h-6 w-24 rounded-full bg-ink-100" />
      </div>
      <div className="space-y-2.5">
        <div className="h-3.5 w-3/4 rounded bg-ink-100" />
        <div className="h-3.5 w-2/3 rounded bg-ink-100" />
      </div>
      <div className="space-y-2 border-t border-rule-soft pt-4">
        <div className="h-10 rounded-lg bg-ink-100" />
        <div className="h-10 rounded-lg bg-ink-100" />
        <div className="h-10 rounded-lg bg-ink-100" />
      </div>
    </div>
  )
}

function isFileDrag(event: DragEvent<HTMLDivElement>): boolean {
  const types = event.dataTransfer?.types
  if (!types) return false
  return Array.from(types).includes('Files')
}

export default function App() {
  const [data, setData] = useState<EcqmData | null>(null)
  const [piIaData, setPiIaData] = useState<PiIaData | null>(null)
  const [dataError, setDataError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [reloadTick, setReloadTick] = useState(0)

  const [source, setSource] = useState<{ name: string; xml: string } | null>(null)
  const [estimatesAdded, setEstimatesAdded] = useState<EstimateKey[]>([])
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null)
  const [busySampleId, setBusySampleId] = useState<string | null>(null)
  const [readingUpload, setReadingUpload] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [draggingFile, setDraggingFile] = useState(false)
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false)

  const [activeTab, setActiveTab] = useState<TabId>('overview')
  const [adjustments, setAdjustments] = useState<SimulationAdjustment>({})
  const [options, setOptions] = useState<ScoringOptions>(() => defaultOptions())
  const [customWeights, setCustomWeights] = useState<ScoringWeights | null>(null)
  const [piManualOverride, setPiManualOverride] = useState<number | null>(null)
  const [iaManualOverride, setIaManualOverride] = useState<number | null>(null)
  const [piWhatIf, setPiWhatIf] = useState<PiWhatIfOverrides>(() => emptyPiWhatIf())
  const [iaWhatIf, setIaWhatIf] = useState<IaWhatIfOverrides>(() => emptyIaWhatIf())
  const [partBRevenue, setPartBRevenue] = useState(DEFAULT_PART_B_REVENUE)
  const [highlightedMeasure, setHighlightedMeasure] = useState<string | null>(null)
  const [focusCoverageKey, setFocusCoverageKey] = useState<string | null>(null)
  const [printedAt, setPrintedAt] = useState<string>(() => new Date().toISOString())
  const [undoSnapshot, setUndoSnapshot] = useState<ResetSnapshot | null>(null)

  const requestRef = useRef(0)
  const dragDepthRef = useRef(0)
  const undoTimerRef = useRef<number | null>(null)

  useEffect(() => {
    const markPrintTime = () => setPrintedAt(new Date().toISOString())
    window.addEventListener('beforeprint', markPrintTime)
    return () => window.removeEventListener('beforeprint', markPrintTime)
  }, [])

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current)
    }
  }, [])

  /* ----------------------------- Initial load ----------------------------- */

  useEffect(() => {
    let cancelled = false
    const token = ++requestRef.current

    const load = async () => {
      try {
        const [dataRes, piIaRes, sampleRes] = await Promise.all([
          fetch(DATA_URL, { cache: 'no-cache' }),
          fetch(PI_IA_DATA_URL, { cache: 'no-cache' }).catch(() => null),
          fetch(sampleUrl(SAMPLE_FILES[0].id), { cache: 'no-cache' }),
        ])
        if (!dataRes.ok) {
          throw new Error(
            `Could not load quality measure data (error ${dataRes.status}). Check your connection and try again.`,
          )
        }
        if (!sampleRes.ok) {
          throw new Error(`Could not load the sample file (error ${sampleRes.status}).`)
        }
        const [json, piIaJson, xml] = await Promise.all([
          dataRes.json() as Promise<EcqmData>,
          piIaRes && piIaRes.ok
            ? (piIaRes.json() as Promise<PiIaData>).catch(() => null)
            : Promise.resolve(null),
          sampleRes.text(),
        ])
        if (cancelled || token !== requestRef.current) return
        if (json._meta.measureYear !== 2026 || !json._meta.commitSha ||
          (piIaJson && (piIaJson._meta.commitSha !== json._meta.commitSha || piIaJson._meta.measureYear !== 2026))) {
          throw new Error('The CMS reference snapshots do not match. Reload before scoring.')
        }
        setData(json)
        setPiIaData(piIaJson)
        setSource({ name: SAMPLE_FILES[0].id, xml })
        setActiveSampleId(SAMPLE_FILES[0].id)
        setAdjustments({})
        setEstimatesAdded([])
        setOptions(defaultOptions())
        setCustomWeights(null)
        setPiManualOverride(null)
        setIaManualOverride(null)
        setPiWhatIf(emptyPiWhatIf())
        setIaWhatIf(emptyIaWhatIf())
        setPartBRevenue(DEFAULT_PART_B_REVENUE)
        setLoading(false)
      } catch (err) {
        if (cancelled || token !== requestRef.current) return
        setDataError(err instanceof Error ? err.message : 'Could not load quality measure data.')
        setLoading(false)
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [reloadTick])

  /* Reset drag overlay safely on window blur / Escape */
  useEffect(() => {
    const clearDrag = () => {
      dragDepthRef.current = 0
      setDraggingFile(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') clearDrag()
    }
    window.addEventListener('blur', clearDrag)
    window.addEventListener('dragend', clearDrag)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('blur', clearDrag)
      window.removeEventListener('dragend', clearDrag)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  /* ------------------------------ New sources ------------------------------ */

  const dismissUndo = useCallback(() => {
    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current)
    undoTimerRef.current = null
    setUndoSnapshot(null)
  }, [])

  const showUndo = useCallback((snapshot: ResetSnapshot) => {
    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current)
    setUndoSnapshot(snapshot)
    undoTimerRef.current = window.setTimeout(() => {
      undoTimerRef.current = null
      setUndoSnapshot(null)
    }, UNDO_WINDOW_MS)
  }, [])

  const captureScenarioReset = useCallback(
    (): ResetSnapshot => ({
      label: 'Scoring assumptions reset',
      estimatesAdded,
      options,
      customWeights,
      piManualOverride,
      iaManualOverride,
      piWhatIf,
      iaWhatIf,
    }),
    [estimatesAdded, options, customWeights, piManualOverride, iaManualOverride, piWhatIf, iaWhatIf],
  )

  const resetForSource = useCallback(() => {
    dismissUndo()
    setFocusCoverageKey(null)
    setAdjustments({})
    setEstimatesAdded([])
    setOptions(defaultOptions())
    setCustomWeights(null)
    setPiManualOverride(null)
    setIaManualOverride(null)
    setPiWhatIf(emptyPiWhatIf())
    setIaWhatIf(emptyIaWhatIf())
    setPartBRevenue(DEFAULT_PART_B_REVENUE)
    setUploadError(null)
  }, [dismissUndo])

  const handleSampleSelected = useCallback(
    async (sampleId: string) => {
      const token = ++requestRef.current
      setBusySampleId(sampleId)
      setUploadError(null)
      try {
        const res = await fetch(sampleUrl(sampleId), { cache: 'no-cache' })
        if (!res.ok) throw new Error(`Could not load the sample file (error ${res.status}).`)
        const xml = await res.text()
        if (token !== requestRef.current) return
        setSource({ name: sampleId, xml })
        setActiveSampleId(sampleId)
        resetForSource()
        setActiveTab(sampleId === 'verified-quality.xml' ? 'precheck' : 'overview')
      } catch (err) {
        if (token !== requestRef.current) return
        setUploadError(err instanceof Error ? err.message : 'Could not load that sample.')
      } finally {
        if (token === requestRef.current) setBusySampleId(null)
      }
    },
    [resetForSource],
  )

  const handleFileSelected = useCallback(
    async (file: File) => {
      const token = ++requestRef.current
      setUploadDialogOpen(false)
      setReadingUpload(true)
      setUploadError(null)
      try {
        const looksLikeXml =
          /\.xml$/i.test(file.name) || file.type === 'application/xml' || file.type === 'text/xml'
        if (!looksLikeXml) {
          throw new Error(`"${file.name}" is not an XML file. Upload a QRDA-III XML export from your EHR.`)
        }
        if (file.size > MAX_UPLOAD_BYTES) {
          throw new Error(
            `"${file.name}" is larger than 20 MB. Split the export or upload a smaller QRDA-III file.`,
          )
        }
        const xml = await file.text()
        if (token !== requestRef.current) return
        if (!xml.trim()) throw new Error(`"${file.name}" is empty.`)
        setSource({ name: file.name, xml })
        setActiveSampleId(null)
        resetForSource()
        setActiveTab('precheck')
      } catch (err) {
        if (token !== requestRef.current) return
        setUploadError(
          err instanceof Error
            ? err.message
            : 'Could not read that file. Upload a valid QRDA-III XML export from your EHR.',
        )
      } finally {
        if (token === requestRef.current) setReadingUpload(false)
      }
    },
    [resetForSource],
  )

  /* ------------------------- Whole-workspace drag -------------------------- */

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!isFileDrag(event)) return
    event.preventDefault()
    dragDepthRef.current += 1
    setDraggingFile(true)
  }

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!isFileDrag(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!isFileDrag(event)) return
    event.preventDefault()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) setDraggingFile(false)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    if (!isFileDrag(event)) return
    event.preventDefault()
    dragDepthRef.current = 0
    setDraggingFile(false)
    const file = event.dataTransfer.files?.[0]
    if (file) void handleFileSelected(file)
  }

  /* ------------------------------- Derived -------------------------------- */

  const parsed = useMemo(() => (source ? parseQrda(source.xml) : null), [source])
  const meta = data?._meta ?? null

  const inputs = useMemo<ScoringMeasureInput[]>(() => {
    if (!parsed || !parsed.ok) return []
    return parsed.measures.map((m) => ({
      eMeasureUuid: m.eMeasureUuid,
      populations: m.populations,
      ambiguous: m.ambiguous,
    }))
  }, [parsed])

  const piBaselineResult = useMemo(() => {
    if (!parsed?.ok || !parsed.piSectionPresent || !piIaData) return null
    return scorePi(parsed.piMeasures, piIaData, {
      sectionPresent: parsed.piSectionPresent,
      reportingPeriod: parsed.piReportingPeriod,
      ehrCertificationId: parsed.ehrCertificationId ?? null,
    })
  }, [parsed, piIaData])

  const piWhatIfApplied = useMemo(() => {
    if (!parsed?.ok || !parsed.piSectionPresent) {
      return { measures: [], simulatedIds: [], hasChanges: false }
    }
    return applyPiWhatIf(parsed.piMeasures, piWhatIf)
  }, [parsed, piWhatIf])

  const piResult = useMemo(() => {
    if (!parsed?.ok || !parsed.piSectionPresent || !piIaData) return null
    if (!piWhatIfApplied.hasChanges) return piBaselineResult
    return scorePi(piWhatIfApplied.measures, piIaData, {
      sectionPresent: parsed.piSectionPresent,
      reportingPeriod: parsed.piReportingPeriod,
      ehrCertificationId: parsed.ehrCertificationId ?? null,
    })
  }, [parsed, piIaData, piWhatIfApplied, piBaselineResult])

  const iaBaselineResult = useMemo(() => {
    if (!parsed?.ok || !parsed.iaSectionPresent || !piIaData) return null
    return scoreIa(parsed.iaMeasures, piIaData, {
      smallPractice: DEFAULT_SCORING_OPTIONS.smallPractice,
      oneActivityStatus: DEFAULT_SCORING_OPTIONS.oneActivityStatus,
      sectionPresent: parsed.iaSectionPresent,
      reportingPeriod: parsed.iaReportingPeriod,
    })
  }, [parsed, piIaData])

  const iaWhatIfApplied = useMemo(() => {
    if (!parsed?.ok || !parsed.iaSectionPresent) {
      return { measures: [], simulatedIds: [], extraCount: 0, hasChanges: false }
    }
    return applyIaWhatIf(parsed.iaMeasures, iaWhatIf)
  }, [parsed, iaWhatIf])

  const iaResult = useMemo(() => {
    if (!parsed?.ok || !parsed.iaSectionPresent || !piIaData) return null
    return scoreIa(iaWhatIfApplied.measures, piIaData, {
      smallPractice: options.smallPractice,
      oneActivityStatus: options.oneActivityStatus,
      sectionPresent: parsed.iaSectionPresent,
      reportingPeriod: parsed.iaReportingPeriod,
      extraAttestedCount: iaWhatIfApplied.extraCount,
    })
  }, [parsed, piIaData, options.oneActivityStatus, options.smallPractice, iaWhatIfApplied])

  const piSubmitted = Boolean(options.smallPractice && options.piSubmitted)

  const resolvedWeights = useMemo(
    () =>
      resolveEffectiveWeights({
        smallPractice: options.smallPractice,
        piSubmitted,
        customWeights,
      }),
    [options.smallPractice, piSubmitted, customWeights],
  )

  const estimatesEnabled = (key: EstimateKey) => activeSampleId !== null || estimatesAdded.includes(key)
  const sources: ScoreSources = {
    pi: scoreSource(Boolean(piResult), piManualOverride, piWhatIfApplied.hasChanges, estimatesEnabled('pi')),
    ia: scoreSource(Boolean(iaResult), iaManualOverride, iaWhatIfApplied.hasChanges, estimatesEnabled('ia')),
    cost: estimatesEnabled('cost') ? 'estimate' : 'missing',
  }

  const effectiveOptions = useMemo<ScoringOptions>(
    () => ({
      ...options,
      weights: resolvedWeights.weights,
      piSubmitted,
      customWeights,
      piScore: piManualOverride ?? (piResult ? piResult.effectiveScore : options.piScore),
      iaScore: iaManualOverride ?? (iaResult ? iaResult.score : options.iaScore),
    }),
    [
      options,
      resolvedWeights.weights,
      piSubmitted,
      customWeights,
      piManualOverride,
      iaManualOverride,
      piResult,
      iaResult,
    ],
  )

  const findings = useMemo(() => {
    if (!data || !parsed) return []
    return validateQrda(parsed, data, {
      completenessPercent: DEFAULT_SCORING_OPTIONS.completenessPercent,
      piIaData: piIaData ?? undefined,
      smallPractice: DEFAULT_SCORING_OPTIONS.smallPractice,
      oneActivityStatus: DEFAULT_SCORING_OPTIONS.oneActivityStatus,
    })
  }, [data, parsed, piIaData])

  const findingSummary = useMemo(() => summarizeFindings(findings), [findings])

  const canModel = !!parsed && isSupportedProgram(parsed) && !findings.some(blocksModel)
  const categoryBlocked = [piBaselineResult, iaBaselineResult, piResult, iaResult].some(
    (result) => result?.evidenceStatus === 'blocked',
  )
  const originalBaseline = useMemo(() => {
    if (!data || !canModel) return null
    const defaults = defaultOptions()
    return scoreMeasures(inputs, data, {
      ...defaults,
      piScore: piBaselineResult?.effectiveScore ?? defaults.piScore,
      iaScore: iaBaselineResult?.score ?? defaults.iaScore,
    })
  }, [data, canModel, inputs, piBaselineResult, iaBaselineResult])
  const simulation = useMemo(
    () => (data && originalBaseline ? simulate(inputs, data, adjustments, effectiveOptions, originalBaseline) : null),
    [inputs, data, adjustments, effectiveOptions, originalBaseline],
  )

  // Keep the file baseline intact while isolating closures from changes to assumptions.
  const withoutClosures = useMemo(
    () => data && simulation?.measures.some(m => m.appliedClosures)
      ? scoreMeasures(inputs, data, effectiveOptions)
      : null,
    [data, inputs, effectiveOptions, simulation],
  )

  const missing = missingInputs(sources, DEFAULT_WEIGHTS)
  const estimateLabels = { pi: 'PI', ia: 'IA', cost: 'Cost' }
  const estimateValues = {
    pi: DEFAULT_SCORING_OPTIONS.piScore,
    ia: DEFAULT_SCORING_OPTIONS.iaScore,
    cost: DEFAULT_SCORING_OPTIONS.costScore,
  }
  const hasQuality = inputs.length > 0
  const coverageValid = Object.values(options.coverage ?? {}).every(validCoverage)
  const complete = Boolean(simulation && hasQuality && missing.length === 0 && coverageValid && !categoryBlocked)
  const search = useMemo(
    () => data && ({ inputs, data, adjustments, options: effectiveOptions }),
    [inputs, data, adjustments, effectiveOptions],
  )
  const roi = useMemo(
    () => (data && complete ? rankRoi(inputs, data, adjustments, effectiveOptions) : null),
    [complete, inputs, data, adjustments, effectiveOptions],
  )

  const readiness = useMemo(
    () => (data && parsed && parsed.ok ? buildReadinessReport(parsed, data) : null),
    [data, parsed],
  )

  const roiByKey = useMemo(
    () => new Map((roi?.entries ?? []).map((entry) => [entry.scoreKey, entry])),
    [roi],
  )

  const baselineByKey = useMemo(
    () => new Map((simulation?.baseline.measureScores ?? []).map((m) => [m.scoreKey, m])),
    [simulation],
  )

  const { topSixMeasures, excludedMeasures } = useMemo(() => {
    if (!simulation) return { topSixMeasures: [], excludedMeasures: [] }
    const topSix = simulation.measures
      .filter((m) => m.inTopSix)
      .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
    const excluded = simulation.measures
      .filter((m) => !m.inTopSix)
      .sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points
        const aid = a.measureId ?? a.uuid
        const bid = b.measureId ?? b.uuid
        return aid.localeCompare(bid, undefined, { numeric: true })
      })
    return { topSixMeasures: topSix, excludedMeasures: excluded }
  }, [simulation])

  const firstEditable = originalBaseline?.measureScores.find((measure) => measure.measureId)

  function showTab(tab: TabId, coverageKey: string | null = null) {
    setFocusCoverageKey(coverageKey)
    setActiveTab(tab)
  }

  const activeClosures = useMemo(() => {
    if (!simulation) return 0
    return simulation.measures.reduce((sum, m) => sum + Math.max(0, m.appliedClosures), 0)
  }, [simulation])

  const getPercentiles = useCallback(
    (uuid: string) => {
      if (!data) return null
      return data.measures[uuid]?.percentiles ?? data.measures[uuid.toUpperCase()]?.percentiles ?? null
    },
    [data],
  )

  /* ------------------------------- Handlers -------------------------------- */

  const handleClosuresChange = useCallback((scoreKey: string, closures: number) => {
    setAdjustments((prev) => {
      const next = { ...prev }
      if (!Number.isFinite(closures) || closures <= 0) delete next[scoreKey]
      else next[scoreKey] = Math.trunc(closures)
      return next
    })
  }, [])

  const handleApplyRoi = useCallback((scoreKey: string, additionalClosures: number) => {
    if (!Number.isFinite(additionalClosures) || additionalClosures <= 0) return
    const extra = Math.trunc(additionalClosures)
    setAdjustments((prev) => ({ ...prev, [scoreKey]: (prev[scoreKey] ?? 0) + extra }))
  }, [])

  const handleHighlightMeasure = useCallback((scoreKey: string | null) => {
    setHighlightedMeasure(scoreKey)
  }, [])

  const handleOptionsChange = useCallback((patch: Partial<ScoringOptions>) => {
    if (patch.weights !== undefined) {
      setCustomWeights(patch.weights)
    }
    setOptions((prev) => ({ ...prev, ...patch }))
  }, [])

  const handleCoverageChange = useCallback(
    (measureId: string, value: { reported: number; eligible: number } | null) => {
      setOptions((prev) => {
        const coverage = { ...prev.coverage }
        if (value === null) delete coverage[measureId]
        else coverage[measureId] = value
        return { ...prev, coverage }
      })
    },
    [],
  )

  const handleResetWeights = useCallback(() => {
    setCustomWeights(null)
    setOptions((prev) => ({ ...prev, weights: { ...DEFAULT_WEIGHTS } }))
  }, [])

  const handlePiChange = useCallback(
    (value: number) => {
      if (piResult) setPiManualOverride(value)
      else setOptions((prev) => ({ ...prev, piScore: value }))
    },
    [piResult],
  )

  const handleIaChange = useCallback(
    (value: number) => {
      if (iaResult) setIaManualOverride(value)
      else setOptions((prev) => ({ ...prev, iaScore: value }))
    },
    [iaResult],
  )

  const handleResetPiOverride = useCallback(() => setPiManualOverride(null), [])
  const handleResetIaOverride = useCallback(() => setIaManualOverride(null), [])

  const handleTogglePiAttestation = useCallback((measureId: string, value: boolean) => {
    setPiManualOverride(null)
    setPiWhatIf((prev) => ({
      ...prev,
      attestations: { ...prev.attestations, [measureId]: value },
    }))
  }, [])

  const handleTogglePiExclusion = useCallback(
    (exclusionId: string, value: boolean, relatedExclusionIds?: string[]) => {
      setPiManualOverride(null)
      setPiWhatIf((prev) => {
        const nextExclusions = { ...prev.exclusions }
        if (!value && relatedExclusionIds && relatedExclusionIds.length > 0) {
          for (const id of relatedExclusionIds) {
            nextExclusions[id] = false
          }
        } else {
          nextExclusions[exclusionId] = value
        }
        return { ...prev, exclusions: nextExclusions }
      })
    },
    [],
  )

  const handleResetPiWhatIf = useCallback(() => {
    setPiWhatIf(emptyPiWhatIf())
    setPiManualOverride(null)
  }, [])

  const handleToggleIaActivity = useCallback((measureId: string, value: boolean) => {
    setIaManualOverride(null)
    setIaWhatIf((prev) => ({
      ...prev,
      activities: { ...prev.activities, [measureId]: value },
    }))
  }, [])

  const handleIaExtraCountChange = useCallback((count: number) => {
    setIaManualOverride(null)
    setIaWhatIf((prev) => ({
      ...prev,
      extraSimulatedCount: Math.max(0, Math.min(2, Math.trunc(count))),
    }))
  }, [])

  const handleResetIaWhatIf = useCallback(() => {
    setIaWhatIf(emptyIaWhatIf())
    setIaManualOverride(null)
  }, [])

  function resetScenario(includeSimulation: boolean) {
    const snapshot = captureScenarioReset()
    if (includeSimulation) {
      snapshot.label = 'Simulation reset'
      snapshot.simulation = { adjustments, partBRevenue }
      setAdjustments({})
      setPartBRevenue(DEFAULT_PART_B_REVENUE)
    }
    showUndo(snapshot)
    setOptions(defaultOptions())
    setCustomWeights(null)
    setPiManualOverride(null)
    setIaManualOverride(null)
    setPiWhatIf(emptyPiWhatIf())
    setIaWhatIf(emptyIaWhatIf())
  }

  const handleUndoReset = useCallback(() => {
    if (!undoSnapshot) return
    if (undoSnapshot.simulation) {
      setAdjustments(undoSnapshot.simulation.adjustments)
      setPartBRevenue(undoSnapshot.simulation.partBRevenue)
    }
    setEstimatesAdded(undoSnapshot.estimatesAdded)
    setOptions(undoSnapshot.options)
    setCustomWeights(undoSnapshot.customWeights)
    setPiManualOverride(undoSnapshot.piManualOverride)
    setIaManualOverride(undoSnapshot.iaManualOverride)
    setPiWhatIf(undoSnapshot.piWhatIf)
    setIaWhatIf(undoSnapshot.iaWhatIf)
    dismissUndo()
  }, [undoSnapshot, dismissUndo])

  const closeUploadDialog = useCallback(() => setUploadDialogOpen(false), [])
  const handleDialogFileSelected = useCallback(
    (file: File) => {
      void handleFileSelected(file)
    },
    [handleFileSelected],
  )

  const canExport = Boolean(data && parsed?.ok && simulation && roi && source)

  const buildPlanInput = useCallback((): ActionPlanInput | null => {
    if (!data || !parsed || !parsed.ok || !simulation || !roi || !source) return null
    return {
      sourceName: source.name,
      parsed,
      findings,
      score: simulation.score,
      baseline: simulation.baseline,
      simulation,
      roi,
      readiness,
      data,
      options: effectiveOptions,
      partBRevenue,
      piResult,
      iaResult,
      piBaselineResult,
      iaBaselineResult,
      piManualOverride,
      iaManualOverride,
      piWhatIfActive: piWhatIfApplied.hasChanges,
      iaWhatIfActive: iaWhatIfApplied.hasChanges,
      piWhatIfMeasures: piWhatIfApplied.hasChanges ? piWhatIfApplied.measures : undefined,
      iaWhatIfMeasures: iaWhatIfApplied.hasChanges ? iaWhatIfApplied.measures : undefined,
    }
  }, [
    data,
    parsed,
    simulation,
    roi,
    source,
    findings,
    readiness,
    effectiveOptions,
    partBRevenue,
    piResult,
    iaResult,
    piBaselineResult,
    iaBaselineResult,
    piManualOverride,
    iaManualOverride,
    piWhatIfApplied,
    iaWhatIfApplied,
  ])

  const handleExportCsv = useCallback(() => {
    const input = buildPlanInput()
    if (!input) return
    const csv = buildActionPlanCsv(input)
    downloadTextFile(
      csv,
      'text/csv;charset=utf-8',
      `qppulse-action-plan-${exportStamp()}.csv`,
    )
  }, [buildPlanInput])

  const handleExportMarkdown = useCallback(() => {
    const input = buildPlanInput()
    if (!input) return
    const markdown = buildActionPlanMarkdown(input)
    downloadTextFile(
      markdown,
      'text/markdown;charset=utf-8',
      `qppulse-action-plan-${exportStamp()}.md`,
    )
  }, [buildPlanInput])

  const handlePrint = useCallback(() => {
    setPrintedAt(new Date().toISOString())
    window.print()
  }, [])

  /* -------------------------------- Render --------------------------------- */

  const printPlan = canExport ? buildPlanInput() : null
  const busy = busySampleId !== null || readingUpload
  const readinessYear = readiness?.nextYear ?? meta?.nextMeasureYear ?? 2027

  return (
    <div
      className="flex min-h-screen flex-col bg-canvas text-ink-900"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <WorkspaceDropOverlay visible={draggingFile} />
      <UploadDialog
        open={uploadDialogOpen}
        onClose={closeUploadDialog}
        onFileSelected={handleDialogFileSelected}
        busy={readingUpload}
      />
      <Banner />

      {/* Compact single-row sticky workspace header */}
      <header className="no-print sticky top-0 z-40 border-b border-rule bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex min-h-12 w-full max-w-[1380px] flex-nowrap items-center justify-between gap-1.5 px-3 py-1.5 sm:min-h-[52px] sm:gap-3 sm:px-6 lg:px-10">
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <QppulseMark />
            <h1 className="max-[379px]:sr-only text-[16px] font-bold leading-none tracking-[-0.03em] text-ink-900 sm:text-[17px]">
              QPPulse
            </h1>
            {meta ? (
              <span className="hidden rounded-md bg-ink-100/70 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink-600 sm:inline">
                {meta.measureYear}
              </span>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            {!loading && data ? (
              <>
                <SampleSwitcher
                  activeSampleId={activeSampleId}
                  busySampleId={busySampleId}
                  disabled={busy}
                  onSampleSelected={(sampleId) => void handleSampleSelected(sampleId)}
                />
                <UploadTrigger
                  disabled={busy}
                  loading={readingUpload}
                  onRequestUpload={() => setUploadDialogOpen(true)}
                  shortLabel="Upload"
                  className="btn-primary min-h-10 whitespace-nowrap px-2 text-[11px] sm:min-h-8 sm:px-3 sm:text-[12px]"
                  iconClassName="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5"
                />
              </>
            ) : null}
            {activeTab === 'overview' && <ExportMenu
              canExport={canExport}
              onExportCsv={handleExportCsv}
              onExportMarkdown={handleExportMarkdown}
              onPrint={handlePrint}
            />}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1380px] flex-1 space-y-2.5 px-4 pt-2.5 pb-6 sm:px-6 lg:px-10">
        {source && activeTab === 'overview' ? (
          <section className="print-only hidden print:block mb-5 border-b border-ink-300 pb-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h2 className="font-display text-[21px] font-medium tracking-[-0.015em] text-ink-900">
                QPPulse · 2026 hypothetical MIPS scenario
              </h2>
              <p className="break-all font-mono text-[11px] font-semibold text-ink-700">
                {source.name}
              </p>
            </div>
            <p className="mt-1 text-[11px] text-ink-600">
              Printed {fmtDateTime(printedAt)}
              {printPlan && <span className="block">{planSources(printPlan)}</span>}
            </p>
            {piWhatIfApplied.hasChanges ||
            iaWhatIfApplied.hasChanges ||
            activeClosures > 0 ? (
              <p className="mt-2 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900">
                What-if preview — not official CMS submission data
              </p>
            ) : null}
          </section>
        ) : null}
        {uploadError ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-lg border border-alert-200 bg-alert-50 px-3.5 py-2.5 text-[12px] font-medium text-alert-800"
          >
            <span>{uploadError}</span>
            <button
              type="button"
              onClick={() => setUploadError(null)}
              className="rounded p-0.5 text-alert-600 hover:bg-alert-100 hover:text-alert-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-alert-500"
              aria-label="Dismiss upload error"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {loading ? (
          <section className="card flex items-center gap-3 p-6" aria-live="polite">
            <LoaderCircle className="h-5 w-5 animate-spin text-clinical-700" aria-hidden="true" />
            <div>
              <p className="text-[13.5px] font-semibold text-ink-900">
                Loading quality measures…
              </p>
              <p className="mt-0.5 text-[12px] text-ink-600">
                Your file stays in your browser.
              </p>
            </div>
          </section>
        ) : dataError || !data || !meta ? (
          <section className="card border-alert-200 p-6" role="alert">
            <h2 className="font-display text-[22px] font-medium leading-snug tracking-[-0.015em] text-ink-900">
              Could not load quality measure data
            </h2>
            <p className="mt-1.5 max-w-[78ch] text-[12.5px] text-ink-600">
              {dataError ?? 'The quality measure data is not available right now.'}
            </p>
            <button
              type="button"
              className="btn-primary mt-4"
              onClick={() => {
                setLoading(true)
                setDataError(null)
                setUploadError(null)
                setReloadTick((tick) => tick + 1)
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Try again
            </button>
          </section>
        ) : !source || !parsed ? (
          <section className="card flex items-center gap-3 p-6" aria-live="polite">
            <LoaderCircle className="h-5 w-5 animate-spin text-clinical-700" aria-hidden="true" />
            <p className="text-[13px] font-semibold text-ink-900">Waiting for your quality file…</p>
          </section>
        ) : (
          <>
            {/* Refined segmented tab bar with live badges */}
            <div className="no-print flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
              <div
                role="tablist"
                aria-label="QPPulse views"
                className="inline-flex w-full items-center gap-0.5 rounded-lg bg-ink-100/80 p-0.5 sm:w-fit"
              >
                {TABS.map((tab) => {
                  const active = activeTab === tab.id
                  const Icon = tab.icon
                  const fullLabel =
                    tab.id === 'readiness' ? `${readinessYear} Preview` : tab.label
                  const compactLabel =
                    tab.id === 'readiness' ? String(readinessYear) : tab.shortLabel
                  let badge: ReactNode = null
                  if (tab.id === 'precheck') {
                    badge =
                      findingSummary.fail > 0 ? (
                        <span className="ml-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-alert-600 px-1 font-mono text-[11px] font-bold text-white tabular-nums">
                          {findingSummary.fail}
                        </span>
                      ) : findingSummary.warn > 0 ? (
                        <span className="ml-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-amber-700 px-1 font-mono text-[11px] font-bold text-white tabular-nums">
                          {findingSummary.warn}
                        </span>
                      ) : null
                  } else if (tab.id === 'readiness' && readiness) {
                    const removedCount = readiness.removedInSample.length
                    const updatedCount = readiness.versionChangedInSample.length
                    const year = readiness.nextYear
                    if (removedCount > 0) {
                      const badgeTitle = `${removedCount} not in ${year} list${
                        updatedCount > 0
                          ? ` · ${updatedCount} ID update${updatedCount === 1 ? '' : 's'}`
                          : ''
                      }`
                      badge = (
                        <span
                          title={badgeTitle}
                          aria-label={badgeTitle}
                          className="ml-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-amber-700 px-1 font-mono text-[11px] font-bold text-white tabular-nums"
                        >
                          {removedCount}
                        </span>
                      )
                    } else if (updatedCount > 0) {
                      const badgeTitle = `${updatedCount} ID update${
                        updatedCount === 1 ? '' : 's'
                      } in ${year}`
                      badge = (
                        <span
                          title={badgeTitle}
                          aria-label={badgeTitle}
                          className="ml-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-clinical-100 px-1 font-mono text-[11px] font-bold text-clinical-700 tabular-nums"
                        >
                          {updatedCount}
                        </span>
                      )
                    }
                  }
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      id={`tab-${tab.id}`}
                      aria-selected={active}
                      aria-label={fullLabel}
                      aria-controls={`panel-${tab.id}`}
                      tabIndex={active ? 0 : -1}
                      onClick={() => showTab(tab.id)}
                      onKeyDown={(event) => {
                        const index = TABS.findIndex((t) => t.id === tab.id)
                        let nextIndex: number | null = null
                        if (event.key === 'ArrowRight') nextIndex = (index + 1) % TABS.length
                        else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + TABS.length) % TABS.length
                        else if (event.key === 'Home') nextIndex = 0
                        else if (event.key === 'End') nextIndex = TABS.length - 1
                        if (nextIndex === null) return
                        event.preventDefault()
                        const next = TABS[nextIndex]
                        showTab(next.id)
                        document.getElementById(`tab-${next.id}`)?.focus()
                      }}
                      className={`inline-flex min-h-8 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 text-[11.5px] font-medium transition-[background-color,color,box-shadow] focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 sm:flex-none sm:px-2.5 ${
                        active
                          ? 'bg-white font-semibold text-ink-900 shadow-sm'
                          : 'text-ink-600 hover:bg-white/60 hover:text-ink-900'
                      }`}
                    >
                      <Icon
                        className={`hidden h-3.5 w-3.5 sm:block ${
                          active ? 'text-clinical-700' : 'text-ink-500'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="sm:hidden">{compactLabel}</span>
                      <span className="hidden sm:inline">{fullLabel}</span>
                      {badge}
                    </button>
                  )
                })}
              </div>

              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-600">
                {activeSampleId !== null ? (
                  <span className="text-[12px] font-medium text-ink-600">Demo sample: {SAMPLE_FILES.find((sample) => sample.id === activeSampleId)?.label}</span>
                ) : (
                  <>
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-care-600"
                      aria-hidden="true"
                    />
                    <span
                      className="max-w-[160px] truncate font-mono text-[11px] text-ink-500 sm:max-w-[240px]"
                      title={source.name}
                    >
                      {source.name}
                    </span>
                  </>
                )}
                {parsed.ok && parsed.programName ? (
                  <span className="whitespace-nowrap rounded-md bg-ink-100/70 px-1.5 py-0.5 text-[11px] font-medium text-ink-700">
                    {programNameLabel(parsed.programName)}
                  </span>
                ) : null}
                <span className="inline-flex min-h-6 items-center whitespace-nowrap rounded-md bg-ink-100/70 px-2 py-0.5 text-[11px] font-medium tabular-nums text-ink-600">
                  {parsed.ok
                    ? `${parsed.measures.length} measure${parsed.measures.length === 1 ? '' : 's'} · stays in browser`
                    : 'could not read file'}
                </span>
              </div>
            </div>

            <div
              role="tabpanel"
              id={`panel-${activeTab}`}
              aria-labelledby={`tab-${activeTab}`}
              className="focus:outline-none"
            >
              {activeTab === 'overview' ? (
                !parsed.ok ? (
                  <section className="card border-alert-200 p-5 sm:p-6" role="alert">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-alert-50 text-alert-700">
                        <CircleX className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-pretty font-display text-[22px] font-medium leading-snug tracking-[-0.015em] text-ink-900 sm:text-[25px]">
                          Could not read this file
                        </h2>
                        <p className="mt-1 text-[12.5px] text-ink-600">
                          {parsed.error?.message ?? 'The file is not valid XML.'}
                        </p>
                        {parsed.error?.detail ? (
                          <details className="mt-2 rounded-lg border border-alert-200 bg-white px-3 py-2">
                            <summary className="cursor-pointer text-[11px] font-semibold text-alert-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-alert-500">
                              Technical details (for EHR vendor)
                            </summary>
                            <p className="mt-2 font-mono text-[11px] font-semibold text-alert-700">
                              {parsed.error.code}
                            </p>
                            <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-alert-800">
                              {parsed.error.detail}
                            </pre>
                          </details>
                        ) : null}
                        <p className="mt-2 max-w-[78ch] text-[12.5px] text-ink-600">
                          No measures could be read from this file. Re-export it from your EHR and drop it anywhere on the page, or pick a sample above.
                        </p>
                        <div className="mt-3.5 flex flex-wrap gap-2">
                          <button
                            type="button"
                            className="btn-primary"
                            onClick={() => showTab('precheck')}
                          >
                            <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            Open QRDA-III Analysis
                          </button>
                          <button
                            type="button"
                            className="btn-ghost"
                            onClick={() => void handleSampleSelected(SAMPLE_FILES[0].id)}
                          >
                            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            Load At-risk clinic
                          </button>
                        </div>
                      </div>
                    </div>
                  </section>
                ) : !canModel ? (
                  <section className="card p-5" role="alert">
                    <h2 className="card-title">Score unavailable</h2>
                    <p className="my-2 text-sm">{!isSupportedProgram(parsed)
                      ? 'This simulator covers 2026 Traditional MIPS individual reporting only.'
                      : 'Resolve the file or reporting period issues before modeling a score.'}</p>
                    <button className="btn-primary" onClick={() => showTab('precheck')}>Open QRDA-III Analysis</button>
                  </section>
                ) : simulation ? (
                  <div className="space-y-2.5">
                    {roi && activeSampleId === SAMPLE_FILES[0].id && (
                      <QuickStart target={simulation.score.threshold} reached={simulation.score.aboveThreshold} />
                    )}
                    <details className="text-xs text-ink-600">
                      <summary className="cursor-pointer font-medium">Baseline assumptions and reporting limits</summary>
                      <p className="mt-1 max-w-prose">
                        The baseline uses original counts, standard weights and {DEFAULT_SCORING_OPTIONS.completenessPercent}% assumed coverage.
                        {' '}Starting values include {piBaselineResult ? 'reported PI' : `estimated PI ${estimateValues.pi}%`},
                        {' '}{iaBaselineResult ? 'reported IA' : `estimated IA ${estimateValues.ia}%`} and estimated Cost {estimateValues.cost}%.
                        {' '}Only the projection changes when you edit a scenario.
                      </p>
                      <p className="mt-1 max-w-prose">Confirm MIPS participation, special status and exceptions in QPP. This model assumes standard individual reporting unless you change the controls. It excludes specialty sets, claims measures, facility scoring, improvement points and later benchmarks. CMS calculates Cost from claims and attribution.</p>
                      <p className="mt-1 max-w-prose">Verify all-payer coverage per measure, certified EHR use, active engagement, exclusions and actual activity dates separately. Simulations describe hypothetical counts only.</p>
                    </details>
                    {parsed.measures.length === 0 ? (
                      <div
                        className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-[12px] text-amber-900"
                        title="Expected measure organizer templateId 2.16.840.1.113883.10.20.27.3.1 with a readable eMeasureUuid."
                      >
                        <strong className="font-semibold">No measures found in this file.</strong>{' '}
                        The file opened, but it has no quality measure entries. Ask your EHR vendor for a complete QRDA-III export.
                      </div>
                    ) : null}

                    {roi ? (
                      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1.55fr)_minmax(340px,1fr)] xl:items-start print:grid-cols-1">
                        <ScoreHero
                          withoutClosures={withoutClosures}
                          sources={sources}
                          score={simulation.score}
                          baseline={simulation.baseline}
                          simulation={simulation}
                          measureYear={meta.measureYear}
                        />
                        <div className="card flex min-w-0 flex-col divide-y divide-rule-soft overflow-hidden">
                          <RoiCallout
                            roi={roi}
                            score={simulation.score}
                            simulation={simulation}
                            onApply={handleApplyRoi}
                            onHighlightMeasure={handleHighlightMeasure}
                          />
                          {search && !simulation.score.aboveThreshold && (
                            <TargetPlan search={search} target={simulation.score.threshold} onApply={(next) => {
                              setAdjustments(next)
                              requestAnimationFrame(() => document.getElementById('gap-explanation')?.focus())
                            }} />
                          )}
                          <RevenueEstimator
                            score={simulation.score}
                            partBRevenue={partBRevenue}
                            onPartBRevenueChange={setPartBRevenue}
                          />
                        </div>
                      </div>
                    ) : (
                      <section id="score-summary" tabIndex={-1} className="card scroll-mt-20 p-4" aria-labelledby="composite-heading">
                        <h2 id="composite-heading" className="card-title">MIPS Score · Incomplete</h2>
                        {categoryBlocked && <p role="alert">Check the PI and IA evidence or reset the simulation.</p>}
                        {!coverageValid && <p role="alert">Expand measures marked “Invalid coverage” and correct the reported and eligible counts.</p>}
                        {hasQuality && coverageValid && (
                          <p className="mt-1 text-sm">
                            Quality score <strong>{fmtNumber(simulation.score.qualityCategoryScore, 1)} / 100</strong>
                          </p>
                        )}
                        {missing.length > 0 && (
                          <p className="mt-1 text-xs text-ink-600">
                            {missing.map((key) => estimateLabels[key]).join(', ')} {missing.length === 1 ? 'is' : 'are'} missing.
                            {' '}Payment impact and plan exports require a complete score.
                          </p>
                        )}
                        {hasQuality && missing.length > 0 && (
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              className="btn-primary no-print min-h-10 sm:min-h-8"
                              onClick={() => {
                                const first = missing[0]
                                setEstimatesAdded([...estimatesAdded, ...missing])
                                requestAnimationFrame(() => {
                                  const slider = document.getElementById(`scenario-${first}`)
                                  slider?.focus({ preventScroll: true })
                                  slider?.scrollIntoView({ block: 'center', behavior: 'instant' })
                                })
                              }}
                            >
                              Add estimates
                            </button>
                            <span className="text-xs text-ink-600">
                              The fixed baseline uses {missing.map((key) => `${estimateLabels[key]} ${estimateValues[key]}%`).join(', ')}.
                              {' '}Edit the projection under Scoring assumptions.
                            </span>
                          </div>
                        )}
                      </section>
                    )}

                    {/* Main 2-column Simulator Body: Measures (~68%) + Sticky Right Rail (~32%) */}
                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_356px] xl:items-start print:grid-cols-1">
                      <section
                        id="quality-section"
                        aria-labelledby="top-six-heading"
                        className="min-w-0 scroll-mt-24 space-y-2"
                      >
                        {/* Single compact toolbar: jump pills + selection summary + actions */}
                        {(() => {
                          const qSel = simulation.score.qualitySelection
                          const requiredMeasure = qSel.requiredMeasureKey
                            ? simulation.measures.find((m) => m.scoreKey === qSel.requiredMeasureKey)
                            : null
                          const displacedMeasures = qSel.displacedByRequirementKeys
                            .map((key) => simulation.measures.find((m) => m.scoreKey === key))
                            .filter((m): m is (typeof simulation.measures)[number] => Boolean(m))
                          const reqTag = requiredMeasure
                            ? requiredMeasure.measureId ?? requiredMeasure.cmsId ?? 'measure'
                            : null
                          return (
                            <div className="no-print space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b border-rule pb-1.5 text-[11px]">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <nav
                                    aria-label="Jump to category"
                                    className="flex flex-wrap items-center gap-1.5"
                                  >
                                    {(['pi', 'ia'] as const).map((key) => {
                                      const category = simulation.score.categories[key]
                                      const target = sources[key] === 'estimate' || sources[key] === 'missing' ? 'scoring-assumptions' : `${key}-section`
                                      return (
                                        <a
                                          key={key}
                                          href={`#${target}`}
                                          onClick={(event) => {
                                            event.preventDefault()
                                            scrollToSection(target)
                                          }}
                                          className="inline-flex min-h-10 sm:min-h-6 items-center gap-1.5 whitespace-nowrap rounded-md border border-rule bg-white px-2 py-0.5 font-medium text-ink-800 transition-colors hover:border-clinical-300 hover:text-clinical-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
                                        >
                                          <span className={`h-1.5 w-1.5 rounded-full ${key === 'pi' ? 'bg-[#1F7A8C]' : 'bg-care-600'}`} aria-hidden="true" />
                                          <span>{key.toUpperCase()}</span>
                                          <span className="text-ink-600 tabular-nums">
                                            {category.weight === 0
                                              ? key === 'pi' && simulation.score.piReweighted ? 'Reweighted 0%' : '0% weight'
                                              : sourceLabels[sources[key]]}
                                          </span>
                                        </a>
                                      )
                                    })}
                                  </nav>

                                  {qSel.totalSubmitted > 0 ? (
                                    qSel.missingOutcomeOrHighPriority ? (
                                      <span className="inline-flex min-h-6 items-center gap-1 whitespace-nowrap rounded-md border border-alert-200 bg-alert-50 px-2 py-0.5 text-[11px] font-semibold text-alert-800">
                                        Missing outcome/HP · 0 slot
                                      </span>
                                    ) : qSel.usedHighPriorityFallback ? (
                                      <span
                                        className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-clinical-200 bg-clinical-50 px-2 py-0.5 text-[11px] font-semibold text-clinical-700"
                                        title="High-priority measure included as fallback (no outcome measure in file)"
                                      >
                                        HP included
                                        {reqTag ? (
                                          <span className="font-mono font-semibold">· {reqTag}</span>
                                        ) : null}
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-care-200 bg-care-50 px-2 py-0.5 text-[11px] font-semibold text-care-800">
                                        Outcome included
                                        {reqTag ? (
                                          <span className="font-mono font-semibold">· {reqTag}</span>
                                        ) : null}
                                      </span>
                                    )
                                  ) : null}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  {activeClosures > 0 ? (
                                    <span className="pill-care min-h-6 whitespace-nowrap py-0.5 text-[11px] tabular-nums">
                                      {activeClosures} patient{activeClosures === 1 ? '' : 's'} simulated
                                    </span>
                                  ) : null}
                                  {(!parsed.piSectionPresent || !parsed.iaSectionPresent) &&
                                  activeSampleId && activeSampleId !== 'complete-with-pi-ia.xml' ? (
                                    <button
                                      type="button"
                                      onClick={() => void handleSampleSelected('complete-with-pi-ia.xml')}
                                      disabled={busy}
                                      className="inline-flex min-h-6 items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold text-clinical-700 underline decoration-clinical-300 underline-offset-2 hover:text-clinical-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 disabled:opacity-50"
                                    >
                                      Load Full (PI + IA)
                                    </button>
                                  ) : null}
                                  <button
                                    type="button"
                                    className="btn-ghost min-h-6 px-2 py-0.5 text-[11px]"
                                    onClick={() => resetScenario(true)}
                                  >
                                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                                    Reset simulation
                                  </button>
                                </div>
                              </div>

                              {displacedMeasures.length > 0 && requiredMeasure ? (
                                <p className="text-[11px] leading-snug text-amber-900">
                                  Kept{' '}
                                  <span className="font-semibold">
                                    Measure {requiredMeasure.measureId ?? requiredMeasure.uuid}
                                  </span>{' '}
                                  ({qSel.hasOutcomeMeasure ? 'outcome' : 'high priority'}) — moved{' '}
                                  <span className="font-semibold">
                                    {displacedMeasures
                                      .map((m) => `Measure ${m.measureId ?? m.uuid}`)
                                      .join(', ')}
                                  </span>{' '}
                                  out of the top 6.
                                </p>
                              ) : null}
                            </div>
                          )
                        })()}

                        {/* Top 6 + Backup scoring measures (single compact table) */}
                        <MeasureTable
                          score={simulation.score}
                          measures={topSixMeasures}
                          backups={excludedMeasures}
                          baselineByKey={baselineByKey}
                          roiByKey={roiByKey}
                          bestRoiKey={roi?.best?.scoreKey ?? null}
                          highlightedMeasure={highlightedMeasure}
                          getPercentiles={getPercentiles}
                          measureYear={meta.measureYear}
                          completenessThreshold={meta.dataCompletenessThreshold}
                          coverage={options.coverage}
                          assumedPercent={options.completenessPercent}
                          focusCoverageKey={focusCoverageKey}
                          onCoverageChange={handleCoverageChange}
                          onClosuresChange={handleClosuresChange}
                        />

                        {/* PI & IA Breakdown */}
                        <PiIaSection
                          piSectionPresent={parsed.piSectionPresent}
                          iaSectionPresent={parsed.iaSectionPresent}
                          piMeasures={piWhatIfApplied.hasChanges ? piWhatIfApplied.measures : parsed.piMeasures}
                          iaMeasures={iaWhatIfApplied.hasChanges ? iaWhatIfApplied.measures : parsed.iaMeasures}
                          piReportingPeriod={parsed.piReportingPeriod}
                          iaReportingPeriod={parsed.iaReportingPeriod}
                          piBaselineResult={piBaselineResult}
                          iaBaselineResult={iaBaselineResult}
                          piResult={piResult}
                          iaResult={iaResult}
                          piSimulatedIds={piWhatIfApplied.simulatedIds}
                          iaSimulatedIds={iaWhatIfApplied.simulatedIds}
                          piHasWhatIf={piWhatIfApplied.hasChanges}
                          iaHasWhatIf={iaWhatIfApplied.hasChanges}
                          iaExtraSimulatedCount={iaWhatIfApplied.extraCount}
                          piIaData={piIaData}
                          piManualOverride={piManualOverride}
                          iaManualOverride={iaManualOverride}
                          smallPractice={options.smallPractice}
                          onTogglePiAttestation={handleTogglePiAttestation}
                          onTogglePiExclusion={handleTogglePiExclusion}
                          onResetPiWhatIf={handleResetPiWhatIf}
                          onToggleIaActivity={handleToggleIaActivity}
                          onIaExtraCountChange={handleIaExtraCountChange}
                          onResetIaWhatIf={handleResetIaWhatIf}
                        />
                      </section>

                      {/* Sticky right rail: Scenario Controls */}
                      <aside className="min-w-0 space-y-2.5 xl:sticky xl:top-[57px] xl:max-h-[calc(100vh-69px)] xl:overflow-y-auto xl:pr-1">
                        <div className="no-print">
                          <ScenarioControls
                            options={effectiveOptions}
                            meta={meta}
                            score={simulation.score}
                            piResult={piResult}
                            sources={sources}
                            isSample={activeSampleId !== null}
                            hasCustomWeights={customWeights !== null}
                            onChange={handleOptionsChange}
                            onPiChange={handlePiChange}
                            onIaChange={handleIaChange}
                            onResetPiOverride={handleResetPiOverride}
                            onResetIaOverride={handleResetIaOverride}
                            onResetPiWhatIf={handleResetPiWhatIf}
                            onResetIaWhatIf={handleResetIaWhatIf}
                            onResetWeights={handleResetWeights}
                            onReset={() => resetScenario(false)}
                          />
                        </div>
                      </aside>
                    </div>
                  </div>
                ) : null
              ) : activeTab === 'precheck' ? (
                <Suspense fallback={<TabPanelSkeleton />}>
                  <PreCheckInspector
                    xml={source.xml}
                    onExportJson={(json) => downloadTextFile(json, 'application/json', `qppulse-${activeSampleId ? 'DEMO-' : ''}quality-${exportStamp()}.json`)}
                    findings={findings}
                    data={data}
                    reference={piIaData}
                    onExport={(report) => downloadTextFile(report, 'text/plain;charset=utf-8', `qppulse-file-analysis-${exportStamp()}.txt`)}
                    parsed={parsed}
                    sourceName={source.name}
                    demo={activeSampleId !== null}
                    onSimulate={canModel && hasQuality ? () => showTab('overview') : undefined}
                    onReviewCompleteness={firstEditable ? () => showTab('overview', firstEditable.scoreKey) : undefined}
                  />
                </Suspense>
              ) : readiness ? (
                <Suspense fallback={<TabPanelSkeleton />}>
                  <Readiness2027 report={readiness} data={data} />
                </Suspense>
              ) : (
                <section className="card p-5">
                  <h2 className="font-display text-[22px] font-medium tracking-[-0.015em] text-ink-900">
                    Nothing to compare for {meta.nextMeasureYear}
                  </h2>
                  <p className="mt-1 max-w-[78ch] text-[12.5px] leading-relaxed text-ink-600">
                    The file did not include readable measures, so QPPulse cannot compare it with CMS {meta.nextMeasureYear} data.
                  </p>
                </section>
              )}
            </div>

            <DataFooter meta={meta} />
          </>
        )}
      </main>

      {undoSnapshot && activeTab === 'overview' ? (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl bg-ink-900 px-3.5 py-2 text-[12px] font-medium text-white shadow-xl sm:bottom-5 sm:left-auto sm:right-5 sm:translate-x-0"
        >
          <span>{undoSnapshot.label}</span>
          <button
            type="button"
            onClick={handleUndoReset}
            className="inline-flex min-h-7 items-center rounded-md bg-white/15 px-2.5 text-[11.5px] font-semibold text-white transition-colors hover:bg-white/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-300"
          >
            Undo
          </button>
        </div>
      ) : null}
    </div>
  )
}
