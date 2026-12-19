import { useMemo, useState } from 'react'
import {
  CircleCheck,
  CircleQuestionMark,
  CircleX,
  ClipboardCheck,
  FileText,
  TriangleExclamationPoint,
} from 'lucide-react'
import type { ParsedQrda, Severity, ValidationFinding } from '../core/types'
import { summarizeFindings } from '../core/validator'
import { fmtBytes } from '../lib/format'

interface PreCheckInspectorProps {
  findings: ValidationFinding[]
  parsed: ParsedQrda
  sourceName: string
}

type FilterKey = 'all' | Severity

const FILTER_LABELS: Record<FilterKey, string> = {
  all: 'All',
  fail: 'Blockers',
  warn: 'Warnings',
  pass: 'Passed',
}

const SEVERITY_ORDER: Record<Severity, number> = { fail: 0, warn: 1, pass: 2 }

function FindingRow({ finding }: { finding: ValidationFinding }) {
  const tone =
    finding.severity === 'fail'
      ? {
          row: 'border-alert-200 bg-alert-50/60',
          iconWrap: 'bg-alert-100 text-alert-700',
          label: 'Blocker',
          pill: 'border-alert-200 bg-white text-alert-800',
        }
      : finding.severity === 'warn'
        ? {
            row: 'border-amber-200 bg-amber-50/55',
            iconWrap: 'bg-amber-100 text-amber-800',
            label: 'Warning',
            pill: 'border-amber-200 bg-white text-amber-900',
          }
        : {
            row: 'border-ink-200/80 bg-white',
            iconWrap: 'bg-care-50 text-care-700',
            label: 'Passed',
            pill: 'border-ink-200 bg-ink-50 text-ink-600',
          }

  const fixPrefix = finding.severity === 'fail' ? 'Fix' : 'Next step'

  return (
    <li className={`rounded-lg border px-3.5 py-2.5 ${tone.row}`}>
      <div className="flex items-start gap-2.5">
        <div
          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${tone.iconWrap}`}
        >
          {finding.severity === 'fail' ? (
            <CircleX className="h-3.5 w-3.5" aria-hidden="true" />
          ) : finding.severity === 'warn' ? (
            <TriangleExclamationPoint className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <CircleCheck className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-[13px] font-semibold leading-snug text-ink-900">{finding.title}</h3>
            <span className={`badge ${tone.pill}`}>{tone.label}</span>
            <span className="badge border-ink-200 bg-ink-50 font-mono text-[10px] text-ink-600">
              {finding.code}
            </span>
            {finding.measureId ? (
              <span className="badge border-clinical-200 bg-clinical-50 font-mono text-[10px] text-clinical-700">
                Measure {finding.measureId}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-ink-600">{finding.detail}</p>
          {finding.severity !== 'pass' ? (
            <p className="mt-1.5 rounded-md border border-ink-200/60 bg-white/85 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-ink-700">
              <span className="font-semibold uppercase tracking-[0.06em] text-ink-500">
                {fixPrefix}:{' '}
              </span>
              {finding.fixHint}
            </p>
          ) : null}
        </div>
      </div>
    </li>
  )
}

export function PreCheckInspector({ findings, parsed, sourceName }: PreCheckInspectorProps) {
  const [filter, setFilter] = useState<FilterKey>('all')
  const summary = useMemo(() => summarizeFindings(findings), [findings])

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
  const allTemplates = [...parsed.qrdaTemplateIds, ...parsed.sectionTemplateIds]

  return (
    <div className="space-y-4">
      <section className="card p-4 sm:p-5" aria-labelledby="precheck-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="eyebrow flex items-center gap-1.5">
              <ClipboardCheck className="h-3.5 w-3.5 text-ink-400" aria-hidden="true" />
              Pre-submission pre-check
            </p>
            <h2
              id="precheck-heading"
              className="mt-1 text-[18px] font-bold tracking-[-0.02em] text-ink-900"
            >
              Structural, format, and benchmark checks
            </h2>
            <p className="mt-0.5 max-w-[78ch] text-[12px] text-ink-600">
              Catches common submission blockers against the fetched CMS benchmark snapshot. Not a CMS certification guarantee.
            </p>
          </div>
          <span
            className="meta-pill max-w-[260px] truncate font-mono text-[11px]"
            title={sourceName}
          >
            {sourceName}
          </span>
        </div>

        {/* Summary stat strip */}
        <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className={`stat-tile ${summary.fail > 0 ? 'border-alert-200 bg-alert-50/70' : ''}`}>
            <span className="stat-label">Blockers</span>
            <span className={`stat-value ${summary.fail > 0 ? 'text-alert-700' : 'text-care-700'}`}>
              {summary.fail}
            </span>
            <span className="stat-note">Must fix before submit</span>
          </div>
          <div className={`stat-tile ${summary.warn > 0 ? 'border-amber-200 bg-amber-50/60' : ''}`}>
            <span className="stat-label">Warnings</span>
            <span className={`stat-value ${summary.warn > 0 ? 'text-amber-700' : 'text-ink-900'}`}>
              {summary.warn}
            </span>
            <span className="stat-note">Review or confirm</span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">Passed</span>
            <span className="stat-value text-care-700">{summary.pass}</span>
            <span className="stat-note">Checks satisfied</span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">Measures parsed</span>
            <span className="stat-value text-ink-900">{parsed.measures.length}</span>
            <span className="stat-note">{organizerTotal} organizer group(s)</span>
          </div>
        </div>

        {summary.fail > 0 ? (
          <div className="mt-3.5 rounded-lg border border-alert-200 bg-alert-50 px-3.5 py-2.5">
            <p className="flex items-start gap-2 text-[12px] font-semibold text-alert-900">
              <CircleX className="mt-0.5 h-4 w-4 shrink-0 text-alert-600" aria-hidden="true" />
              {summary.fail} blocker{summary.fail === 1 ? '' : 's'} found. Resolve before submitting this QRDA-III file.
            </p>
            <ul className="mt-1.5 space-y-0.5 pl-6 text-[11.5px] leading-relaxed text-alert-800">
              {summary.blockers.slice(0, 6).map((b, i) => (
                <li key={`${b.code}-${b.measureId ?? 'file'}-${i}`} className="list-disc">
                  <span className="font-semibold">{b.title}</span>
                  {b.measureId ? ` (${b.measureId})` : ''} — {b.fixHint}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="mt-3.5 flex items-center gap-2 rounded-lg border border-care-200 bg-care-50 px-3.5 py-2.5 text-[12px] text-care-900">
            <CircleCheck className="h-4 w-4 shrink-0 text-care-600" aria-hidden="true" />
            <span>
              <strong className="font-semibold">No structural blockers found.</strong> Review warnings below and confirm data completeness in your EHR.
            </span>
          </div>
        )}
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,300px)_minmax(0,1fr)] xl:items-start">
        <aside className="card p-4" aria-labelledby="file-details-heading">
          <p className="eyebrow flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5 text-ink-400" aria-hidden="true" />
            Parsed XML metadata
          </p>
          <h2 id="file-details-heading" className="mt-1 text-[14.5px] font-semibold text-ink-900">
            Document details
          </h2>

          {!parsed.ok ? (
            <div className="mt-3 rounded-lg border border-alert-200 bg-alert-50 px-3 py-2.5">
              <p className="text-[12px] font-semibold text-alert-900">
                {parsed.error?.code ?? 'XML_MALFORMED'} — {parsed.error?.message ?? 'Parse failed.'}
              </p>
              {parsed.error?.detail ? (
                <p className="mt-1 break-words font-mono text-[10.5px] leading-relaxed text-alert-800">
                  {parsed.error.detail}
                </p>
              ) : null}
            </div>
          ) : null}

          <dl className="mt-3 space-y-2 text-[11.5px]">
            <div className="rounded-lg border border-ink-200/70 bg-ink-50/60 px-2.5 py-2">
              <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-500">
                Source file
              </dt>
              <dd className="mt-0.5 break-all font-mono font-semibold text-ink-900">{sourceName}</dd>
              <dd className="text-[10.5px] text-ink-500 tabular-nums">{fmtBytes(parsed.sourceLength)} XML</dd>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-ink-200/70 bg-ink-50/60 px-2.5 py-2">
                <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-500">
                  Root
                </dt>
                <dd className="mt-0.5 break-words font-mono font-semibold text-ink-900">
                  {parsed.rootLocalName ? `<${parsed.rootLocalName}>` : '—'}
                </dd>
              </div>
              <div className="rounded-lg border border-ink-200/70 bg-ink-50/60 px-2.5 py-2">
                <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-500">
                  Organizers
                </dt>
                <dd className="mt-0.5 font-mono font-semibold text-ink-900 tabular-nums">
                  {parsed.measures.length} ({organizerTotal} grp)
                </dd>
              </div>
            </div>
            <div className="rounded-lg border border-ink-200/70 bg-ink-50/60 px-2.5 py-2">
              <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-500">
                Reporting period
              </dt>
              <dd className="mt-0.5 font-mono font-semibold text-ink-900 tabular-nums">
                {period?.low ?? 'missing'} → {period?.high ?? 'missing'}
              </dd>
            </div>
            <div className="rounded-lg border border-ink-200/70 bg-ink-50/60 px-2.5 py-2">
              <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-500">
                CMS EHR Cert ID
              </dt>
              <dd
                className={`mt-0.5 font-mono font-semibold ${
                  parsed.ehrCertificationId ? 'text-ink-900' : 'text-alert-700'
                }`}
              >
                {parsed.ehrCertificationId ?? 'missing'}
              </dd>
            </div>
            <div className="rounded-lg border border-ink-200/70 bg-ink-50/60 px-2.5 py-2">
              <dt className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-500">
                HL7 namespace
              </dt>
              <dd className="mt-0.5 break-all font-mono text-[10.5px] text-ink-700">
                {parsed.namespaceUri ?? 'not declared'}
              </dd>
            </div>
          </dl>

          <div className="mt-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-500">
              Template OIDs ({allTemplates.length})
            </p>
            {allTemplates.length > 0 ? (
              <ul className="mt-1.5 space-y-1">
                {allTemplates.map((root) => (
                  <li
                    key={root}
                    className="break-all rounded border border-ink-200/70 bg-white px-2 py-1 font-mono text-[10px] text-ink-600"
                  >
                    {root}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-[11px] text-ink-500">No OID template IDs read.</p>
            )}
          </div>

          {parsed.warnings.length > 0 ? (
            <div className="mt-3">
              <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-amber-800">
                <CircleQuestionMark className="h-3 w-3" aria-hidden="true" />
                Parser notes ({parsed.warnings.length})
              </p>
              <ul className="mt-1 space-y-1">
                {parsed.warnings.map((warning, index) => (
                  <li key={index} className="text-[11px] leading-relaxed text-ink-600">
                    {warning}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </aside>

        <section className="card p-4 sm:p-5" aria-labelledby="findings-heading">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <p className="eyebrow">Findings</p>
              <h2
                id="findings-heading"
                className="mt-0.5 text-[16px] font-semibold tracking-[-0.015em] text-ink-900"
              >
                {filter === 'all' ? 'All pre-check checks' : FILTER_LABELS[filter]}
                <span className="ml-2 font-mono text-[12.5px] font-semibold text-ink-400 tabular-nums">
                  {counts[filter]}
                </span>
              </h2>
            </div>

            <div
              className="inline-flex flex-wrap gap-0.5 rounded-lg border border-ink-200 bg-ink-100/80 p-0.5"
              role="group"
              aria-label="Filter findings"
            >
              {(Object.keys(FILTER_LABELS) as FilterKey[]).map((key) => {
                const active = filter === key
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    aria-pressed={active}
                    className={`rounded-md px-2.5 py-1 text-[11.5px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 ${
                      active
                        ? key === 'fail'
                          ? 'bg-alert-600 text-white shadow-sm'
                          : key === 'warn'
                            ? 'bg-amber-500 text-white shadow-sm'
                            : 'bg-ink-900 text-white shadow-sm'
                        : 'text-ink-600 hover:bg-white/70 hover:text-ink-900'
                    }`}
                  >
                    {FILTER_LABELS[key]}
                    <span
                      className={`ml-1.5 font-mono text-[10.5px] tabular-nums ${
                        active ? 'text-white/85' : 'text-ink-500'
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
            <ul className="mt-3.5 space-y-2">
              {visible.map((finding, index) => (
                <FindingRow
                  key={`${finding.code}-${finding.measureId ?? 'file'}-${index}`}
                  finding={finding}
                />
              ))}
            </ul>
          ) : (
            <div className="mt-3.5 rounded-lg border border-dashed border-ink-200 bg-ink-50/60 px-4 py-8 text-center">
              <CircleCheck className="mx-auto h-5 w-5 text-care-600" aria-hidden="true" />
              <p className="mt-2 text-[12.5px] font-semibold text-ink-800">
                No {FILTER_LABELS[filter].toLowerCase()} in this file.
              </p>
              <p className="mt-0.5 text-[11.5px] text-ink-500">
                Select another filter chip to view remaining checks.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
