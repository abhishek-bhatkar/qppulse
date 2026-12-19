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
  Download,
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
import { PreCheckInspector } from './components/PreCheckInspector'
import { Readiness2027 } from './components/Readiness2027'
import { RevenueEstimator } from './components/RevenueEstimator'
import { RoiCallout } from './components/RoiCallout'
import { ScenarioControls } from './components/ScenarioControls'
import { ScoreHero } from './components/ScoreHero'
import { SampleSwitcher, UploadTrigger, WorkspaceDropOverlay } from './components/UploadBar'
import { parseQrda } from './core/qrdaParser'
import { buildReadinessReport } from './core/readiness2027'
import { DEFAULT_SCORING_OPTIONS, DEFAULT_WEIGHTS, type ScoringMeasureInput } from './core/scorer'
import { rankRoi, simulate } from './core/simulator'
import type { EcqmData, ScoringOptions, SimulationAdjustment } from './core/types'
import { summarizeFindings, validateQrda } from './core/validator'
import { buildActionPlanMarkdown } from './lib/actionPlan'
import { SAMPLE_FILES } from './lib/constants'
import { fmtPoints } from './lib/format'

const CategoryChart = lazy(() => import('./components/CategoryChart'))

type TabId = 'overview' | 'precheck' | 'readiness'

const DATA_URL = `${import.meta.env.BASE_URL}data/ecqm-compact.json`
const sampleUrl = (sampleId: string) => `${import.meta.env.BASE_URL}samples/${sampleId}`
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024
const DEFAULT_PART_B_REVENUE = 500_000

function defaultOptions(): ScoringOptions {
  return { ...DEFAULT_SCORING_OPTIONS, weights: { ...DEFAULT_WEIGHTS } }
}

const TABS: Array<{ id: TabId; label: string; icon: typeof ChartBar }> = [
  { id: 'overview', label: 'Overview & Simulator', icon: ChartBar },
  { id: 'precheck', label: 'Pre-Check Inspector', icon: FileSearch },
  { id: 'readiness', label: 'Year-over-Year Readiness', icon: GitCompareArrows },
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
      <rect width="32" height="32" rx="8" fill="#0F4C5C" />
      <path
        d="M5 17.5h4.2l2.3-6.5 3.6 11 2.9-7.5 1.9 3H27"
        stroke="#6EE7B7"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ChartSkeleton() {
  return (
    <div className="card animate-pulse p-4" aria-hidden="true">
      <div className="flex h-5 items-center justify-between gap-2">
        <div className="h-3 w-28 rounded bg-ink-200" />
        <div className="h-4 w-16 rounded-full bg-ink-100" />
      </div>
      <div className="mt-2 flex h-[144px] w-full flex-col justify-around py-2">
        <div className="h-3 w-5/6 rounded bg-ink-100" />
        <div className="h-3 w-4/5 rounded bg-ink-100" />
        <div className="h-3 w-3/5 rounded bg-ink-100" />
        <div className="h-3 w-4/6 rounded bg-ink-100" />
      </div>
      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-ink-100 pt-2.5">
        <div className="h-4 rounded bg-ink-100" />
        <div className="h-4 rounded bg-ink-100" />
        <div className="h-4 rounded bg-ink-100" />
        <div className="h-4 rounded bg-ink-100" />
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
  const [dataError, setDataError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [reloadTick, setReloadTick] = useState(0)

  const [source, setSource] = useState<{ name: string; xml: string } | null>(null)
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null)
  const [busySampleId, setBusySampleId] = useState<string | null>(null)
  const [readingUpload, setReadingUpload] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [draggingFile, setDraggingFile] = useState(false)

  const [activeTab, setActiveTab] = useState<TabId>('overview')
  const [adjustments, setAdjustments] = useState<SimulationAdjustment>({})
  const [options, setOptions] = useState<ScoringOptions>(() => defaultOptions())
  const [partBRevenue, setPartBRevenue] = useState(DEFAULT_PART_B_REVENUE)

  const requestRef = useRef(0)
  const dragDepthRef = useRef(0)

  /* ----------------------------- Initial load ----------------------------- */

  useEffect(() => {
    let cancelled = false
    const token = ++requestRef.current

    const load = async () => {
      try {
        const [dataRes, sampleRes] = await Promise.all([
          fetch(DATA_URL, { cache: 'no-cache' }),
          fetch(sampleUrl(SAMPLE_FILES[0].id), { cache: 'no-cache' }),
        ])
        if (!dataRes.ok) {
          throw new Error(
            `CMS snapshot request failed (${dataRes.status}). Run "npm run sync:cms" and reload the page.`,
          )
        }
        if (!sampleRes.ok) {
          throw new Error(`Default sample request failed (${sampleRes.status}).`)
        }
        const json = (await dataRes.json()) as EcqmData
        const xml = await sampleRes.text()
        if (cancelled || token !== requestRef.current) return
        setData(json)
        setSource({ name: SAMPLE_FILES[0].id, xml })
        setActiveSampleId(SAMPLE_FILES[0].id)
        setAdjustments({})
        setOptions(defaultOptions())
        setPartBRevenue(DEFAULT_PART_B_REVENUE)
        setLoading(false)
      } catch (err) {
        if (cancelled || token !== requestRef.current) return
        setDataError(err instanceof Error ? err.message : 'Could not load the CMS snapshot.')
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
        if (!res.ok) throw new Error(`Sample request failed (${res.status}).`)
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
      setReadingUpload(true)
      setUploadError(null)
      try {
        const looksLikeXml =
          /\.xml$/i.test(file.name) || file.type === 'application/xml' || file.type === 'text/xml'
        if (!looksLikeXml) {
          throw new Error(`"${file.name}" is not an .xml file. Choose a QRDA-III XML export.`)
        }
        if (file.size > MAX_UPLOAD_BYTES) {
          throw new Error(
            `"${file.name}" is larger than 20 MB. Split the export or load a smaller QRDA-III file.`,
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
        setUploadError(err instanceof Error ? err.message : 'Could not read that file.')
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

  const findings = useMemo(() => {
    if (!data || !parsed) return []
    return validateQrda(parsed, data, { completenessPercent: options.completenessPercent })
  }, [data, parsed, options.completenessPercent])

  const findingSummary = useMemo(() => summarizeFindings(findings), [findings])

  const simulation = useMemo(
    () => (data ? simulate(inputs, data, adjustments, options) : null),
    [inputs, data, adjustments, options],
  )

  const roi = useMemo(
    () => (data ? rankRoi(inputs, data, adjustments, options) : null),
    [inputs, data, adjustments, options],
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
        return (a.measureId ?? a.uuid).localeCompare(b.measureId ?? b.uuid)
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

  const handleOptionsChange = useCallback((patch: Partial<ScoringOptions>) => {
    setOptions((prev) => ({ ...prev, ...patch }))
  }, [])

  const handleResetScenario = useCallback(() => setOptions(defaultOptions()), [])

  const canExport = Boolean(data && parsed?.ok && simulation && roi && source)

  const handleExport = useCallback(() => {
    if (!data || !parsed || !parsed.ok || !simulation || !roi || !source) return
    const markdown = buildActionPlanMarkdown({
      sourceName: source.name,
      parsed,
      findings,
      score: simulation.score,
      baseline: simulation.baseline,
      simulation,
      roi,
      readiness,
      data,
      options,
      partBRevenue,
    })
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16)
    anchor.href = url
    anchor.download = `qppulse-action-plan-${stamp}.md`
    anchor.style.display = 'none'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }, [data, parsed, simulation, roi, source, findings, readiness, options, partBRevenue])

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
      <Banner />

      {/* Compact sticky workspace header */}
      <header className="sticky top-0 z-40 border-b border-ink-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2.5 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <QppulseMark />
            <div className="flex items-baseline gap-2">
              <h1 className="text-[17px] font-bold leading-none tracking-[-0.03em] text-ink-900">
                QPPulse
              </h1>
              {meta ? (
                <span className="hidden rounded-md border border-clinical-200 bg-clinical-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-clinical-700 sm:inline">
                  PY {meta.measureYear}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex max-w-full flex-wrap items-center gap-2">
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
                  onFileSelected={(file) => void handleFileSelected(file)}
                />
              </>
            ) : null}
            <button
              type="button"
              className="btn-primary whitespace-nowrap"
              onClick={handleExport}
              disabled={!canExport}
              aria-label="Export Action Plan (.md)"
              title={
                canExport
                  ? 'Download a Markdown action plan for the current simulation'
                  : 'Load a parsable QRDA-III file to export'
              }
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Export Action Plan</span>
              <span className="sm:hidden">Export</span>
              <span className="rounded bg-white/15 px-1 py-0.5 font-mono text-[10px]">.md</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-4 px-4 py-4 sm:px-6 lg:px-8">
        {uploadError ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-lg border border-alert-200 bg-alert-50 px-3.5 py-2 text-[12px] font-medium text-alert-800"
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
            <LoaderCircle className="h-5 w-5 animate-spin text-clinical-600" aria-hidden="true" />
            <div>
              <p className="text-[13.5px] font-semibold text-ink-900">
                Loading CMS eCQM benchmark snapshot…
              </p>
              <p className="mt-0.5 text-[12px] text-ink-500">
                Static local data — XML stays strictly in your browser.
              </p>
            </div>
          </section>
        ) : dataError || !data || !meta ? (
          <section className="card border-alert-200 p-6" role="alert">
            <p className="eyebrow text-alert-700">Data load failed</p>
            <h2 className="mt-1 text-[17px] font-bold text-ink-900">
              QPPulse could not load its CMS snapshot
            </h2>
            <p className="mt-1.5 max-w-[78ch] text-[12.5px] text-ink-600">
              {dataError ?? 'The CMS snapshot is unavailable.'}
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
            <LoaderCircle className="h-5 w-5 animate-spin text-clinical-600" aria-hidden="true" />
            <p className="text-[13px] font-semibold text-ink-900">Waiting for a QRDA-III file…</p>
          </section>
        ) : (
          <>
            {/* Clean segmented tab bar with live badges */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div
                role="tablist"
                aria-label="QPPulse views"
                className="inline-flex w-full flex-wrap gap-0.5 rounded-lg border border-ink-200 bg-ink-100/80 p-0.5 sm:w-auto sm:flex-nowrap"
              >
                {TABS.map((tab) => {
                  const active = activeTab === tab.id
                  const Icon = tab.icon
                  const label =
                    tab.id === 'readiness'
                      ? `Year-over-Year / ${meta.nextMeasureYear} Readiness`
                      : tab.label
                  let badge: ReactNode = null
                  if (tab.id === 'precheck') {
                    badge =
                      findingSummary.fail > 0 ? (
                        <span className="ml-1 inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-alert-600 px-1 text-[10px] font-bold text-white tabular-nums">
                          {findingSummary.fail}
                        </span>
                      ) : findingSummary.warn > 0 ? (
                        <span className="ml-1 inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white tabular-nums">
                          {findingSummary.warn}
                        </span>
                      ) : null
                  } else if (tab.id === 'readiness' && readiness) {
                    badge =
                      readiness.removedInSample.length > 0 ? (
                        <span className="ml-1 inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white tabular-nums">
                          {readiness.removedInSample.length}
                        </span>
                      ) : (
                        <span className="ml-1 inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-clinical-100 px-1 text-[10px] font-bold text-clinical-700 tabular-nums">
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
                      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-[12px] font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 ${
                        active
                          ? 'bg-white text-ink-900 shadow-sm ring-1 ring-ink-200/80'
                          : 'text-ink-600 hover:bg-white/60 hover:text-ink-900'
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 ${active ? 'text-clinical-700' : 'text-ink-400'}`}
                        aria-hidden="true"
                      />
                      <span>{label}</span>
                      {badge}
                    </button>
                  )
                })}
              </div>

              <div className="flex items-center gap-2 text-[11px] text-ink-500">
                <span className="h-1.5 w-1.5 rounded-full bg-care-500" aria-hidden="true" />
                <span className="max-w-[240px] truncate font-mono font-medium text-ink-700" title={source.name}>
                  {source.name}
                </span>
                <span className="text-ink-300" aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {parsed.ok ? `${parsed.measures.length} measures · local` : 'parse error'}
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
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-alert-100 text-alert-700">
                        <CircleX className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="eyebrow text-alert-700">
                          XML parse failed · {parsed.error?.code ?? 'XML_MALFORMED'}
                        </p>
                        <h2 className="mt-0.5 text-[18px] font-bold text-ink-900">
                          {parsed.error?.message ?? 'The XML is not well-formed.'}
                        </h2>
                        {parsed.error?.detail ? (
                          <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-alert-200 bg-white px-3 py-2 font-mono text-[11px] text-alert-800">
                            {parsed.error.detail}
                          </pre>
                        ) : null}
                        <p className="mt-2 max-w-[78ch] text-[12.5px] text-ink-600">
                          No measure organizers could be read from this file. Fix the export and drop it anywhere on the page, or switch to a synthetic sample above.
                        </p>
                        <div className="mt-3.5 flex flex-wrap gap-2">
                          <button
                            type="button"
                            className="btn-primary"
                            onClick={() => setActiveTab('precheck')}
                          >
                            <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            Open Pre-Check Inspector
                          </button>
                          <button
                            type="button"
                            className="btn-ghost"
                            onClick={() => void handleSampleSelected(SAMPLE_FILES[0].id)}
                          >
                            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            Load default sample
                          </button>
                        </div>
                      </div>
                    </div>
                  </section>
                ) : simulation && roi ? (
                  <div className="space-y-4">
                    {parsed.measures.length === 0 ? (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12px] text-amber-900">
                        <strong className="font-semibold">No eCQM measure organizers found.</strong>{' '}
                        The XML parsed, but contains no organizer with templateId{' '}
                        <span className="font-mono">2.16.840.1.113883.10.20.27.3.1</span> and a readable eMeasureUuid.
                      </div>
                    ) : null}

                    {/* Hero Strip: Composite Gauge + ROI Action + Part B Revenue */}
                    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(340px,1fr)] xl:items-stretch">
                      <ScoreHero
                        score={simulation.score}
                        baseline={simulation.baseline}
                        simulation={simulation}
                        measureCount={parsed.measures.length}
                        measureYear={meta.measureYear}
                      />
                      <div className="flex flex-col gap-4">
                        <RoiCallout
                          roi={roi}
                          score={simulation.score}
                          simulation={simulation}
                          onApply={handleApplyRoi}
                        />
                        <RevenueEstimator
                          score={simulation.score}
                          partBRevenue={partBRevenue}
                          onPartBRevenueChange={setPartBRevenue}
                        />
                      </div>
                    </div>

                    {/* Main 2-column Simulator Body: Measures (~68%) + Sticky Right Rail (~32%) */}
                    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_356px] xl:items-start">
                      <section aria-labelledby="measure-grid-heading" className="min-w-0 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                          <div>
                            <p className="eyebrow flex items-center gap-1.5">
                              <SlidersHorizontal className="h-3.5 w-3.5 text-ink-400" aria-hidden="true" />
                              Measures &amp; Care-Gap Simulator
                            </p>
                            <h2
                              id="measure-grid-heading"
                              className="mt-0.5 text-[16.5px] font-bold tracking-[-0.015em] text-ink-900"
                            >
                              Simulate patient care-gap closures
                            </h2>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {activeClosures > 0 ? (
                              <span className="pill-care tabular-nums">
                                {activeClosures} gap{activeClosures === 1 ? '' : 's'} closed
                              </span>
                            ) : null}
                            <button
                              type="button"
                              className="btn-ghost"
                              onClick={handleResetAdjustments}
                              disabled={Object.keys(adjustments).length === 0}
                            >
                              <RotateCcw className="h-3 w-3" aria-hidden="true" />
                              Reset gaps
                            </button>
                          </div>
                        </div>

                        {/* Top 6 Scoring Measures */}
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2 border-b border-ink-200 pb-1.5">
                            <h3 className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.06em] text-ink-800">
                              <span className="h-2 w-2 rounded-full bg-ink-900" aria-hidden="true" />
                              Top 6 Scoring Measures
                              <span className="rounded bg-ink-200/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-700 tabular-nums">
                                {topSixMeasures.length}
                              </span>
                            </h3>
                            <span className="font-mono text-[11.5px] font-semibold text-ink-700 tabular-nums">
                              {fmtPoints(simulation.score.qualityRawPoints)} / {simulation.score.qualityMaxPoints} raw pts
                            </span>
                          </div>
                          <div className="grid gap-3 md:grid-cols-2">
                            {topSixMeasures.map((measure) => (
                              <MeasureCard
                                key={measure.scoreKey}
                                measure={measure}
                                baseline={baselineByKey.get(measure.scoreKey) ?? measure}
                                roiEntry={roiByKey.get(measure.scoreKey)}
                                isBestRoi={roi.best?.scoreKey === measure.scoreKey}
                                percentiles={getPercentiles(measure.uuid)}
                                measureYear={meta.measureYear}
                                completenessThreshold={meta.dataCompletenessThreshold}
                                onClosuresChange={handleClosuresChange}
                              />
                            ))}
                          </div>
                        </div>

                        {/* Excluded / Benchmarked Out */}
                        {excludedMeasures.length > 0 ? (
                          <div className="space-y-2.5 pt-2">
                            <div className="flex items-center justify-between gap-2 border-b border-dashed border-ink-300 pb-1.5">
                              <h3 className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.06em] text-ink-500">
                                <span className="h-2 w-2 rounded-full bg-ink-300" aria-hidden="true" />
                                Excluded / Benchmarked Out
                                <span className="rounded bg-ink-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-600 tabular-nums">
                                  {excludedMeasures.length}
                                </span>
                              </h3>
                              <span className="text-[11px] text-ink-500">
                                Can swap into Top 6 when score improves
                              </span>
                            </div>
                            <div className="grid gap-3 md:grid-cols-2">
                              {excludedMeasures.map((measure) => (
                                <MeasureCard
                                  key={measure.scoreKey}
                                  measure={measure}
                                  baseline={baselineByKey.get(measure.scoreKey) ?? measure}
                                  roiEntry={roiByKey.get(measure.scoreKey)}
                                  isBestRoi={roi.best?.scoreKey === measure.scoreKey}
                                  percentiles={getPercentiles(measure.uuid)}
                                  measureYear={meta.measureYear}
                                  completenessThreshold={meta.dataCompletenessThreshold}
                                  onClosuresChange={handleClosuresChange}
                                />
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </section>

                      {/* Sticky right rail: Scenario Controls + Lazy-loaded CategoryChart */}
                      <aside className="space-y-4 xl:sticky xl:top-[72px] xl:max-h-[calc(100vh-88px)] xl:overflow-y-auto">
                        <ScenarioControls
                          options={options}
                          meta={meta}
                          score={simulation.score}
                          onChange={handleOptionsChange}
                          onReset={handleResetScenario}
                        />
                        <Suspense fallback={<ChartSkeleton />}>
                          <CategoryChart score={simulation.score} />
                        </Suspense>
                      </aside>
                    </div>
                  </div>
                ) : null
              ) : activeTab === 'precheck' ? (
                <PreCheckInspector
                  findings={findings}
                  parsed={parsed}
                  sourceName={source.name}
                />
              ) : readiness ? (
                <Readiness2027 report={readiness} data={data} parsed={parsed} />
              ) : (
                <section className="card p-5">
                  <p className="eyebrow">Year-over-year readiness</p>
                  <h2 className="mt-1 text-[17px] font-bold text-ink-900">
                    No parsed measures to compare
                  </h2>
                  <p className="mt-1 max-w-[78ch] text-[12.5px] text-ink-600">
                    The file did not parse into QRDA-III measures, so QPPulse cannot compare against CMS {meta.nextMeasureYear} metadata.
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
