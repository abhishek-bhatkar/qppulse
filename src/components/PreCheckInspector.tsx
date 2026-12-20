import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronRight,
  CircleCheck,
  CircleQuestionMark,
  CircleX,
  Download,
  FileText,
  TriangleExclamationPoint,
} from 'lucide-react'
import { buildQppJson } from '../core/qppJson'
import type {
  EcqmData,
  ParsedQrda,
  Severity,
  SimulationAdjustment,
  ValidationFinding,
} from '../core/types'
import { summarizeFindings } from '../core/validator'
import {
  formatReportingPeriod,
  humanizeFinding,
  humanizeParserWarning,
  humanizeTechnicalDetail,
  programNameLabel,
} from '../lib/copy'
import { fmtBytes } from '../lib/format'

interface PreCheckInspectorProps {
  findings: ValidationFinding[]
  parsed: ParsedQrda
  sourceName: string
  data: EcqmData
  adjustments?: SimulationAdjustment
  hasPiIaWhatIf?: boolean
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

function FindingRow({ finding }: { finding: ValidationFinding }) {
  const display = humanizeFinding(finding)
  const tone =
    display.severity === 'fail'
      ? {
          row: 'bg-alert-50/70',
          iconWrap: 'bg-alert-100 text-alert-700',
          label: 'Fix first',
          pill: 'border-alert-200 bg-white text-alert-800',
        }
      : display.severity === 'warn'
        ? {
            row: 'bg-amber-50/65',
            iconWrap: 'bg-amber-100 text-amber-800',
            label: 'Review',
            pill: 'border-amber-200 bg-white text-amber-900',
          }
        : {
            row: 'bg-ink-50/65',
            iconWrap: 'bg-care-50 text-care-700',
            label: 'Passed',
            pill: 'border-rule bg-white text-ink-600',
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
            <h3 className="text-[13px] font-semibold leading-snug text-ink-900">{display.title}</h3>
            <span
              className={`badge ${tone.pill}`}
              title={`Rule ${display.code}: ${humanizeTechnicalDetail(display.rawDetail)}`}
            >
              {tone.label}
            </span>
            {display.measureId ? (
              <span className="badge border-clinical-200 bg-clinical-50 font-mono text-[10px] text-clinical-700">
                Measure {display.measureId}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-ink-600">{display.detail}</p>
          {display.severity !== 'pass' ? (
            <p className="mt-2 rounded-md bg-white/70 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-ink-700">
              <span className="font-semibold text-ink-800">{fixPrefix}: </span>
              {display.fixHint}
            </p>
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
  data,
  adjustments,
  hasPiIaWhatIf = false,
}: PreCheckInspectorProps) {
  const [filter, setFilter] = useState<FilterKey>('all')
  const [jsonSaved, setJsonSaved] = useState(false)
  const savedTimerRef = useRef<number | null>(null)
  const summary = useMemo(() => summarizeFindings(findings), [findings])
  const hasSimulatedChanges = Object.values(adjustments ?? {}).some((value) => value !== 0)
  const qppExport = useMemo(
    () => buildQppJson(parsed, data, { adjustments, findings }),
    [parsed, data, adjustments, findings],
  )

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current)
      }
    }
  }, [])

  function handleDownloadQppJson() {
    const stem = sourceName.replace(/\.xml$/i, '').replace(/[^a-zA-Z0-9._-]+/g, '-') || 'qppulse'
    const blob = new Blob([JSON.stringify(qppExport.payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${stem}-qpp.json`
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)

    setJsonSaved(true)
    if (savedTimerRef.current !== null) {
      window.clearTimeout(savedTimerRef.current)
    }
    savedTimerRef.current = window.setTimeout(() => {
      setJsonSaved(false)
      savedTimerRef.current = null
    }, 2000)
  }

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
    <div className="space-y-5">
      <section className="card min-w-0 p-5 sm:p-6" aria-labelledby="precheck-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="precheck-heading"
              className="text-pretty font-display text-[26px] font-medium leading-[1.1] tracking-[-0.02em] text-ink-900 sm:text-[30px]"
            >
              Ready to submit?
            </h2>
            <p className="mt-1.5 max-w-[70ch] text-[12.5px] leading-relaxed text-ink-600 text-pretty">
              Checks common issues before you upload to CMS.
            </p>
          </div>
          <span
            className="meta-pill max-w-[260px] truncate font-mono text-[11px]"
            title={sourceName}
          >
            {sourceName}
          </span>
        </div>

        {/* Hairline summary ledger */}
        <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-y border-rule py-4 sm:grid-cols-4 sm:gap-x-0 sm:gap-y-0 sm:divide-x sm:divide-rule">
          <div className="min-w-0 sm:px-4 sm:first:pl-0">
            <span className="stat-label block">Fix first</span>
            <span
              className={`stat-value mt-1 block ${summary.fail > 0 ? 'text-alert-700' : 'text-care-700'}`}
            >
              {summary.fail}
            </span>
            <span className="stat-note mt-1.5 block">Must fix before upload</span>
          </div>
          <div className="min-w-0 sm:px-4 sm:first:pl-0">
            <span className="stat-label block">Review</span>
            <span className={`stat-value mt-1 block ${summary.warn > 0 ? 'text-amber-700' : 'text-ink-900'}`}>
              {summary.warn}
            </span>
            <span className="stat-note mt-1.5 block">Review or confirm</span>
          </div>
          <div className="min-w-0 sm:px-4 sm:first:pl-0">
            <span className="stat-label block">Passed</span>
            <span className="stat-value mt-1 block text-care-700">{summary.pass}</span>
            <span className="stat-note mt-1.5 block">Checks passed</span>
          </div>
          <div className="min-w-0 sm:px-4 sm:first:pl-0 sm:last:pr-0">
            <span className="stat-label block">Measures</span>
            <span className="stat-value mt-1 block text-ink-900">{parsed.measures.length}</span>
            <span className="stat-note mt-1.5 block">In this file</span>
          </div>
        </div>

        {summary.fail > 0 ? (
          <div className="mt-4 rounded-lg bg-alert-50 px-3.5 py-3">
            <p className="flex items-start gap-2 text-[12px] font-semibold text-alert-900">
              <CircleX className="mt-0.5 h-4 w-4 shrink-0 text-alert-600" aria-hidden="true" />
              Fix {summary.fail} issue{summary.fail === 1 ? '' : 's'} before uploading to CMS.
            </p>
            <ul className="mt-1.5 space-y-0.5 pl-6 text-[11.5px] leading-relaxed text-alert-800">
              {summary.blockers.slice(0, 6).map((blocker, i) => {
                const display = humanizeFinding(blocker)
                return (
                  <li key={`${blocker.code}-${blocker.measureId ?? 'file'}-${i}`} className="list-disc">
                    <span className="font-semibold">{display.title}</span>
                    {display.measureId ? ` (Measure ${display.measureId})` : ''} — {display.fixHint}
                  </li>
                )
              })}
            </ul>
          </div>
        ) : (
          <div className="mt-4 flex items-center gap-2 rounded-lg bg-care-50 px-3.5 py-3 text-[12px] text-care-900">
            <CircleCheck className="h-4 w-4 shrink-0 text-care-600" aria-hidden="true" />
            <span>
              <strong className="font-semibold">No blocking issues found.</strong> Review any warnings before uploading.
            </span>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,300px)_minmax(0,1fr)] xl:items-start print:grid-cols-1">
        <aside className="card min-w-0 p-4 sm:p-5" aria-labelledby="file-details-heading">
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
              <dt className="text-[10.5px] font-medium text-ink-600">File</dt>
              <dd className="mt-0.5 break-all font-mono font-semibold text-ink-900">{sourceName}</dd>
            </div>
            <div className="py-2.5">
              <dt className="text-[10.5px] font-medium text-ink-600">Reporting period</dt>
              <dd className="mt-0.5 font-semibold text-ink-900 tabular-nums">
                {formatReportingPeriod(period?.low, period?.high)}
              </dd>
            </div>
            <div className="py-2.5">
              <dt className="text-[10.5px] font-medium text-ink-600">EHR Certification ID</dt>
              <dd
                className={`mt-0.5 break-all font-mono font-semibold ${
                  parsed.ehrCertificationId ? 'text-ink-900' : 'text-alert-700'
                }`}
              >
                {parsed.ehrCertificationId ?? 'Missing'}
              </dd>
            </div>
            <div className="py-2.5">
              <dt className="text-[10.5px] font-medium text-ink-600">Measures</dt>
              <dd className="mt-0.5 font-mono font-semibold text-ink-900 tabular-nums">
                {parsed.measures.length} Quality
                {parsed.piSectionPresent ? ` · ${parsed.piMeasures.length} PI` : ''}
                {parsed.iaSectionPresent ? ` · ${parsed.iaMeasures.length} IA` : ''}
              </dd>
            </div>
            {parsed.programName ? (
              <div className="py-2.5">
                <dt className="text-[10.5px] font-medium text-ink-600">Program</dt>
                <dd className="mt-0.5 font-semibold text-ink-900">
                  {programNameLabel(parsed.programName)}
                </dd>
              </div>
            ) : null}
            {parsed.piSectionPresent ? (
              <div className="py-2.5">
                <dt className="text-[10.5px] font-medium text-ink-600">PI period</dt>
                <dd className="mt-0.5 font-semibold text-ink-900 tabular-nums">
                  {formatReportingPeriod(parsed.piReportingPeriod?.low, parsed.piReportingPeriod?.high)}
                </dd>
              </div>
            ) : null}
            {parsed.iaSectionPresent ? (
              <div className="py-2.5">
                <dt className="text-[10.5px] font-medium text-ink-600">IA period</dt>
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
            <summary className="flex cursor-pointer items-center gap-1 text-[11.5px] font-semibold text-ink-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500">
              <ChevronRight className="details-chevron h-3.5 w-3.5 text-ink-500" aria-hidden="true" />
              Technical details (for EHR vendor)
            </summary>
            <dl className="mt-2.5 space-y-2 border-t border-rule-soft pt-2.5 text-[11px]">
              <div>
                <dt className="text-[10px] font-medium text-ink-500">Root element</dt>
                <dd className="break-all font-mono font-semibold text-ink-800">
                  {parsed.rootLocalName ? `<${parsed.rootLocalName}>` : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-medium text-ink-500">Source file size</dt>
                <dd className="font-mono font-semibold text-ink-800 tabular-nums">
                  {fmtBytes(parsed.sourceLength)}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-medium text-ink-500">Organizer groups</dt>
                <dd className="font-mono font-semibold text-ink-800 tabular-nums">
                  {organizerTotal} across {parsed.measures.length} measure
                  {parsed.measures.length === 1 ? '' : 's'}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-medium text-ink-500">HL7 namespace</dt>
                <dd className="break-all font-mono text-ink-700">
                  {parsed.namespaceUri ?? 'not declared'}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-medium text-ink-500">Program name</dt>
                <dd className="break-all font-mono text-ink-700">
                  {parsed.programName ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-medium text-ink-500">Cert ID OID source</dt>
                <dd className="break-all font-mono text-ink-700">{certOidSourceLabel}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-medium text-ink-500">Reporting period source</dt>
                <dd className="font-mono text-ink-700">{periodSourceLabel}</dd>
              </div>
              {parsed.piSectionPresent ? (
                <div>
                  <dt className="text-[10px] font-medium text-ink-500">PI section</dt>
                  <dd className="font-mono text-ink-700 tabular-nums">
                    {parsed.piMeasures.length} measure{parsed.piMeasures.length === 1 ? '' : 's'} ·{' '}
                    {formatReportingPeriod(parsed.piReportingPeriod?.low, parsed.piReportingPeriod?.high)}
                  </dd>
                </div>
              ) : null}
              {parsed.iaSectionPresent ? (
                <div>
                  <dt className="text-[10px] font-medium text-ink-500">IA section</dt>
                  <dd className="font-mono text-ink-700 tabular-nums">
                    {parsed.iaMeasures.length} activit{parsed.iaMeasures.length === 1 ? 'y' : 'ies'} ·{' '}
                    {formatReportingPeriod(parsed.iaReportingPeriod?.low, parsed.iaReportingPeriod?.high)}
                  </dd>
                </div>
              ) : null}
              {parsed.npi ? (
                <div>
                  <dt className="text-[10px] font-medium text-ink-500">NPI</dt>
                  <dd className="font-mono text-ink-700 tabular-nums">{parsed.npi}</dd>
                </div>
              ) : null}
              {parsed.tin ? (
                <div>
                  <dt className="text-[10px] font-medium text-ink-500">TIN</dt>
                  <dd className="font-mono text-ink-700 tabular-nums">{parsed.tin}</dd>
                </div>
              ) : null}
            </dl>

            <div className="mt-3 border-t border-rule-soft pt-2.5">
              <p className="text-[10.5px] font-semibold text-ink-600">
                Template OIDs ({allTemplates.length})
              </p>
              {allTemplates.length > 0 ? (
                <ul className="mt-1 divide-y divide-rule-soft">
                  {allTemplates.map((root) => (
                    <li key={root} className="break-all py-1 font-mono text-[10px] text-ink-600">
                      {root}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-[10.5px] text-ink-600">No template OIDs read.</p>
              )}
            </div>
            <div className="mt-3 border-t border-rule-soft pt-2.5">
              <button
                type="button"
                onClick={handleDownloadQppJson}
                disabled={!qppExport.payload.measurementSets.some((s) => s.measurements.length > 0)}
                className="no-print btn-ghost w-full justify-center py-1.5 text-[11.5px] disabled:opacity-50"
                title="Download CMS 2026 QPP JSON preview generated locally in your browser"
              >
                {jsonSaved ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-care-700" aria-hidden="true" />
                    <span className="text-care-800">Saved JSON</span>
                  </>
                ) : (
                  <>
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Download CMS JSON
                  </>
                )}
              </button>
              {hasPiIaWhatIf ? (
                <p className="mt-1.5 text-[10.5px] leading-snug text-clinical-700">
                  Includes original file data only — PI/IA what-if toggles are excluded.
                </p>
              ) : null}
              <p
                className={`mt-1.5 text-[10.5px] leading-snug ${
                  hasSimulatedChanges
                    ? 'text-amber-800'
                    : qppExport.isSubmissionReady
                      ? 'text-care-800'
                      : 'text-ink-600'
                }`}
              >
                {hasSimulatedChanges
                  ? 'Includes simulated patient changes (and PI/IA sections when present) — reset gaps for baseline export.'
                  : qppExport.isSubmissionReady
                    ? 'CMS 2026 QPP JSON preview (includes PI and IA sections when present) generated in your browser.'
                    : `Preview only — fix blockers before uploading to CMS${
                        qppExport.warnings.length > 0
                          ? ` (${qppExport.warnings.length} warning${qppExport.warnings.length === 1 ? '' : 's'})`
                          : ''
                      }${
                        qppExport.skippedMeasures.length > 0
                          ? `, ${qppExport.skippedMeasures.length} skipped`
                          : ''
                      }. Includes PI and IA sections when present.`}
              </p>
            </div>
          </details>
          <p className="mt-1.5 px-1 text-[10.5px] text-ink-500">
            Includes CMS JSON export, vendor IDs, and template versions.
          </p>
        </aside>

        <section className="card min-w-0 p-4 sm:p-5" aria-labelledby="findings-heading">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <h2
              id="findings-heading"
              className="text-[14px] font-semibold tracking-[-0.01em] text-ink-900"
            >
              {filter === 'all' ? 'All checks' : FILTER_LABELS[filter]}
              <span className="ml-2 font-mono text-[12.5px] font-semibold text-ink-600 tabular-nums">
                {counts[filter]}
              </span>
            </h2>

            <div
              className="no-print inline-flex flex-wrap gap-0.5 rounded-lg border border-rule bg-ink-50 p-0.5"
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
                    className={`rounded-md px-2.5 py-1 text-[11.5px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 ${
                      active ? activeClass : 'text-ink-600 hover:bg-white hover:text-ink-900'
                    }`}
                  >
                    {FILTER_LABELS[key]}
                    <span
                      className={`ml-1.5 font-mono text-[10.5px] tabular-nums ${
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

          {visible.length > 0 ? (
            <ul className="mt-4 space-y-2">
              {visible.map((finding, index) => (
                <FindingRow
                  key={`${finding.code}-${finding.measureId ?? 'file'}-${index}`}
                  finding={finding}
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
