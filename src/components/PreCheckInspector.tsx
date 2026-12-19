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
  all: 'All checks',
  fail: 'Blockers',
  warn: 'Warnings',
  pass: 'Passed',
}

const SEVERITY_ORDER: Record<Severity, number> = { fail: 0, warn: 1, pass: 2 }

function FindingRow({ finding }: { finding: ValidationFinding }) {
  const tone =
    finding.severity === 'fail'
      ? {
          card: 'border-alert-300 bg-alert-50/70',
          iconWrap: 'bg-alert-100 text-alert-700',
          label: 'Blocker',
          pill: 'border-alert-300 bg-white text-alert-800',
        }
      : finding.severity === 'warn'
        ? {
            card: 'border-amber-300 bg-amber-50/60',
            iconWrap: 'bg-amber-100 text-amber-800',
            label: 'Warning',
            pill: 'border-amber-300 bg-white text-amber-900',
          }
        : {
            card: 'border-ink-200/80 bg-white',
            iconWrap: 'bg-care-100 text-care-700',
            label: 'Passed',
            pill: 'border-ink-200 bg-white text-ink-600',
          }

  const fixPrefix = finding.severity === 'fail' ? 'Fix' : 'Next step'

  return (
    <li className={`rounded-xl border px-3.5 py-3 ${tone.card}`}>
      <div className="flex items-start gap-3">
        <div className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${tone.iconWrap}`}>
          {finding.severity === 'fail' ? (
            <CircleX className="h-4 w-4" aria-hidden="true" />
          ) : finding.severity === 'warn' ? (
            <TriangleExclamationPoint className="h-4 w-4" aria-hidden="true" />
          ) : (
            <CircleCheck className="h-4 w-4" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-[13.5px] font-semibold leading-snug text-ink-950">{finding.title}</h3>
            <span className={`badge ${tone.pill}`}>{tone.label}</span>
            <span className="badge border-ink-200 bg-ink-50 font-mono text-ink-600">{finding.code}</span>
            {finding.measureId ? (
              <span className="badge border-ink-200 bg-white font-mono text-ink-700">{finding.measureId}</span>
            ) : null}
          </div>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-700">{finding.detail}</p>
          {finding.severity !== 'pass' ? (
            <p className="mt-1.5 rounded-lg bg-white/70 px-2.5 py-1.5 text-[12px] leading-relaxed text-ink-700">
              <span className="font-bold uppercase tracking-[0.08em] text-ink-500">{fixPrefix}: </span>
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
      <section className="card p-5 sm:p-6" aria-labelledby="precheck-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="eyebrow flex items-center gap-1.5">
              <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Pre-submission pre-check
            </p>
            <h2 id="precheck-heading" className="mt-1 text-[19px] font-semibold tracking-[-0.015em] text-ink-950">
              Structural, format, and benchmark checks
            </h2>
            <p className="mt-1 max-w-[78ch] text-[12.5px] leading-relaxed text-ink-600">
              These checks run against the parsed XML and the fetched CMS eCQM benchmark snapshot. They catch common
              submission blockers early; they are not a CMS certification or acceptance guarantee.
            </p>
          </div>
          <span className="meta-pill max-w-[280px] truncate font-mono" title={sourceName}>
            {sourceName}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="stat-tile">
            <span className="stat-label">Blockers</span>
            <span className={`stat-value ${summary.fail > 0 ? 'text-alert-700' : 'text-care-700'}`}>{summary.fail}</span>
            <span className="stat-note">Must fix before submission</span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">Warnings</span>
            <span className={`stat-value ${summary.warn > 0 ? 'text-amber-800' : 'text-ink-900'}`}>{summary.warn}</span>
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
          <div className="mt-4 rounded-xl border border-alert-300 bg-alert-50 px-4 py-3">
            <p className="flex items-start gap-2 text-[12.5px] font-semibold leading-relaxed text-alert-900">
              <CircleX className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {summary.fail} blocker{summary.fail === 1 ? '' : 's'} found. Fix {summary.fail === 1 ? 'it' : 'them'} before
              this file is sent to the QRDA-III submission process.
            </p>
            <ul className="mt-2 space-y-1 pl-6 text-[12px] leading-relaxed text-alert-900">
              {summary.blockers.slice(0, 6).map((b, i) => (
                <li key={`${b.code}-${b.measureId ?? 'file'}-${i}`} className="list-disc">
                  <span className="font-semibold">{b.title}</span>
                  {b.measureId ? ` (${b.measureId})` : ''} — {b.fixHint}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-care-300 bg-care-50 px-4 py-3 text-[12.5px] leading-relaxed text-care-900">
            <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-care-700" aria-hidden="true" />
            <span>
              <strong className="font-semibold">No structural blockers found.</strong> Review any warnings, then confirm
              data completeness and measure selection in your EHR or registry before submission.
            </span>
          </div>
        )}
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        <aside className="card h-fit p-5" aria-labelledby="file-details-heading">
          <p className="eyebrow flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Parsed file details
          </p>
          <h2 id="file-details-heading" className="mt-1 text-[16px] font-semibold tracking-[-0.01em] text-ink-950">
            What QPPulse read from the XML
          </h2>

          {!parsed.ok ? (
            <div className="mt-3 rounded-xl border border-alert-300 bg-alert-50 px-3.5 py-3">
              <p className="text-[12.5px] font-semibold text-alert-900">
                {parsed.error?.code ?? 'XML_MALFORMED'} — {parsed.error?.message ?? 'Parse failed.'}
              </p>
              {parsed.error?.detail ? (
                <p className="mt-1 break-words font-mono text-[11px] leading-relaxed text-alert-800">
                  {parsed.error.detail}
                </p>
              ) : null}
            </div>
          ) : null}

          <dl className="mt-3.5 space-y-2.5">
            <div className="rounded-lg border border-ink-200/80 bg-ink-50/60 px-3 py-2">
              <dt className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-500">Source file</dt>
              <dd className="mt-0.5 break-all font-mono text-[12px] font-semibold text-ink-900">{sourceName}</dd>
              <dd className="text-[11px] text-ink-500">{fmtBytes(parsed.sourceLength)} of XML</dd>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg border border-ink-200/80 bg-ink-50/60 px-3 py-2">
                <dt className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-500">Root element</dt>
                <dd className="mt-0.5 break-words font-mono text-[12px] font-semibold text-ink-900">
                  {parsed.rootLocalName ? `<${parsed.rootLocalName}>` : '—'}
                </dd>
              </div>
              <div className="rounded-lg border border-ink-200/80 bg-ink-50/60 px-3 py-2">
                <dt className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-500">Organizers</dt>
                <dd className="mt-0.5 font-mono text-[12px] font-semibold text-ink-900">
                  {parsed.measures.length} measure(s)
                </dd>
                <dd className="text-[11px] text-ink-500">{organizerTotal} group(s)</dd>
              </div>
            </div>
            <div className="rounded-lg border border-ink-200/80 bg-ink-50/60 px-3 py-2">
              <dt className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-500">Reporting period</dt>
              <dd className="mt-0.5 font-mono text-[12px] font-semibold text-ink-900">
                {period?.low ?? 'missing'} → {period?.high ?? 'missing'}
              </dd>
            </div>
            <div className="rounded-lg border border-ink-200/80 bg-ink-50/60 px-3 py-2">
              <dt className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-500">CMS EHR Certification ID</dt>
              <dd
                className={`mt-0.5 font-mono text-[12px] font-semibold ${
                  parsed.ehrCertificationId ? 'text-ink-900' : 'text-alert-700'
                }`}
              >
                {parsed.ehrCertificationId ?? 'missing'}
              </dd>
            </div>
            <div className="rounded-lg border border-ink-200/80 bg-ink-50/60 px-3 py-2">
              <dt className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-500">HL7 namespace</dt>
              <dd className="mt-0.5 break-all font-mono text-[11.5px] text-ink-800">{parsed.namespaceUri ?? 'not declared'}</dd>
            </div>
          </dl>

          <div className="mt-3.5">
            <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-500">
              Template IDs found ({allTemplates.length})
            </p>
            {allTemplates.length > 0 ? (
              <ul className="mt-1.5 space-y-1">
                {allTemplates.map((root) => (
                  <li
                    key={root}
                    className="break-all rounded-md border border-ink-200/70 bg-white px-2 py-1 font-mono text-[10.5px] text-ink-700"
                  >
                    {root}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-[11.5px] text-ink-500">No OID template IDs were read.</p>
            )}
          </div>

          {parsed.warnings.length > 0 ? (
            <div className="mt-3.5">
              <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-amber-800">
                <CircleQuestionMark className="h-3.5 w-3.5" aria-hidden="true" />
                Parser notes ({parsed.warnings.length})
              </p>
              <ul className="mt-1.5 space-y-1.5">
                {parsed.warnings.map((warning, index) => (
                  <li key={index} className="text-[11.5px] leading-relaxed text-ink-600">
                    {warning}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </aside>

        <section className="card p-5 sm:p-6" aria-labelledby="findings-heading">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="eyebrow">Findings</p>
              <h2 id="findings-heading" className="mt-1 text-[17px] font-semibold tracking-[-0.012em] text-ink-950">
                {filter === 'all' ? 'Every pre-check finding' : FILTER_LABELS[filter]}
                <span className="ml-2 font-mono text-[13px] font-semibold text-ink-500">{counts[filter]}</span>
              </h2>
            </div>
            <div className="flex flex-wrap gap-1 rounded-xl border border-ink-200 bg-ink-50 p-1" role="group" aria-label="Filter findings">
              {(Object.keys(FILTER_LABELS) as FilterKey[]).map((key) => {
                const active = filter === key
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    aria-pressed={active}
                    className={`rounded-lg px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-care-500 ${
                      active
                        ? key === 'fail'
                          ? 'bg-alert-600 text-white shadow-sm'
                          : key === 'warn'
                            ? 'bg-amber-500 text-white shadow-sm'
                            : 'bg-ink-900 text-white shadow-sm'
                        : 'text-ink-600 hover:bg-white hover:text-ink-950'
                    }`}
                  >
                    {FILTER_LABELS[key]}
                    <span className={`ml-1.5 font-mono text-[10.5px] ${active ? 'text-white/85' : 'text-ink-500'}`}>
                      {counts[key]}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {visible.length > 0 ? (
            <ul className="mt-4 space-y-2.5">
              {visible.map((finding, index) => (
                <FindingRow key={`${finding.code}-${finding.measureId ?? 'file'}-${index}`} finding={finding} />
              ))}
            </ul>
          ) : (
            <div className="mt-4 rounded-xl border border-dashed border-ink-200 bg-ink-50/60 px-4 py-8 text-center">
              <CircleCheck className="mx-auto h-6 w-6 text-care-600" aria-hidden="true" />
              <p className="mt-2 text-[13px] font-semibold text-ink-800">
                No {FILTER_LABELS[filter].toLowerCase()} in this file.
              </p>
              <p className="mt-1 text-[12px] text-ink-500">Switch the filter to see the other pre-check results.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
