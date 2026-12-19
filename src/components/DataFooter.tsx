import { useState } from 'react'
import { ChevronRight, Database, ExternalLink } from 'lucide-react'
import type { EcqmMeta } from '../core/types'
import { DISCLAIMER } from '../lib/constants'
import { fmtDateTime } from '../lib/format'

interface DataFooterProps {
  meta: EcqmMeta
}

export function DataFooter({ meta }: DataFooterProps) {
  const [open, setOpen] = useState(false)
  const repoUrl = meta.sourceRepo
  const commitUrl = meta.commitSha ? `${meta.sourceRepo}/commit/${meta.commitSha}` : null
  const shortSha = meta.commitSha ? meta.commitSha.slice(0, 7) : 'unknown'

  const files: Array<{ label: string; path: string | null }> = [
    { label: `PY ${meta.measureYear} measures`, path: meta.sourceFiles.measures },
    { label: `${String(meta.benchmarkYear)} benchmarks`, path: meta.sourceFiles.benchmarks },
    { label: `PY ${meta.comparisonYear} measures`, path: meta.sourceFiles.comparisonMeasures },
    { label: `PY ${meta.comparisonYear} benchmarks`, path: meta.sourceFiles.comparisonBenchmarks },
    { label: `PY ${meta.nextMeasureYear} measures`, path: meta.sourceFiles.nextMeasures },
    { label: `PY ${meta.nextMeasureYear} benchmarks`, path: meta.sourceFiles.nextBenchmarks },
  ]

  return (
    <footer className="mt-6 border-t border-ink-200 pt-3 pb-6" aria-label="CMS data provenance">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg px-1 py-1 text-[11.5px] text-ink-500">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5 font-semibold text-ink-700">
            <Database className="h-3.5 w-3.5 text-ink-400" aria-hidden="true" />
            CMS Data
          </span>
          <a
            href={repoUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1 font-mono text-[11px] text-clinical-700 underline decoration-clinical-200 underline-offset-2 hover:text-clinical-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 focus-visible:rounded"
          >
            CMSgov/qpp-measures-data
            <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
          </a>
          <span className="text-ink-300" aria-hidden="true">·</span>
          <span className="font-mono text-[11px]">
            {meta.branch}@
            {commitUrl ? (
              <a
                href={commitUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="underline decoration-ink-300 underline-offset-2 hover:text-ink-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 focus-visible:rounded"
              >
                {shortSha}
              </a>
            ) : (
              shortSha
            )}
          </span>
          <span className="text-ink-300" aria-hidden="true">·</span>
          <span className="tabular-nums">
            PY {meta.measureYear} / {String(meta.benchmarkYear)} benchmarks · ≥{meta.dataCompletenessThreshold}% completeness · {meta.caseMinimum}-patient min
          </span>
          <span className="text-ink-300" aria-hidden="true">·</span>
          <span className="tabular-nums">Fetched {fmtDateTime(meta.fetchedAt)}</span>
        </div>

        <button
          type="button"
          aria-expanded={open}
          aria-controls="provenance-details"
          onClick={() => setOpen((prev) => !prev)}
          className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1 py-0.5 text-[11px] font-medium text-ink-500 transition-colors hover:text-ink-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
        >
          <ChevronRight
            className={`details-chevron h-3.5 w-3.5 ${open ? 'rotate-90' : ''}`}
            aria-hidden="true"
          />
          Provenance details
        </button>
      </div>

      {open ? (
        <div
          id="provenance-details"
          className="mt-2.5 grid gap-4 rounded-xl border border-ink-200 bg-white p-4 shadow-card lg:grid-cols-2"
        >
          <div>
            <p className="section-label">Source files &amp; format</p>
            <p className="mt-1 text-[11px] text-ink-500">
              {meta.sourceRepo} · {meta.collectionType} · {meta.benchmarkFormat} · threshold{' '}
              {meta.performanceThreshold.toFixed(1)} · commit {meta.commitSha ?? 'unknown'}
            </p>
            <ul className="mt-2.5 space-y-1">
              {files.map((file) => (
                <li
                  key={file.label}
                  className="flex flex-wrap items-baseline justify-between gap-2 rounded-md border border-ink-100 bg-ink-50/60 px-2.5 py-1 text-[11px]"
                >
                  <span className="font-medium text-ink-700">{file.label}</span>
                  {file.path ? (
                    <code className="font-mono text-[10.5px] text-ink-600">{file.path}</code>
                  ) : (
                    <span className="rounded bg-amber-100 px-1.5 py-px text-[10px] font-semibold text-amber-800">
                      not in repository
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="section-label">Snapshot notes</p>
            <ul className="mt-2 space-y-1.5">
              {meta.notes.map((note, index) => (
                <li
                  key={index}
                  className="flex items-start gap-2 text-[11px] leading-relaxed text-ink-600"
                >
                  <span
                    className="mt-[6px] h-1 w-1 shrink-0 rounded-full bg-ink-400"
                    aria-hidden="true"
                  />
                  <span>{note}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 rounded-lg border border-ink-200 bg-ink-50 px-2.5 py-2 text-[11px] text-ink-600">
              {DISCLAIMER} XML is parsed via browser DOMParser and never uploaded or stored.
            </p>
          </div>
        </div>
      ) : null}
    </footer>
  )
}
