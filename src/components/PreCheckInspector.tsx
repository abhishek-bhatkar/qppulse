import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Check,
  ChevronRight,
  CircleCheck,
  CircleQuestionMark,
  CircleX,
  Copy,
  FileText,
  TriangleExclamationPoint,
} from 'lucide-react'
import type {
  EcqmData,
  PiIaData,
  ParsedQrda,
  Severity,
  ValidationFinding,
} from '../core/types'
import { blocksModel, summarizeFindings } from '../core/validator'
import {
  formatReportingPeriod,
  humanizeFinding,
  humanizeParserWarning,
  humanizeTechnicalDetail,
  programNameLabel,
} from '../lib/copy'
import { reportedSections, fileAnalysisText } from '../lib/fileAnalysis'
import { prepareQppJson } from '../core/qppJson'
import type { StructureResult } from '../core/qrdaStructure'
import { fmtBytes } from '../lib/format'

interface PreCheckInspectorProps {
  findings: ValidationFinding[]
  parsed: ParsedQrda
  demo: boolean
  sourceName: string
  onReviewCompleteness?: () => void
  data: EcqmData
  reference: PiIaData | null
  onSimulate?: () => void
  xml: string
  onExportJson: (json: string) => void
  onExport: (report: string) => void
}

type FilterKey = 'all' | Severity

const FILTER_LABELS: Record<FilterKey, string> = {
  all: 'All',
  fail: 'Fix first',
  warn: 'Review',
  pass: 'Passed',
}

const EMPTY_MESSAGES: Record<FilterKey, string> = {
  all: 'No checks in this file.',
  fail: 'No issues to fix first.',
  warn: 'No warnings to review.',
  pass: 'No passed checks to show.',
}

const SEVERITY_ORDER: Record<Severity, number> = { fail: 0, warn: 1, pass: 2 }

const UUID_SOURCE = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'

function shortenUuid(uuid: string): string {
  return `${uuid.slice(0, 8)}…${uuid.slice(-4)}`
}

function CopyUuidButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
      }
    }
  }, [])

  async function handleCopy() {
    try {
      await navigator.clipboard?.writeText(value)
    } catch {
      // Clipboard access can fail in an insecure context or when permission is denied.
    }
    setCopied(true)
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
    }
    timerRef.current = window.setTimeout(() => {
      setCopied(false)
      timerRef.current = null
    }, 1500)
  }

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label="Copy full ID"
      title={value}
      className="no-print inline-flex min-h-6 min-w-6 shrink-0 items-center justify-center gap-1 rounded-md bg-ink-100/70 px-1.5 text-[11px] font-semibold text-ink-700 transition-colors hover:bg-ink-200/80 hover:text-ink-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-care-700" aria-hidden="true" />
          <span className="text-care-800">Copied</span>
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Copy</span>
        </>
      )}
    </button>
  )
}

function renderWithUuids(text: string): ReactNode {
  const pattern = new RegExp(UUID_SOURCE, 'gi')
  const nodes: ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }
    const fullUuid = match[0]
    nodes.push(
      <span
        key={`${match.index}-${fullUuid}`}
        className="inline-flex flex-wrap items-center gap-1 align-middle"
      >
        <span className="font-mono text-[11px] text-ink-700" title={fullUuid}>
          {shortenUuid(fullUuid)}
        </span>
        <CopyUuidButton value={fullUuid} />
      </span>,
    )
    lastIndex = match.index + fullUuid.length
  }

  if (nodes.length === 0) {
    return text
  }
  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }
  return nodes
}

function FindingRow({ finding, showSeverity, onReviewCompleteness }: {
  finding: ValidationFinding
  showSeverity: boolean
  onReviewCompleteness?: () => void
}) {
  const display = humanizeFinding(finding)
  const tone =
    display.severity === 'fail'
      ? {
          row: 'bg-alert-50/70',
          iconWrap: 'bg-alert-100 text-alert-700',
          label: 'Fix first',
          pill: 'border-transparent bg-alert-100/80 text-alert-800',
        }
      : display.severity === 'warn'
        ? {
            row: 'bg-amber-50/65',
            iconWrap: 'bg-amber-100 text-amber-800',
            label: 'Review',
            pill: 'border-transparent bg-amber-100/80 text-amber-900',
          }
        : {
            row: 'bg-ink-50/65',
            iconWrap: 'bg-care-50 text-care-700',
            label: 'Passed',
            pill: 'border-transparent bg-ink-100/70 text-ink-600',
          }

  const fixPrefix = display.severity === 'fail' ? 'Fix' : 'Next step'

  return (
    <li className={`rounded-lg px-3.5 py-3 sm:px-4 ${tone.row}`}>
      <div className="flex items-start gap-2.5">
        <div
          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${tone.iconWrap}`}
        >
          {display.severity === 'fail' ? (
            <CircleX className="h-3.5 w-3.5" aria-hidden="true" />
          ) : display.severity === 'warn' ? (
            <TriangleExclamationPoint className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <CircleCheck className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-[13px] font-semibold leading-snug text-ink-900">
              {renderWithUuids(display.title)}
            </h3>
            {showSeverity ? <span
              className={`badge ${tone.pill}`}
              title={`Rule ${display.code}: ${humanizeTechnicalDetail(display.rawDetail)}`}
            >
              {tone.label}
            </span> : null}
            {display.measureId ? (
              <span className="badge border-transparent bg-clinical-100/70 font-mono text-[11px] text-clinical-700">
                Measure {renderWithUuids(display.measureId)}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-ink-600">
            {renderWithUuids(display.detail)}
          </p>
          {display.severity !== 'pass' ? (
            <p className="mt-2 rounded-md bg-white/70 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-ink-700">
              <span className="font-semibold text-ink-800">{fixPrefix}: </span>
              {renderWithUuids(display.fixHint)}
            </p>
          ) : null}
          {finding.code === 'COMPLETENESS_UNVERIFIED' && onReviewCompleteness ? (
            <button type="button" onClick={onReviewCompleteness} className="no-print mt-2 inline-flex items-center gap-1 text-[11.5px] font-semibold text-clinical-700 underline underline-offset-2">
              Review measure coverage <ChevronRight className="h-3 w-3" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>
    </li>
  )
}

export function PreCheckInspector({
  findings,
  parsed,
  sourceName,
  demo,
  onReviewCompleteness,
  data,
  reference,
  onSimulate,
  xml,
  onExportJson,
  onExport,
}: PreCheckInspectorProps) {
  const [review, setReview] = useState<{
    source: ParsedQrda
    result: StructureResult
    endToEnd: boolean | null
  } | null>(null)
  useEffect(() => {
    const worker = new Worker(new URL('../core/qrda.worker.ts', import.meta.url), { type: 'module' })
    const finish = (result: StructureResult) => {
      clearTimeout(timer)
      worker.terminate()
      setReview({ source: parsed, result, endToEnd: demo ? true : null })
    }
    const timer = setTimeout(() => finish({ errors: ['Local validation timed out. Reload and retry.'], warnings: [] }), 30000)
    worker.onmessage = (event: MessageEvent<StructureResult>) => finish(event.data)
    worker.onerror = () => finish({ errors: ['The local validation engine failed to load. Reload and retry.'], warnings: [] })
    worker.postMessage(xml)
    return () => { clearTimeout(timer); worker.terminate() }
  }, [xml, parsed, demo])
  const current = review?.source === parsed ? review : null
  const structure = current?.result
  const conversion = current && prepareQppJson(parsed, data, findings, current.result, current.endToEnd)
  const structuralStatus = !structure ? 'Checking locally…'
    : structure.errors.length ? 'Failed local checks'
    : 'Passed local checks'
  const distinctCount = new Set(parsed.measures.map(m => m.eMeasureUuid)).size
  const sections = useMemo(() => reportedSections(parsed, data, reference), [parsed, data, reference])
  const summary = useMemo(() => summarizeFindings(findings), [findings])
  const [filter, setFilter] = useState<FilterKey>(() =>
    summary.fail > 0 ? 'fail' : summary.warn > 0 ? 'warn' : 'all',
  )
  const autoFilterKeyRef = useRef<string | null>(null)
  const findingsKey = useMemo(() => {
    const signature = findings
      .map((f) => `${f.code}:${f.severity}:${f.measureId ?? ''}:${f.detail.length}`)
      .join('|')
    return `${sourceName}:${parsed.sourceLength}:${signature}`
  }, [findings, parsed.sourceLength, sourceName])

  useEffect(() => {
    if (autoFilterKeyRef.current === findingsKey) {
      return
    }
    autoFilterKeyRef.current = findingsKey
    setFilter(summary.fail > 0 ? 'fail' : summary.warn > 0 ? 'warn' : 'all')
  }, [findingsKey, summary.fail, summary.warn])

  const counts: Record<FilterKey, number> = {
    all: findings.length,
    fail: summary.fail,
    warn: summary.warn,
    pass: summary.pass,
  }

  const visible = useMemo(() => {
    const filtered = filter === 'all' ? findings : findings.filter((f) => f.severity === filter)
    return [...filtered].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
  }, [findings, filter])

  const organizerTotal = parsed.measures.reduce((sum, m) => sum + m.organizerCount, 0)
  const period = parsed.reportingPeriod
  const allTemplates = [
    ...parsed.documentTemplateIds,
    ...parsed.sectionTemplates,
  ].map((t) => (t.extension ? `${t.root} (${t.extension})` : t.root))
  const certOidSourceLabel =
    parsed.ehrCertIdOidSource === 'cms-2026'
      ? 'CMS 2026 (2.16.840.1.113883.3.2074.1)'
      : parsed.ehrCertIdOidSource === 'legacy'
        ? 'Legacy (2.16.840.1.113883.3.72.1.1)'
        : 'Not found'
  const periodSourceLabel =
    parsed.reportingPeriodSource === 'reportingParametersAct'
      ? 'Reporting Parameters Act'
      : parsed.reportingPeriodSource === 'serviceEvent'
        ? 'serviceEvent effectiveTime'
        : parsed.reportingPeriodSource === 'reportingParametersSection'
          ? 'Reporting Parameters section'
          : '—'

  return (
    <div className="space-y-3">
      <section className="card min-w-0 p-3 sm:p-4" aria-labelledby="precheck-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="precheck-heading" className="font-display text-[22px] leading-tight text-ink-900">
              QRDA-III File Analysis
            </h2>
            <div className="no-print mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-primary"
                disabled={!conversion?.payload || current?.endToEnd == null}
                aria-describedby="conversion-status"
                onClick={() => {
                  if (conversion?.payload && current?.endToEnd != null) onExportJson(JSON.stringify(conversion.payload, null, 2))
                }}
              >
                Export QPP JSON{demo && conversion?.payload ? ' (demo)' : ''}
              </button>
              <button type="button" className="btn-ghost" onClick={() => onExport(fileAnalysisText(parsed, sections, findings, structuralStatus))}>
                Export Analysis Report
              </button>
              {onSimulate && <button type="button" className="btn-ghost" onClick={onSimulate}>Simulate improvements</button>}
            </div>
            <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-600">
              <div>
                <dt>CMS structural validation</dt>
                <dd className={structure?.errors.length ? 'font-semibold text-alert-700' : 'font-semibold text-ink-900'}>
                  {structuralStatus}
                </dd>
              </div>
              <div>
                <dt>Submission readiness</dt>
                <dd className="font-semibold text-ink-900">Unverified</dd>
              </div>
            </dl>
          </div>
          <div>
            <h3 className="mb-1 text-xs font-semibold">Local scoring diagnostics</h3>
            <div
              className="no-print grid grid-cols-2 gap-0.5 sm:grid-cols-4 rounded-lg border border-rule bg-ink-50 p-0.5"
              role="group"
              aria-label="Filter checks"
            >
              {(Object.keys(FILTER_LABELS) as FilterKey[]).map((key) => {
                const active = filter === key
                const activeClass =
                  key === 'fail'
                    ? 'bg-alert-600 text-white'
                    : key === 'warn'
                      ? 'bg-amber-700 text-white'
                      : 'bg-ink-900 text-white'
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    aria-pressed={active}
                    className={`inline-flex min-h-9 items-center justify-center rounded-md px-2.5 py-1 text-[11.5px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 ${
                      active ? activeClass : 'text-ink-600 hover:bg-white hover:text-ink-900'
                    }`}
                  >
                    {FILTER_LABELS[key]}
                    <span
                      className={`ml-1.5 font-mono text-[11px] tabular-nums ${
                        active ? 'text-white/90' : 'text-ink-600'
                      }`}
                    >
                      {counts[key]}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        <div id="conversion-status" className="mt-3 border-t border-rule-soft pt-2 text-xs text-ink-700" aria-live="polite">
          {conversion?.blockers.length ? (
            <>
              <p className="font-semibold text-alert-800">QPP JSON export unavailable</p>
              <ul className="ml-4 list-disc">{conversion.blockers.map(reason => <li key={reason}>{reason}</li>)}</ul>
            </>
          ) : current && (
            <>
              <p className="font-medium">
                {demo ? 'Synthetic demo only. Never submit this file. End-to-end reporting is simulated.'
                  : 'Export includes the original NPI, TIN and reported counts. CMS acceptance is unverified.'}
              </p>
              {!demo && (
                <label className="mt-2 flex flex-wrap items-center gap-2">
                  Were all measures reported through certified EHR technology without manual intervention?
                  <select
                    className="input-field w-auto"
                    value={current.endToEnd === null ? '' : String(current.endToEnd)}
                    onChange={(e) => setReview({ ...current, endToEnd: e.target.value === '' ? null : e.target.value === 'true' })}
                  >
                    <option value="">Select for all measures</option>
                    <option value="true">Yes, all</option>
                    <option value="false">No, none</option>
                  </select>
                  <span>Mixed or unknown reporting status cannot be exported.</span>
                </label>
              )}
            </>
          )}
          {structure && (structure.errors.length > 0 || structure.warnings.length > 0) && (
            <details className="mt-2">
              <summary className="cursor-pointer font-medium">CMS schema and Schematron details · {structure.errors.length} failed checks · {structure.warnings.length} {structure.warnings.length === 1 ? 'advisory check' : 'advisory checks'}</summary>
              <ul className="ml-4 list-disc space-y-1 pt-2 [overflow-wrap:anywhere]">
                {structure.errors.map(message => <li key={message}>Error · {message}</li>)}
                {structure.warnings.map(message => <li key={message}>Advisory · {message}</li>)}
              </ul>
            </details>
          )}
          {findings.some(blocksModel) && <p className="mt-2 font-semibold text-alert-800">Scoring is unavailable. Review the flagged inputs.</p>}
        </div>
      </section>

      {parsed.ok && (
        <section className="card min-w-0 p-4" aria-label="Reported file values">
          <h2 className="card-title">Reported values</h2>
          <p className="mt-1 text-xs text-ink-600">
            {distinctCount} distinct Quality {distinctCount === 1 ? 'measure' : 'measures'} reported. Traditional MIPS generally requires at least six. Additional measures are permitted.
            {' '}Quality rates use counts after exclusions. Data completeness is unverified. Cost is unavailable from XML.
          </p>
          {sections.map(({ title, rows }) => (
            <div key={title} className="mt-3">
              <h3 className="rounded bg-ink-50 px-2 py-1 text-xs font-semibold">
                {title} <span className="ml-1 text-ink-600">{rows.length || '· Not provided'}</span>
              </h3>
              <dl className="divide-y divide-rule-soft text-xs">
                {rows.map(({ label, value }, index) => (
                  <div key={index} className="flex flex-wrap justify-between gap-x-4 gap-y-1 px-2 py-2">
                    <dt className="min-w-0 flex-1 basis-72 font-medium [overflow-wrap:anywhere]">{label}</dt>
                    <dd className="text-ink-600 tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </section>
      )}

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,300px)_minmax(0,1fr)] xl:items-start print:grid-cols-1">
        <aside
          className="order-last xl:order-first card min-w-0 p-4 sm:p-5 xl:sticky xl:top-[64px] xl:self-start"
          aria-labelledby="file-details-heading"
        >
          <h2
            id="file-details-heading"
            className="flex items-center gap-1.5 text-[13px] font-semibold tracking-[-0.01em] text-ink-900"
          >
            <FileText className="h-4 w-4 text-clinical-700" aria-hidden="true" />
            File details
          </h2>

          {!parsed.ok ? (
            <div className="mt-3 rounded-lg bg-alert-50 px-3 py-2.5">
              <p className="text-[12px] font-semibold text-alert-900">Could not read this file</p>
              <p className="mt-0.5 text-[11.5px] text-alert-800">
                {parsed.error?.message ?? 'The file is not valid XML.'}
              </p>
            </div>
          ) : null}

          <dl className="mt-3 divide-y divide-rule-soft border-y border-rule text-[11.5px]">
            <div className="py-2.5">
              <dt className="text-[11px] font-medium text-ink-600">File</dt>
              <dd className="mt-0.5 break-all font-mono font-semibold text-ink-900">{sourceName}</dd>
            </div>
            <div className="py-2.5">
              <dt className="text-[11px] font-medium text-ink-600">Reporting period</dt>
              <dd className="mt-0.5 font-semibold text-ink-900 tabular-nums">
                {formatReportingPeriod(period?.low, period?.high)}
              </dd>
            </div>
            <div className="py-2.5">
              <dt className="text-[11px] font-medium text-ink-600">EHR Certification ID</dt>
              <dd
                className={`mt-0.5 break-all font-mono font-semibold ${
                  parsed.ehrCertificationId ? 'text-ink-900' : 'text-alert-700'
                }`}
              >
                {parsed.ehrCertificationId ?? 'Missing'}
              </dd>
            </div>
            <div className="py-2.5">
              <dt className="text-[11px] font-medium text-ink-600">Measures</dt>
              <dd className="mt-0.5 font-mono font-semibold text-ink-900 tabular-nums">
                {parsed.measures.length} Quality
                {parsed.piSectionPresent ? ` · ${parsed.piMeasures.length} PI` : ''}
                {parsed.iaSectionPresent ? ` · ${parsed.iaMeasures.length} IA` : ''}
              </dd>
            </div>
            {parsed.programName ? (
              <div className="py-2.5">
                <dt className="text-[11px] font-medium text-ink-600">Program</dt>
                <dd className="mt-0.5 font-semibold text-ink-900">
                  {programNameLabel(parsed.programName)}
                </dd>
              </div>
            ) : null}
            {parsed.piSectionPresent ? (
              <div className="py-2.5">
                <dt className="text-[11px] font-medium text-ink-600">PI period</dt>
                <dd className="mt-0.5 font-semibold text-ink-900 tabular-nums">
                  {formatReportingPeriod(parsed.piReportingPeriod?.low, parsed.piReportingPeriod?.high)}
                </dd>
              </div>
            ) : null}
            {parsed.iaSectionPresent ? (
              <div className="py-2.5">
                <dt className="text-[11px] font-medium text-ink-600">IA period</dt>
                <dd className="mt-0.5 font-semibold text-ink-900 tabular-nums">
                  {formatReportingPeriod(parsed.iaReportingPeriod?.low, parsed.iaReportingPeriod?.high)}
                </dd>
              </div>
            ) : null}
          </dl>

          {parsed.warnings.length > 0 ? (
            <div className="mt-4">
              <p className="flex items-center gap-1 text-[11px] font-semibold text-amber-800">
                <CircleQuestionMark className="h-3 w-3" aria-hidden="true" />
                File notes ({parsed.warnings.length})
              </p>
              <ul className="mt-1 space-y-1">
                {parsed.warnings.map((warning, index) => (
                  <li key={index} className="text-[11px] leading-relaxed text-ink-600">
                    {humanizeParserWarning(warning)}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <details className="mt-4 rounded-lg border border-rule bg-ink-50/60 px-3 py-2">
            <summary className="flex min-h-6 cursor-pointer items-center gap-1 text-[11.5px] font-semibold text-ink-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500">
              <ChevronRight className="details-chevron h-3.5 w-3.5 text-ink-500" aria-hidden="true" />
              Technical details (for EHR vendor)
            </summary>
            <dl className="mt-2.5 space-y-2 border-t border-rule-soft pt-2.5 text-[11px]">
              <div>
                <dt className="text-[11px] font-medium text-ink-500">Root element</dt>
                <dd className="break-all font-mono font-semibold text-ink-800">
                  {parsed.rootLocalName ? `<${parsed.rootLocalName}>` : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-ink-500">Source file size</dt>
                <dd className="font-mono font-semibold text-ink-800 tabular-nums">
                  {fmtBytes(parsed.sourceLength)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-ink-500">Organizer groups</dt>
                <dd className="font-mono font-semibold text-ink-800 tabular-nums">
                  {organizerTotal} across {parsed.measures.length} measure
                  {parsed.measures.length === 1 ? '' : 's'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-ink-500">HL7 namespace</dt>
                <dd className="break-all font-mono text-ink-700">
                  {parsed.namespaceUri ?? 'not declared'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-ink-500">Program name</dt>
                <dd className="break-all font-mono text-ink-700">
                  {parsed.programName ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-ink-500">Cert ID OID source</dt>
                <dd className="break-all font-mono text-ink-700">{certOidSourceLabel}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium text-ink-500">Reporting period source</dt>
                <dd className="font-mono text-ink-700">{periodSourceLabel}</dd>
              </div>
              {parsed.piSectionPresent ? (
                <div>
                  <dt className="text-[11px] font-medium text-ink-500">PI section</dt>
                  <dd className="font-mono text-ink-700 tabular-nums">
                    {parsed.piMeasures.length} measure{parsed.piMeasures.length === 1 ? '' : 's'} ·{' '}
                    {formatReportingPeriod(parsed.piReportingPeriod?.low, parsed.piReportingPeriod?.high)}
                  </dd>
                </div>
              ) : null}
              {parsed.iaSectionPresent ? (
                <div>
                  <dt className="text-[11px] font-medium text-ink-500">IA section</dt>
                  <dd className="font-mono text-ink-700 tabular-nums">
                    {parsed.iaMeasures.length} activit{parsed.iaMeasures.length === 1 ? 'y' : 'ies'} ·{' '}
                    {formatReportingPeriod(parsed.iaReportingPeriod?.low, parsed.iaReportingPeriod?.high)}
                  </dd>
                </div>
              ) : null}
              {parsed.npi ? (
                <div>
                  <dt className="text-[11px] font-medium text-ink-500">NPI</dt>
                  <dd className="font-mono text-ink-700 tabular-nums">{parsed.npi}</dd>
                </div>
              ) : null}
              {parsed.tin ? (
                <div>
                  <dt className="text-[11px] font-medium text-ink-500">TIN</dt>
                  <dd className="font-mono text-ink-700 tabular-nums">{parsed.tin}</dd>
                </div>
              ) : null}
            </dl>

            <div className="mt-3 border-t border-rule-soft pt-2.5">
              <p className="text-[11px] font-semibold text-ink-600">
                Template OIDs ({allTemplates.length})
              </p>
              {allTemplates.length > 0 ? (
                <ul className="mt-1 divide-y divide-rule-soft">
                  {allTemplates.map((root) => (
                    <li key={root} className="break-all py-1 font-mono text-[11px] text-ink-600">
                      {root}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-[11px] text-ink-600">No template OIDs read.</p>
              )}
            </div>
            <p className="mt-3 border-t border-rule-soft pt-2.5 text-[11px] text-ink-600">Submission JSON export is unavailable while conversion and CMS validation remain unverified.</p>
          </details>
          <p className="mt-1.5 px-1 text-[11px] text-ink-500">
            Includes vendor IDs and template versions.
          </p>
        </aside>

        <section className="card min-w-0 p-4 sm:p-5" aria-labelledby="findings-heading">
          <h2 id="findings-heading" aria-live="polite" className="sr-only">
            {filter === 'all' ? 'All checks' : FILTER_LABELS[filter]} {counts[filter]}
          </h2>
          {visible.length > 0 ? (
            <ul className="space-y-2">
              {visible.map((finding, index) => (
                <FindingRow
                  key={`${finding.code}-${finding.measureId ?? 'file'}-${index}`}
                  finding={finding}
                  showSeverity={filter === 'all'}
                  onReviewCompleteness={onReviewCompleteness}
                />
              ))}
            </ul>
          ) : (
            <div className="mt-4 rounded-lg bg-ink-50/70 px-4 py-10 text-center">
              <CircleCheck className="mx-auto h-5 w-5 text-care-600" aria-hidden="true" />
              <p className="mt-2 text-[12.5px] font-semibold text-ink-800">
                {EMPTY_MESSAGES[filter]}
              </p>
              <p className="mt-0.5 text-[11.5px] text-ink-600">
                Select another filter to see the remaining checks.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
