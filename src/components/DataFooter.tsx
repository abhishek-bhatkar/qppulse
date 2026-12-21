import { ChevronRight, Database, ExternalLink } from 'lucide-react'
import type { EcqmMeta } from '../core/types'
import { DISCLAIMER } from '../lib/constants'
import { humanizeDataNote } from '../lib/copy'
import { fmtDateTime } from '../lib/format'

interface DataFooterProps {
  meta: EcqmMeta
}

export function DataFooter({ meta }: DataFooterProps) {
  const repoUrl = meta.sourceRepo
  const commitUrl = meta.commitSha ? `${meta.sourceRepo}/commit/${meta.commitSha}` : null
  const shortSha = meta.commitSha ? meta.commitSha.slice(0, 7) : 'unknown'

  const benchmarkYears = Array.isArray(meta.benchmarkYear)
    ? meta.benchmarkYear.join(', ')
    : String(meta.benchmarkYear)

  const files: Array<{ label: string; path: string | null }> = [
    { label: `${meta.measureYear} measures`, path: meta.sourceFiles.measures },
    { label: `${meta.measureYear} benchmark file (${benchmarkYears} data)`, path: meta.sourceFiles.benchmarks },
    { label: `${meta.comparisonYear} measures`, path: meta.sourceFiles.comparisonMeasures },
    { label: `${meta.comparisonYear} benchmarks`, path: meta.sourceFiles.comparisonBenchmarks },
    { label: `${meta.nextMeasureYear} measures`, path: meta.sourceFiles.nextMeasures },
    { label: `${meta.nextMeasureYear} benchmarks`, path: meta.sourceFiles.nextBenchmarks },
  ]

  return (
    <footer className="no-print mt-8 border-t border-rule pb-8 pt-4" aria-label="Data details and disclaimer">
      <details className="group">
        <summary className="flex min-h-6 cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1.5 rounded-md text-[11.5px] text-ink-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink-700">
              <Database className="h-3.5 w-3.5 text-ink-500" aria-hidden="true" />
              CMS {meta.measureYear} eCQM benchmarks
            </span>
            <span className="hidden text-ink-300 sm:inline" aria-hidden="true">
              ·
            </span>
            <span>Parsed in your browser</span>
          </span>
          <span className="inline-flex items-center gap-1 font-medium text-ink-600 transition-colors group-hover:text-ink-900">
            <ChevronRight className="details-chevron h-3.5 w-3.5" aria-hidden="true" />
            Data details
          </span>
        </summary>

        <div className="mt-3 grid gap-6 rounded-xl border border-rule bg-white p-4 sm:p-5 lg:grid-cols-2">
          <div className="min-w-0">
            <p className="section-label">Where this data comes from</p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-ink-600">
              Public CMS data from{' '}
              <a
                href={repoUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 font-mono text-[11px] text-clinical-700 underline decoration-clinical-200 underline-offset-2 hover:text-clinical-800 focus:outline-none focus-visible:rounded focus-visible:ring-2 focus-visible:ring-clinical-500"
              >
                CMSgov/qpp-measures-data
                <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
              </a>
              . Branch {meta.branch}, commit{' '}
              {commitUrl ? (
                <a
                  href={commitUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="font-mono text-[11px] underline decoration-ink-300 underline-offset-2 hover:text-ink-900 focus:outline-none focus-visible:rounded focus-visible:ring-2 focus-visible:ring-clinical-500"
                >
                  {shortSha}
                </a>
              ) : (
                shortSha
              )}
              , fetched {fmtDateTime(meta.fetchedAt)}.
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-500">
              EHR benchmarks only · {meta.dataCompletenessThreshold}% completeness minimum ·{' '}
              {meta.caseMinimum}-patient minimum · {meta.performanceThreshold.toFixed(1)} score
              threshold
            </p>
            <ul className="mt-3 divide-y divide-rule-soft border-y border-rule">
              {files.map((file) => (
                <li
                  key={file.label}
                  className="flex flex-wrap items-baseline justify-between gap-2 py-1.5 text-[11px]"
                >
                  <span className="font-medium text-ink-700">{file.label}</span>
                  {file.path ? (
                    <code className="font-mono text-[11px] text-ink-600">{file.path}</code>
                  ) : (
                    <span className="rounded bg-amber-100 px-1.5 py-px text-[11px] font-semibold text-amber-800">
                      Absent from snapshot
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="min-w-0">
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
                  <span>{humanizeDataNote(note)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 rounded-lg bg-ink-50 px-3 py-2 text-[11px] leading-relaxed text-ink-600">
              {DISCLAIMER} XML is parsed in your browser and never uploaded or stored.
            </p>
          </div>
        </div>
      </details>
    </footer>
  )
}
