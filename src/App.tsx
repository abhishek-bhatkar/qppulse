import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Activity,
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
} from 'lucide-react'
import { Banner } from './components/Banner'
import { CategoryChart } from './components/CategoryChart'
import { DataFooter } from './components/DataFooter'
import { MeasureCard } from './components/MeasureCard'
import { PreCheckInspector } from './components/PreCheckInspector'
import { Readiness2027 } from './components/Readiness2027'
import { RevenueEstimator } from './components/RevenueEstimator'
import { RoiCallout } from './components/RoiCallout'
import { ScenarioControls } from './components/ScenarioControls'
import { ScoreHero } from './components/ScoreHero'
import { UploadBar } from './components/UploadBar'
import { parseQrda } from './core/qrdaParser'
import { buildReadinessReport } from './core/readiness2027'
import { DEFAULT_SCORING_OPTIONS, DEFAULT_WEIGHTS, type ScoringMeasureInput } from './core/scorer'
import { rankRoi, simulate } from './core/simulator'
import type { EcqmData, ScoringOptions, SimulationAdjustment } from './core/types'
import { summarizeFindings, validateQrda } from './core/validator'
import { buildActionPlanMarkdown } from './lib/actionPlan'
import { SAMPLE_FILES } from './lib/constants'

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

  const [activeTab, setActiveTab] = useState<TabId>('overview')
  const [adjustments, setAdjustments] = useState<SimulationAdjustment>({})
  const [options, setOptions] = useState<ScoringOptions>(() => defaultOptions())
  const [partBRevenue, setPartBRevenue] = useState(DEFAULT_PART_B_REVENUE)

  const requestRef = useRef(0)

  /* ----------------------------- Initial load ----------------------------- */

  useEffect(() => {
    let cancelled = false
    const token = ++requestRef.current
    setLoading(true)
    setDataError(null)
    setUploadError(null)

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
          throw new Error(`"${file.name}" is larger than 20 MB. Split the export or load a smaller QRDA-III file.`)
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

  const roiByKey = useMemo(() => new Map((roi?.entries ?? []).map((entry) => [entry.scoreKey, entry])), [roi])

  const baselineByKey = useMemo(
    () => new Map((simulation?.baseline.measureScores ?? []).map((m) => [m.scoreKey, m])),
    [simulation],
  )

  const sortedMeasures = useMemo(() => {
    if (!simulation) return []
    return [...simulation.measures].sort((a, b) => {
      if (a.inTopSix !== b.inTopSix) return a.inTopSix ? -1 : 1
      if (a.inTopSix && b.inTopSix) return (a.rank ?? 99) - (b.rank ?? 99)
      if (b.points !== a.points) return b.points - a.points
      return (a.measureId ?? a.uuid).localeCompare(b.measureId ?? b.uuid)
    })
  }, [simulation])

  const activeClosures = useMemo(() => {
    if (!simulation) return 0
    return simulation.measures.reduce((sum, m) => sum + Math.max(0, m.appliedClosures), 0)
  }, [simulation])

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
    <div className="flex min-h-screen flex-col bg-ink-50/70 text-ink-900">
      <Banner />

      <header className="border-b border-ink-200/80 bg-white">
        <div className="mx-auto flex w-full max-w-[1480px] flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ink-950 text-care-300 shadow-sm">
              <Activity className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[21px] font-bold leading-none tracking-[-0.03em] text-ink-950">QPPulse</h1>
                {meta ? (
                  <span className="rounded-full border border-care-200 bg-care-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-care-800">
                    PY {meta.measureYear} · {String(meta.benchmarkYear)} benchmarks
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-[12px] leading-snug text-ink-600">
                Browser-first MIPS QRDA-III score predictor &amp; care-gap simulator
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {meta ? (
              <span className="hidden items-center gap-1.5 rounded-lg border border-ink-200 bg-ink-50 px-2.5 py-1.5 text-[11px] font-medium text-ink-600 lg:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-care-500" aria-hidden="true" />
                Local-only parse · CMS data via {meta.branch}@{meta.commitSha ? meta.commitSha.slice(0, 7) : 'unknown'}
              </span>
            ) : null}
            <button
              type="button"
              className="btn-primary"
              onClick={handleExport}
              disabled={!canExport}
              title={canExport ? 'Download a Markdown action plan for the current simulation' : 'Load a parsable QRDA-III file to export'}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Export Action Plan
              <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10.5px]">.md</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1480px] flex-1 space-y-4 px-4 py-5 sm:px-6 lg:px-8">
        {loading ? (
          <section className="card flex items-center gap-3 p-6" aria-live="polite">
            <LoaderCircle className="h-5 w-5 animate-spin text-care-600" aria-hidden="true" />
            <div>
              <p className="text-[14px] font-semibold text-ink-950">Loading the CMS eCQM snapshot and default sample…</p>
              <p className="mt-0.5 text-[12px] text-ink-600">Everything loads from local static files in this app.</p>
            </div>
          </section>
        ) : dataError || !data || !meta ? (
          <section className="card border-alert-300 p-6" role="alert">
            <p className="eyebrow text-alert-700">Data load failed</p>
            <h2 className="mt-1 text-[18px] font-semibold text-ink-950">QPPulse could not load its CMS snapshot</h2>
            <p className="mt-2 max-w-[80ch] text-[13px] leading-relaxed text-ink-700">
              {dataError ?? 'The CMS snapshot is unavailable.'}
            </p>
            <button type="button" className="btn-primary mt-4" onClick={() => setReloadTick((tick) => tick + 1)}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Try again
            </button>
          </section>
        ) : (
          <>
            <UploadBar
              activeSampleId={activeSampleId}
              sourceName={source?.name ?? null}
              busySampleId={busySampleId}
              disabled={busy}
              error={uploadError}
              onFileSelected={(file) => void handleFileSelected(file)}
              onSampleSelected={(sampleId) => void handleSampleSelected(sampleId)}
            />

            {!source || !parsed ? (
              <section className="card flex items-center gap-3 p-6" aria-live="polite">
                <LoaderCircle className="h-5 w-5 animate-spin text-care-600" aria-hidden="true" />
                <p className="text-[13.5px] font-semibold text-ink-900">Waiting for a QRDA-III file…</p>
              </section>
            ) : (
              <>
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div
                    role="tablist"
                    aria-label="QPPulse views"
                    className="inline-flex w-full flex-wrap gap-1 self-start rounded-xl border border-ink-200 bg-white p-1 shadow-card lg:w-auto"
                  >
                    {TABS.map((tab) => {
                      const active = activeTab === tab.id
                      const Icon = tab.icon
                      const label =
                        tab.id === 'readiness' ? `Year-over-Year / ${meta.nextMeasureYear} Readiness` : tab.label
                      let badge: ReactNode = null
                      if (tab.id === 'precheck') {
                        badge =
                          findingSummary.fail > 0 ? (
                            <span className="ml-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-alert-600 px-1 text-[10px] font-bold text-white">
                              {findingSummary.fail}
                            </span>
                          ) : findingSummary.warn > 0 ? (
                            <span className="ml-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white">
                              {findingSummary.warn}
                            </span>
                          ) : null
                      } else if (tab.id === 'readiness' && readiness) {
                        badge =
                          readiness.removedInSample.length > 0 ? (
                            <span className="ml-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white">
                              {readiness.removedInSample.length}
                            </span>
                          ) : (
                            <span className="ml-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-care-100 px-1 text-[10px] font-bold text-care-800">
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
                            if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
                            event.preventDefault()
                            const index = TABS.findIndex((t) => t.id === tab.id)
                            const next = TABS[(index + (event.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length]
                            setActiveTab(next.id)
                            document.getElementById(`tab-${next.id}`)?.focus()
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[12.5px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-care-500 ${
                            active
                              ? 'bg-ink-950 text-white shadow-sm'
                              : 'text-ink-600 hover:bg-ink-100 hover:text-ink-950'
                          }`}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                          {label}
                          {badge}
                        </button>
                      )
                    })}
                  </div>
                  <p className="text-[11.5px] leading-snug text-ink-500">
                    {parsed.ok
                      ? `Parsed ${parsed.measures.length} measure group(s) from ${source.name} in this browser tab.`
                      : `Could not parse ${source.name}; see the Pre-Check Inspector.`}
                  </p>
                </div>

                <div
                  role="tabpanel"
                  id={`panel-${activeTab}`}
                  aria-labelledby={`tab-${activeTab}`}
                  className="focus:outline-none"
                >
                  {activeTab === 'overview' ? (
                    !parsed.ok ? (
                      <section className="card border-alert-300 p-5 sm:p-6" role="alert">
                        <div className="flex items-start gap-3.5">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-alert-100 text-alert-700">
                            <CircleX className="h-5 w-5" aria-hidden="true" />
                          </div>
                          <div className="min-w-0">
                            <p className="eyebrow text-alert-700">XML parse failed · {parsed.error?.code ?? 'XML_MALFORMED'}</p>
                            <h2 className="mt-1 text-[19px] font-semibold tracking-[-0.015em] text-ink-950">
                              {parsed.error?.message ?? 'The XML is not well-formed.'}
                            </h2>
                            {parsed.error?.detail ? (
                              <pre className="mt-2.5 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-alert-200 bg-white px-3 py-2 font-mono text-[11.5px] leading-relaxed text-alert-800">
                                {parsed.error.detail}
                              </pre>
                            ) : null}
                            <p className="mt-2.5 max-w-[80ch] text-[13px] leading-relaxed text-ink-700">
                              QPPulse could not read any measure organizers from this file, so there is no score to show. Fix
                              the export and load it again, or pick one of the synthetic samples above.
                            </p>
                            <div className="mt-4 flex flex-wrap gap-2">
                              <button type="button" className="btn-primary" onClick={() => setActiveTab('precheck')}>
                                <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                                Open Pre-Check Inspector
                              </button>
                              <button
                                type="button"
                                className="btn-ghost"
                                onClick={() => void handleSampleSelected(SAMPLE_FILES[0].id)}
                              >
                                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                                Load default sample
                              </button>
                            </div>
                          </div>
                        </div>
                      </section>
                    ) : simulation && roi ? (
                      <div className="space-y-4">
                        {parsed.measures.length === 0 ? (
                          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[12.5px] leading-relaxed text-amber-950">
                            <strong className="font-semibold">No eCQM measure organizers were found.</strong> The XML parsed,
                            but it has no organizer with templateId 2.16.840.1.113883.10.20.27.3.1 and a readable eMeasureUuid.
                            Every score below is 0 until a file with measures is loaded.
                          </div>
                        ) : null}

                        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.58fr)_minmax(0,1fr)]">
                          <ScoreHero
                            score={simulation.score}
                            baseline={simulation.baseline}
                            simulation={simulation}
                            measureCount={parsed.measures.length}
                            measureYear={meta.measureYear}
                          />
                          <RoiCallout
                            roi={roi}
                            score={simulation.score}
                            simulation={simulation}
                            onApply={handleApplyRoi}
                          />
                        </div>

                        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.42fr)_minmax(0,1fr)]">
                          <ScenarioControls
                            options={options}
                            meta={meta}
                            score={simulation.score}
                            onChange={handleOptionsChange}
                            onReset={handleResetScenario}
                          />
                          <div className="flex flex-col gap-4">
                            <CategoryChart score={simulation.score} />
                            <RevenueEstimator
                              score={simulation.score}
                              partBRevenue={partBRevenue}
                              onPartBRevenueChange={setPartBRevenue}
                            />
                          </div>
                        </div>

                        <section aria-labelledby="measure-grid-heading">
                          <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2.5">
                            <div>
                              <p className="eyebrow flex items-center gap-1.5">
                                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                                Care-gap simulator
                              </p>
                              <h2
                                id="measure-grid-heading"
                                className="mt-1 text-[19px] font-semibold tracking-[-0.015em] text-ink-950"
                              >
                                Measure cards &amp; closure sliders
                              </h2>
                              <p className="mt-1 max-w-[86ch] text-[12.5px] leading-relaxed text-ink-600">
                                Move a slider to close care gaps. QPPulse re-scores the measure with the CMS decile formula,
                                re-picks the top six, and recalculates the composite and payment adjustment live.
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="meta-pill">{sortedMeasures.length} measures</span>
                              {activeClosures > 0 ? (
                                <span className="pill-care">
                                  {activeClosures} closure{activeClosures === 1 ? '' : 's'} simulated
                                </span>
                              ) : null}
                              <button
                                type="button"
                                className="btn-ghost"
                                onClick={handleResetAdjustments}
                                disabled={Object.keys(adjustments).length === 0}
                              >
                                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                Reset adjustments
                              </button>
                            </div>
                          </div>

                          <div className="grid gap-3.5 md:grid-cols-2 2xl:grid-cols-3">
                            {sortedMeasures.map((measure) => (
                              <MeasureCard
                                key={measure.scoreKey}
                                measure={measure}
                                baseline={baselineByKey.get(measure.scoreKey) ?? measure}
                                roiEntry={roiByKey.get(measure.scoreKey)}
                                isBestRoi={roi.best?.scoreKey === measure.scoreKey}
                                measureYear={meta.measureYear}
                                completenessThreshold={meta.dataCompletenessThreshold}
                                onClosuresChange={handleClosuresChange}
                              />
                            ))}
                          </div>
                        </section>
                      </div>
                    ) : null
                  ) : activeTab === 'precheck' ? (
                    <PreCheckInspector findings={findings} parsed={parsed} sourceName={source.name} />
                  ) : readiness ? (
                    <Readiness2027 report={readiness} data={data} parsed={parsed} />
                  ) : (
                    <section className="card p-6">
                      <p className="eyebrow">Year-over-year readiness</p>
                      <h2 className="mt-1 text-[18px] font-semibold text-ink-950">No parsed measures to compare</h2>
                      <p className="mt-1.5 max-w-[80ch] text-[13px] leading-relaxed text-ink-600">
                        The file did not parse into QRDA-III measures, so QPPulse cannot compare its measures with the
                        fetched CMS {meta.nextMeasureYear} metadata. Load a well-formed QRDA-III file to see the report.
                      </p>
                    </section>
                  )}
                </div>
              </>
            )}

            <DataFooter meta={meta} />
          </>
        )}
      </main>
    </div>
  )
}
