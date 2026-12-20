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
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { Banner } from './components/Banner'
import { DataFooter } from './components/DataFooter'
import { MeasureCard } from './components/MeasureCard'
import { PiIaSection } from './components/PiIaSection'
import { RevenueEstimator } from './components/RevenueEstimator'
import { RoiCallout } from './components/RoiCallout'
import { ScenarioControls } from './components/ScenarioControls'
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
import { summarizeFindings, validateQrda } from './core/validator'
import { buildActionPlanMarkdown, type ActionPlanInput } from './lib/actionPlan'
import { SAMPLE_FILES } from './lib/constants'
import { programNameLabel } from './lib/copy'
import { buildActionPlanCsv } from './lib/exportCsv'
import { fmtDateTime, fmtNumber, fmtPoints } from './lib/format'

const CategoryChart = lazy(() => import('./components/CategoryChart'))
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

const TABS: Array<{ id: TabId; label: string; icon: typeof ChartBar }> = [
  { id: 'overview', label: 'Score & Simulator', icon: ChartBar },
  { id: 'precheck', label: 'File Check', icon: FileSearch },
  { id: 'readiness', label: '2027 Preview', icon: GitCompareArrows },
]

function QppulseMark() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      className="h-8 w-8 shrink-0"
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

function ChartSkeleton() {
  return (
    <div className="card animate-pulse p-4 sm:p-5" aria-hidden="true">
      <div className="flex h-5 items-center justify-between gap-2">
        <div className="h-3 w-28 rounded bg-ink-200" />
        <div className="h-4 w-20 rounded-full bg-ink-100" />
      </div>
      <div className="mt-3 flex h-[144px] w-full flex-col justify-around py-2">
        <div className="h-3 w-5/6 rounded bg-ink-100" />
        <div className="h-3 w-4/5 rounded bg-ink-100" />
        <div className="h-3 w-3/5 rounded bg-ink-100" />
        <div className="h-3 w-4/6 rounded bg-ink-100" />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-rule-soft pt-3">
        <div className="h-4 rounded bg-ink-100" />
        <div className="h-4 rounded bg-ink-100" />
        <div className="h-4 rounded bg-ink-100" />
        <div className="h-4 rounded bg-ink-100" />
      </div>
    </div>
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
  const [printedAt, setPrintedAt] = useState<string>(() => new Date().toISOString())

  const requestRef = useRef(0)
  const dragDepthRef = useRef(0)

  useEffect(() => {
    const markPrintTime = () => setPrintedAt(new Date().toISOString())
    window.addEventListener('beforeprint', markPrintTime)
    return () => window.removeEventListener('beforeprint', markPrintTime)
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
        setData(json)
        setPiIaData(piIaJson)
        setSource({ name: SAMPLE_FILES[0].id, xml })
        setActiveSampleId(SAMPLE_FILES[0].id)
        setAdjustments({})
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

  const resetForSource = useCallback(() => {
    setAdjustments({})
    setOptions(defaultOptions())
    setCustomWeights(null)
    setPiManualOverride(null)
    setIaManualOverride(null)
    setPiWhatIf(emptyPiWhatIf())
    setIaWhatIf(emptyIaWhatIf())
    setPartBRevenue(DEFAULT_PART_B_REVENUE)
    setUploadError(null)
  }, [])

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
    })
  }, [parsed, piIaData, piWhatIfApplied, piBaselineResult])

  const iaBaselineResult = useMemo(() => {
    if (!parsed?.ok || !parsed.iaSectionPresent || !piIaData) return null
    return scoreIa(parsed.iaMeasures, piIaData, {
      smallPractice: options.smallPractice,
      sectionPresent: parsed.iaSectionPresent,
      reportingPeriod: parsed.iaReportingPeriod,
    })
  }, [parsed, piIaData, options.smallPractice])

  const iaWhatIfApplied = useMemo(() => {
    if (!parsed?.ok || !parsed.iaSectionPresent) {
      return { measures: [], simulatedIds: [], extraCount: 0, hasChanges: false }
    }
    return applyIaWhatIf(parsed.iaMeasures, iaWhatIf)
  }, [parsed, iaWhatIf])

  const iaResult = useMemo(() => {
    if (!parsed?.ok || !parsed.iaSectionPresent || !piIaData) return null
    if (!iaWhatIfApplied.hasChanges) return iaBaselineResult
    return scoreIa(iaWhatIfApplied.measures, piIaData, {
      smallPractice: options.smallPractice,
      sectionPresent: parsed.iaSectionPresent,
      reportingPeriod: parsed.iaReportingPeriod,
      extraAttestedCount: iaWhatIfApplied.extraCount,
    })
  }, [parsed, piIaData, options.smallPractice, iaWhatIfApplied, iaBaselineResult])

  const piSubmitted = Boolean(parsed?.ok && parsed.piSectionPresent && parsed.piMeasures.length > 0)

  const resolvedWeights = useMemo(
    () =>
      resolveEffectiveWeights({
        smallPractice: options.smallPractice,
        piSubmitted,
        customWeights,
      }),
    [options.smallPractice, piSubmitted, customWeights],
  )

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
      completenessPercent: options.completenessPercent,
      piIaData: piIaData ?? undefined,
      smallPractice: options.smallPractice,
    })
  }, [data, parsed, options.completenessPercent, options.smallPractice, piIaData])

  const findingSummary = useMemo(() => summarizeFindings(findings), [findings])

  const simulation = useMemo(
    () => (data ? simulate(inputs, data, adjustments, effectiveOptions) : null),
    [inputs, data, adjustments, effectiveOptions],
  )

  const roi = useMemo(
    () => (data ? rankRoi(inputs, data, adjustments, effectiveOptions) : null),
    [inputs, data, adjustments, effectiveOptions],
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

  const handleResetAdjustments = useCallback(() => setAdjustments({}), [])

  const handleHighlightMeasure = useCallback((scoreKey: string | null) => {
    setHighlightedMeasure(scoreKey)
  }, [])

  const handleOptionsChange = useCallback((patch: Partial<ScoringOptions>) => {
    if (patch.weights !== undefined) {
      setCustomWeights(patch.weights)
    }
    setOptions((prev) => ({ ...prev, ...patch }))
  }, [])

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

  const handleResetScenario = useCallback(() => {
    setOptions(defaultOptions())
    setCustomWeights(null)
    setPiManualOverride(null)
    setIaManualOverride(null)
    setPiWhatIf(emptyPiWhatIf())
    setIaWhatIf(emptyIaWhatIf())
  }, [])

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

  const busy = busySampleId !== null || readingUpload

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

      {/* Compact sticky workspace header */}
      <header className="no-print sticky top-0 z-40 border-b border-rule bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1380px] flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2.5 sm:px-6 lg:px-10">
          <div className="flex min-w-0 items-center gap-2.5">
            <QppulseMark />
            <div className="flex items-baseline gap-2">
              <h1 className="text-[17px] font-bold leading-none tracking-[-0.03em] text-ink-900">
                QPPulse
              </h1>
              {meta ? (
                <span className="hidden rounded-md border border-rule bg-ink-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-600 sm:inline">
                  {meta.measureYear}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-2 sm:w-auto">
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
                />
              </>
            ) : null}
            <ExportMenu
              canExport={canExport}
              onExportCsv={handleExportCsv}
              onExportMarkdown={handleExportMarkdown}
              onPrint={handlePrint}
            />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1380px] flex-1 space-y-5 px-4 py-5 sm:px-6 lg:px-10">
        {source ? (
          <section className="print-only hidden print:block mb-5 border-b border-ink-300 pb-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h2 className="font-display text-[21px] font-medium tracking-[-0.015em] text-ink-900">
                QPPulse · 2026 MIPS Summary
              </h2>
              <p className="break-all font-mono text-[11px] font-semibold text-ink-700">
                {source.name}
              </p>
            </div>
            <p className="mt-1 text-[11px] text-ink-600">
              Printed {fmtDateTime(printedAt)}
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
                className="inline-flex w-full flex-wrap gap-0.5 rounded-lg border border-rule bg-ink-50/80 p-0.5 sm:w-fit sm:flex-nowrap"
              >
                {TABS.map((tab) => {
                  const active = activeTab === tab.id
                  const Icon = tab.icon
                  const label = tab.label
                  let badge: ReactNode = null
                  if (tab.id === 'precheck') {
                    badge =
                      findingSummary.fail > 0 ? (
                        <span className="ml-1 inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-alert-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                          {findingSummary.fail}
                        </span>
                      ) : findingSummary.warn > 0 ? (
                        <span className="ml-1 inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-amber-700 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                          {findingSummary.warn}
                        </span>
                      ) : null
                  } else if (tab.id === 'readiness' && readiness) {
                    const count =
                      readiness.removedInSample.length > 0
                        ? readiness.removedInSample.length
                        : readiness.sampleImpact.length
                    const badgeTitle = `${count} measure${count === 1 ? '' : 's'} with ${readiness.nextYear} updates in this file`
                    badge =
                      readiness.removedInSample.length > 0 ? (
                        <span
                          title={badgeTitle}
                          className="ml-1 inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-amber-700 px-1 font-mono text-[10px] font-bold text-white tabular-nums"
                        >
                          {readiness.removedInSample.length}
                        </span>
                      ) : (
                        <span
                          title={badgeTitle}
                          className="ml-1 inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-clinical-100 px-1 font-mono text-[10px] font-bold text-clinical-700 tabular-nums"
                        >
                          {readiness.sampleImpact.length}
                        </span>
                      )
                  }
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      id={`tab-${tab.id}`}
                      aria-selected={active}
                      aria-controls={`panel-${tab.id}`}
                      tabIndex={active ? 0 : -1}
                      onClick={() => setActiveTab(tab.id)}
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
                        setActiveTab(next.id)
                        document.getElementById(`tab-${next.id}`)?.focus()
                      }}
                      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-[12px] font-medium transition-[background-color,color,box-shadow] focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 ${
                        active
                          ? 'bg-white font-semibold text-ink-900 ring-1 ring-rule'
                          : 'text-ink-600 hover:bg-white/60 hover:text-ink-900'
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 ${active ? 'text-clinical-700' : 'text-ink-500'}`}
                        aria-hidden="true"
                      />
                      <span>{label}</span>
                      {badge}
                    </button>
                  )
                })}
              </div>

              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-600">
                {activeSampleId !== null ? (
                  <UploadTrigger
                    disabled={busy}
                    loading={readingUpload}
                    onRequestUpload={() => setUploadDialogOpen(true)}
                    label="Sample · Upload your EHR XML"
                    title="Sample file loaded — upload your own QRDA-III XML export from your EHR"
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-clinical-200 bg-clinical-50 px-2.5 py-0.5 text-[10.5px] font-semibold text-clinical-700 transition-colors hover:border-clinical-300 hover:bg-clinical-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 disabled:cursor-wait disabled:opacity-50"
                    iconClassName="h-3 w-3 shrink-0"
                  />
                ) : (
                  <>
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-care-600"
                      aria-hidden="true"
                    />
                    <span
                      className="max-w-[160px] truncate font-mono text-[10.5px] text-ink-500 sm:max-w-[240px]"
                      title={source.name}
                    >
                      {source.name}
                    </span>
                    <UploadTrigger
                      disabled={busy}
                      loading={readingUpload}
                      onRequestUpload={() => setUploadDialogOpen(true)}
                      label="Replace file"
                      title="Replace with another QRDA-III XML export from your EHR"
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded px-1 py-0.5 text-[10.5px] font-semibold text-clinical-700 underline decoration-clinical-300 underline-offset-2 transition-colors hover:text-clinical-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 disabled:cursor-wait disabled:opacity-50"
                      iconClassName="h-3 w-3 shrink-0"
                    />
                  </>
                )}
                {parsed.ok && parsed.programName ? (
                  <span className="whitespace-nowrap rounded-md border border-rule bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-ink-700">
                    {programNameLabel(parsed.programName)}
                  </span>
                ) : null}
                <span className="text-ink-400" aria-hidden="true">·</span>
                <span className="tabular-nums">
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
                            <p className="mt-2 font-mono text-[10.5px] font-semibold text-alert-700">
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
                            onClick={() => setActiveTab('precheck')}
                          >
                            <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            Open File Check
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
                ) : simulation && roi ? (
                  <div className="space-y-5">
                    {parsed.measures.length === 0 ? (
                      <div
                        className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12px] text-amber-900"
                        title="Expected measure organizer templateId 2.16.840.1.113883.10.20.27.3.1 with a readable eMeasureUuid."
                      >
                        <strong className="font-semibold">No measures found in this file.</strong>{' '}
                        The file opened, but it has no quality measure entries. Ask your EHR vendor for a complete QRDA-III export.
                      </div>
                    ) : null}

                    {/* Hero Strip: Composite Gauge + ROI Action + Part B Revenue */}
                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(340px,1fr)] xl:items-stretch print:grid-cols-1">
                      <ScoreHero
                        score={simulation.score}
                        baseline={simulation.baseline}
                        simulation={simulation}
                        measureYear={meta.measureYear}
                      />
                      <div className="flex min-w-0 flex-col gap-4">
                        <RoiCallout
                          roi={roi}
                          score={simulation.score}
                          simulation={simulation}
                          onApply={handleApplyRoi}
                          onHighlightMeasure={handleHighlightMeasure}
                        />
                        <RevenueEstimator
                          score={simulation.score}
                          partBRevenue={partBRevenue}
                          onPartBRevenueChange={setPartBRevenue}
                        />
                      </div>
                    </div>

                    {/* Main 2-column Simulator Body: Measures (~68%) + Sticky Right Rail (~32%) */}
                    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_356px] xl:items-start print:grid-cols-1">
                      <section aria-labelledby="measure-grid-heading" className="min-w-0 space-y-5">
                        {/* Above-the-fold category jump strip */}
                        <nav
                          aria-label="Jump to category"
                          className="no-print flex flex-wrap items-center gap-2 border-b border-rule pb-2.5 text-[12px]"
                        >
                          <a
                            href="#quality-section"
                            onClick={(event) => {
                              event.preventDefault()
                              scrollToSection('quality-section')
                            }}
                            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-rule bg-white px-2.5 py-1 font-medium text-ink-800 transition-colors hover:border-clinical-300 hover:text-clinical-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
                          >
                            <span className="h-2 w-2 rounded-full bg-clinical-700" aria-hidden="true" />
                            <span>Quality</span>
                            <span className="text-ink-400" aria-hidden="true">·</span>
                            <span className="font-mono font-semibold text-ink-900 tabular-nums">
                              {fmtNumber(simulation.score.qualityTotalWithBonus, 1)}/
                              {simulation.score.qualityMaxPoints}
                            </span>
                          </a>
                          <a
                            href="#pi-section"
                            onClick={(event) => {
                              event.preventDefault()
                              scrollToSection('pi-section')
                            }}
                            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-rule bg-white px-2.5 py-1 font-medium text-ink-800 transition-colors hover:border-clinical-300 hover:text-clinical-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
                          >
                            <span className="h-2 w-2 rounded-full bg-[#1F7A8C]" aria-hidden="true" />
                            <span>PI</span>
                            <span className="text-ink-400" aria-hidden="true">·</span>
                            {simulation.score.piReweightReason === 'small-practice-auto' ? (
                              <span className="font-semibold text-clinical-700">Reweighted 0%</span>
                            ) : parsed.piSectionPresent && piResult ? (
                              <span className="font-mono font-semibold text-ink-900 tabular-nums">
                                {fmtNumber(effectiveOptions.piScore, 1)}/100
                              </span>
                            ) : (
                              <span className="text-ink-500">
                                {parsed.piSectionPresent ? 'Unscored' : 'Not in file'}
                              </span>
                            )}
                            {piWhatIfApplied.hasChanges &&
                            piManualOverride === null &&
                            simulation.score.piReweightReason !== 'small-practice-auto' ? (
                              <span
                                role="img"
                                className="h-1.5 w-1.5 rounded-full bg-clinical-700"
                                title="PI what-if preview active"
                                aria-label="Simulated"
                              />
                            ) : null}
                          </a>
                          <a
                            href="#ia-section"
                            onClick={(event) => {
                              event.preventDefault()
                              scrollToSection('ia-section')
                            }}
                            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-rule bg-white px-2.5 py-1 font-medium text-ink-800 transition-colors hover:border-clinical-300 hover:text-clinical-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
                          >
                            <span className="h-2 w-2 rounded-full bg-care-600" aria-hidden="true" />
                            <span>IA</span>
                            <span className="text-ink-400" aria-hidden="true">·</span>
                            {parsed.iaSectionPresent && iaResult ? (
                              <span className="font-mono font-semibold text-ink-900 tabular-nums">
                                {fmtNumber(effectiveOptions.iaScore, 1)}/100
                              </span>
                            ) : (
                              <span className="text-ink-500">
                                {parsed.iaSectionPresent ? 'Unscored' : 'Not in file'}
                              </span>
                            )}
                            {iaWhatIfApplied.hasChanges && iaManualOverride === null ? (
                              <span
                                role="img"
                                className="h-1.5 w-1.5 rounded-full bg-clinical-700"
                                title="IA what-if preview active"
                                aria-label="Simulated"
                              />
                            ) : null}
                          </a>
                          {(!parsed.piSectionPresent || !parsed.iaSectionPresent) &&
                          activeSampleId !== 'complete-with-pi-ia.xml' ? (
                            <button
                              type="button"
                              onClick={() => void handleSampleSelected('complete-with-pi-ia.xml')}
                              disabled={busy}
                              className="inline-flex items-center gap-1 whitespace-nowrap text-[11.5px] font-semibold text-clinical-700 underline decoration-clinical-300 underline-offset-2 hover:text-clinical-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 disabled:opacity-50 sm:ml-auto"
                            >
                              Load Full (PI + IA) sample
                            </button>
                          ) : null}
                        </nav>

                        <div id="quality-section" className="scroll-mt-24 flex flex-wrap items-center justify-between gap-2.5">
                          <h2
                            id="measure-grid-heading"
                            className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.015em] text-ink-900"
                          >
                            <SlidersHorizontal
                              className="h-4 w-4 shrink-0 text-clinical-700"
                              aria-hidden="true"
                            />
                            Test closing patient gaps
                          </h2>

                          <div className="no-print flex flex-wrap items-center gap-2">
                            {activeClosures > 0 ? (
                              <span className="pill-care tabular-nums">
                                {activeClosures} patient{activeClosures === 1 ? '' : 's'} simulated
                              </span>
                            ) : null}
                            <button
                              type="button"
                              className="btn-ghost"
                              onClick={handleResetAdjustments}
                              disabled={Object.keys(adjustments).length === 0}
                            >
                              <RotateCcw className="h-3 w-3" aria-hidden="true" />
                              Reset simulation
                            </button>
                          </div>
                        </div>

                        {/* Top-6 Selection Summary strip */}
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
                            <div className="border-y border-rule py-2.5 text-[12px] text-ink-700">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="tabular-nums">
                                  <span className="font-semibold text-ink-900">
                                    {qSel.totalSubmitted} measure{qSel.totalSubmitted === 1 ? '' : 's'} in file
                                  </span>
                                  <span className="mx-1.5 text-ink-400" aria-hidden="true">·</span>
                                  <span>{qSel.countedCount} counted</span>
                                  {qSel.extraCount > 0 ? (
                                    <>
                                      <span className="mx-1.5 text-ink-400" aria-hidden="true">·</span>
                                      <span className="text-ink-600">{qSel.extraCount} backup</span>
                                    </>
                                  ) : null}
                                </p>

                                {qSel.totalSubmitted > 0 ? (
                                  qSel.missingOutcomeOrHighPriority ? (
                                    <span className="inline-flex flex-wrap items-center gap-1 rounded-md border border-alert-200 bg-alert-50 px-2 py-0.5 text-[11px] font-semibold text-alert-800">
                                      Missing outcome or high-priority measure — 1 slot scores 0
                                    </span>
                                  ) : qSel.usedHighPriorityFallback ? (
                                    <span className="inline-flex flex-wrap items-center gap-1.5 text-[11px]">
                                      <span className="rounded-md border border-clinical-200 bg-clinical-50 px-2 py-0.5 font-semibold text-clinical-700">
                                        High-priority included
                                        {reqTag ? <span className="ml-1 font-mono font-semibold">· {reqTag}</span> : null}
                                      </span>
                                      <span className="text-ink-500">No outcome measure in file</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex flex-wrap items-center gap-1 rounded-md border border-care-200 bg-care-50 px-2 py-0.5 text-[11px] font-semibold text-care-800">
                                      Outcome included
                                      {reqTag ? (
                                        <span className="font-mono font-semibold">
                                          · Measure {reqTag}
                                        </span>
                                      ) : null}
                                    </span>
                                  )
                                ) : null}
                              </div>

                              {displacedMeasures.length > 0 && requiredMeasure ? (
                                <p className="mt-1.5 text-[11.5px] leading-snug text-amber-900">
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

                        {/* Top 6 Scoring Measures */}
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2 border-b border-rule pb-2">
                            <h3 className="flex items-center gap-2 text-[12.5px] font-semibold text-ink-800">
                              <span className="h-1.5 w-1.5 rounded-full bg-ink-900" aria-hidden="true" />
                              Top 6 counted
                              <span className="rounded bg-ink-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-600 tabular-nums">
                                {simulation.score.qualitySelection.missingOutcomeOrHighPriority
                                  ? `${topSixMeasures.length} + 0 slot`
                                  : topSixMeasures.length}
                              </span>
                            </h3>
                            <span className="font-mono text-[11px] font-semibold text-ink-600 tabular-nums">
                              {fmtPoints(simulation.score.qualityRawPoints)} / {simulation.score.qualityMaxPoints} pts
                              {simulation.score.smallPracticeBonus > 0 ? (
                                <span className="ml-1.5 font-sans text-[10.5px] font-medium text-clinical-700">
                                  (+{simulation.score.smallPracticeBonus} bonus → {fmtPoints(simulation.score.qualityTotalWithBonus)})
                                </span>
                              ) : null}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 print:grid-cols-1">
                            {topSixMeasures.map((measure) => (
                              <MeasureCard
                                key={measure.scoreKey}
                                measure={measure}
                                baseline={baselineByKey.get(measure.scoreKey) ?? measure}
                                roiEntry={roiByKey.get(measure.scoreKey)}
                                isBestRoi={roi.best?.scoreKey === measure.scoreKey}
                                highlighted={highlightedMeasure === measure.scoreKey}
                                percentiles={getPercentiles(measure.uuid)}
                                measureYear={meta.measureYear}
                                completenessThreshold={meta.dataCompletenessThreshold}
                                onClosuresChange={handleClosuresChange}
                              />
                            ))}
                            {simulation.score.qualitySelection.missingOutcomeOrHighPriority ? (
                              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-dashed border-alert-200 bg-alert-50/45 p-4 sm:p-5">
                                <div>
                                  <span className="badge border-alert-200 bg-white text-alert-800">
                                    Empty required slot
                                  </span>
                                  <h4 className="mt-2.5 text-[13.5px] font-semibold leading-snug text-ink-900">
                                    Missing required outcome / high-priority slot · 0.0 / 10 pts
                                  </h4>
                                  <p className="mt-1.5 text-[12px] leading-relaxed text-ink-600">
                                    None of the measures in this file is an outcome or high-priority measure. Add one to unlock this 10-point slot.
                                  </p>
                                </div>
                                <div className="mt-4 border-t border-alert-200/70 pt-3 text-right font-mono text-[22px] font-bold leading-none text-alert-700 tabular-nums">
                                  0.0
                                  <span className="ml-0.5 text-[11px] font-medium text-ink-500">/10</span>
                                </div>
                              </div>
                            ) : null}
                          </div>
                        </div>

                        {/* Backup / Outside top 6 */}
                        {excludedMeasures.length > 0 ? (
                          <div className="space-y-3 pt-1">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-ink-300 pb-2">
                              <h3 className="flex items-center gap-2 text-[12.5px] font-semibold text-ink-600">
                                <span className="h-1.5 w-1.5 rounded-full bg-ink-300" aria-hidden="true" />
                                Backup measures
                                <span className="rounded bg-ink-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-600 tabular-nums">
                                  {excludedMeasures.length}
                                </span>
                              </h3>
                              <span className="text-[11px] text-ink-500">
                                Can move into the top 6 when its score improves
                              </span>
                            </div>
                            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 print:grid-cols-1">
                              {excludedMeasures.map((measure) => (
                                <MeasureCard
                                  key={measure.scoreKey}
                                  measure={measure}
                                  baseline={baselineByKey.get(measure.scoreKey) ?? measure}
                                  roiEntry={roiByKey.get(measure.scoreKey)}
                                  isBestRoi={roi.best?.scoreKey === measure.scoreKey}
                                  highlighted={highlightedMeasure === measure.scoreKey}
                                  percentiles={getPercentiles(measure.uuid)}
                                  measureYear={meta.measureYear}
                                  completenessThreshold={meta.dataCompletenessThreshold}
                                  onClosuresChange={handleClosuresChange}
                                />
                              ))}
                            </div>
                          </div>
                        ) : null}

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
                          onLoadFullSample={() => void handleSampleSelected('complete-with-pi-ia.xml')}
                        />
                      </section>

                      {/* Sticky right rail: Scenario Controls + Lazy-loaded CategoryChart */}
                      <aside className="min-w-0 space-y-4 xl:sticky xl:top-[68px] xl:max-h-[calc(100vh-84px)] xl:overflow-y-auto xl:pr-1">
                        <div className="no-print">
                          <ScenarioControls
                            options={effectiveOptions}
                            meta={meta}
                            score={simulation.score}
                            piResult={piResult}
                            iaResult={iaResult}
                            piManualOverride={piManualOverride}
                            iaManualOverride={iaManualOverride}
                            piHasWhatIf={piWhatIfApplied.hasChanges}
                            iaHasWhatIf={iaWhatIfApplied.hasChanges}
                            hasCustomWeights={customWeights !== null}
                            onChange={handleOptionsChange}
                            onPiChange={handlePiChange}
                            onIaChange={handleIaChange}
                            onResetPiOverride={handleResetPiOverride}
                            onResetIaOverride={handleResetIaOverride}
                            onResetPiWhatIf={handleResetPiWhatIf}
                            onResetIaWhatIf={handleResetIaWhatIf}
                            onResetWeights={handleResetWeights}
                            onReset={handleResetScenario}
                          />
                        </div>
                        <Suspense fallback={<ChartSkeleton />}>
                          <CategoryChart score={simulation.score} />
                        </Suspense>
                      </aside>
                    </div>
                  </div>
                ) : null
              ) : activeTab === 'precheck' ? (
                <Suspense fallback={<TabPanelSkeleton />}>
                  <PreCheckInspector
                    findings={findings}
                    parsed={parsed}
                    sourceName={source.name}
                    data={data}
                    adjustments={adjustments}
                    hasPiIaWhatIf={piWhatIfApplied.hasChanges || iaWhatIfApplied.hasChanges}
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
    </div>
  )
}
