import { Database, ExternalLink, ShieldExclamationPoint } from 'lucide-react'
import type { EcqmMeta } from '../core/types'
import { DISCLAIMER } from '../lib/constants'
import { fmtDateTime } from '../lib/format'

interface DataFooterProps {
  meta: EcqmMeta
}

export function DataFooter({ meta }: DataFooterProps) {
  const repoUrl = meta.sourceRepo
  const commitUrl = meta.commitSha ? `${meta.sourceRepo}/commit/${meta.commitSha}` : null
  const files: Array<{ label: string; path: string | null }> = [
    { label: `PY ${meta.measureYear} measures`, path: meta.sourceFiles.measures },
    { label: `${String(meta.benchmarkYear)} benchmarks`, path: meta.sourceFiles.benchmarks },
    { label: `PY ${meta.comparisonYear} measures`, path: meta.sourceFiles.comparisonMeasures },
    { label: `PY ${meta.comparisonYear} benchmarks`, path: meta.sourceFiles.comparisonBenchmarks },
    { label: `PY ${meta.nextMeasureYear} measures`, path: meta.sourceFiles.nextMeasures },
    { label: `PY ${meta.nextMeasureYear} benchmarks`, path: meta.sourceFiles.nextBenchmarks },
  ]

  return (
    <footer className="card mt-2 overflow-hidden" aria-labelledby="data-footer-heading">
      <div className="border-b border-ink-200/80 bg-ink-50/70 px-5 py-4 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="eyebrow flex items-center gap-1.5">
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              Data provenance &amp; limits
            </p>
            <h2 id="data-footer-heading" className="mt-1 text-[16px] font-semibold tracking-[-0.012em] text-ink-950">
              Real CMS public data, fetched at sync time
            </h2>
          </div>
          <a
            href={repoUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-ink-800 transition-colors hover:border-care-400 hover:text-care-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-care-500"
          >
            CMSgov/qpp-measures-data
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>

      <div className="grid gap-5 px-5 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div>
          <dl className="grid grid-cols-2 gap-2.5">
            <div className="stat-tile">
              <dt className="stat-label">Performance year</dt>
              <dd className="stat-value">{meta.measureYear}</dd>
              <dd className="stat-note">threshold {meta.performanceThreshold.toFixed(1)}</dd>
            </div>
            <div className="stat-tile">
              <dt className="stat-label">Benchmark year</dt>
              <dd className="stat-value">{String(meta.benchmarkYear)}</dd>
              <dd className="stat-note">CMS EHR benchmarks</dd>
            </div>
            <div className="stat-tile">
              <dt className="stat-label">Data completeness</dt>
              <dd className="stat-value">{meta.dataCompletenessThreshold}%</dd>
              <dd className="stat-note">CMS minimum</dd>
            </div>
            <div className="stat-tile">
              <dt className="stat-label">Case minimum</dt>
              <dd className="stat-value">{meta.caseMinimum}</dd>
              <dd className="stat-note">eligible patients</dd>
            </div>
          </dl>

          <dl className="mt-3.5 space-y-2 text-[12px] leading-relaxed">
            <div className="flex flex-wrap gap-x-2">
              <dt className="font-semibold text-ink-800">Repository:</dt>
              <dd className="break-all text-ink-600">{meta.sourceRepo}</dd>
            </div>
            <div className="flex flex-wrap gap-x-2">
              <dt className="font-semibold text-ink-800">Branch / commit:</dt>
              <dd className="font-mono text-[11.5px] text-ink-600">
                {meta.branch}
                {meta.commitSha ? (
                  <>
                    {' @ '}
                    {commitUrl ? (
                      <a
                        href={commitUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="underline decoration-ink-300 underline-offset-2 hover:text-care-800"
                      >
                        {meta.commitSha.slice(0, 12)}
                      </a>
                    ) : (
                      meta.commitSha.slice(0, 12)
                    )}
                  </>
                ) : (
                  ' (commit unknown)'
                )}
              </dd>
            </div>
            <div className="flex flex-wrap gap-x-2">
              <dt className="font-semibold text-ink-800">Snapshot fetched:</dt>
              <dd className="text-ink-600">{fmtDateTime(meta.fetchedAt)}</dd>
            </div>
            <div className="flex flex-wrap gap-x-2">
              <dt className="font-semibold text-ink-800">Benchmark collection:</dt>
              <dd className="text-ink-600">
                {meta.collectionType} · {meta.benchmarkFormat} · data year {String(meta.benchmarkYear)}
              </dd>
            </div>
          </dl>

          <p className="mt-3.5 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-[11.5px] leading-relaxed text-amber-950">
            <ShieldExclamationPoint className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>{DISCLAIMER} Your XML is read with the browser's DOMParser and is never uploaded or stored.</span>
          </p>
        </div>

        <div>
          <h3 className="section-label">Source files in the snapshot</h3>
          <ul className="mt-2.5 grid gap-1.5">
            {files.map((file) => (
              <li
                key={file.label}
                className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-lg border border-ink-200/80 bg-ink-50/50 px-3 py-1.5"
              >
                <span className="text-[11.5px] font-semibold text-ink-700">{file.label}</span>
                {file.path ? (
                  <code className="font-mono text-[10.5px] text-ink-600">{file.path}</code>
                ) : (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-amber-900">
                    not in repository
                  </span>
                )}
              </li>
            ))}
          </ul>

          <h3 className="section-label mt-4">Snapshot notes</h3>
          <ul className="mt-2 space-y-1.5">
            {meta.notes.map((note, index) => (
              <li key={index} className="flex items-start gap-2 text-[11.5px] leading-relaxed text-ink-600">
                <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-ink-400" aria-hidden="true" />
                <span>{note}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  )
}
