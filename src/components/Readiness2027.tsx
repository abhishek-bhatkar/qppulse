import {
  CalendarClock,
  ChevronRight,
  CircleCheck,
  CircleQuestionMark,
  CircleX,
  Database,
  GitCompareArrows,
  Info,
  TriangleExclamationPoint,
} from 'lucide-react'
import type {
  EcqmData,
  ParsedQrda,
  ReadinessFlag,
  ReadinessReport,
  SampleMeasureReadiness,
} from '../core/types'

interface Readiness2027Props {
  report: ReadinessReport
  data: EcqmData
  parsed: ParsedQrda
}

function FlagCard({ flag, muted = false }: { flag: ReadinessFlag; muted?: boolean }) {
  const tone = muted
    ? 'border-ink-200 bg-white/80'
    : flag.severity === 'fail'
      ? 'border-alert-200 bg-alert-50/60'
      : flag.severity === 'warn'
        ? 'border-amber-200 bg-amber-50/55'
        : flag.severity === 'pass'
          ? 'border-care-200 bg-care-50/55'
          : 'border-ink-200 bg-ink-50/60'

  const iconTone = muted
    ? 'text-ink-400'
    : flag.severity === 'fail'
      ? 'text-alert-600'
      : flag.severity === 'warn'
        ? 'text-amber-600'
        : flag.severity === 'pass'
          ? 'text-care-600'
          : 'text-ink-500'

  return (
    <li className={`rounded-lg border px-3.5 py-2.5 ${tone}`}>
      <div className="flex items-start gap-2.5">
        <span className={`mt-0.5 shrink-0 ${iconTone}`}>
          {flag.severity === 'fail' && !muted ? (
            <CircleX className="h-4 w-4" aria-hidden="true" />
          ) : flag.severity === 'warn' && !muted ? (
            <TriangleExclamationPoint className="h-4 w-4" aria-hidden="true" />
          ) : flag.severity === 'pass' && !muted ? (
            <CircleCheck className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Info className="h-4 w-4" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h4 className={`text-[12.5px] font-semibold leading-snug ${muted ? 'text-ink-700' : 'text-ink-900'}`}>
              {flag.title}
            </h4>
            <span className="badge border-ink-200 bg-white font-mono text-[10px] text-ink-500">
              {flag.code}
            </span>
          </div>
          <p className={`mt-1 text-[11.5px] leading-relaxed ${muted ? 'text-ink-600' : 'text-ink-600'}`}>
            {flag.detail}
          </p>
        </div>
      </div>
    </li>
  )
}

function sampleStatusBadge(item: SampleMeasureReadiness, nextYear: number) {
  if (item.status === 'present-in-next') {
    return <span className="badge border-care-200 bg-care-50 text-care-800">Present in {nextYear}</span>
  }
  if (item.status === 'removed-in-next') {
    return <span className="badge border-amber-300 bg-amber-100 text-amber-900">Absent in {nextYear}</span>
  }
  return <span className="badge border-ink-200 bg-ink-100 text-ink-600">No {nextYear} metadata</span>
}

export function Readiness2027({ report, data, parsed }: Readiness2027Props) {
  const diff = data.yearDiff
  const meta = data._meta
  const cmsFlags = report.flags.filter((f) => f.source === 'cms-data')
  const policyFlags = report.flags.filter((f) => f.source === 'policy-reminder')
  const presentInSample = report.sampleImpact.filter((s) => s.status === 'present-in-next').length
  const removedEcqms = diff.removedInNext.filter((m) => m.isEcqm)
  const addedCore = diff.addedInNext.filter((m) => m.isCoreMeasure)

  if (!report.hasNextYearData) {
    return (
      <section className="card p-5" aria-labelledby="readiness-empty-heading">
        <p className="eyebrow">Year-over-year readiness</p>
        <h2 id="readiness-empty-heading" className="mt-1 text-[18px] font-bold text-ink-900">
          No {report.nextYear} CMS measures file was available at sync time
        </h2>
        <p className="mt-1.5 max-w-[78ch] text-[12.5px] leading-relaxed text-ink-600">
          {report.summary} Re-run{' '}
          <code className="rounded bg-ink-100 px-1.5 py-0.5 font-mono text-[11.5px]">
            npm run sync:cms
          </code>{' '}
          when CMS publishes the next performance year.
        </p>
      </section>
    )
  }

  return (
    <div className="space-y-5">
      {/* Zone 1: Observed CMS Data Diff */}
      <section aria-labelledby="zone-observed-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-200 pb-2.5">
          <div>
            <p className="eyebrow flex items-center gap-1.5 text-clinical-700">
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              Observed CMS {report.measureYear} → {report.nextYear} Data Diff
            </p>
            <h2
              id="zone-observed-heading"
              className="mt-0.5 text-[18px] font-bold tracking-[-0.02em] text-ink-900"
            >
              Facts computed from CMSgov/qpp-measures-data
            </h2>
          </div>
          <span className="pill-clinical font-mono">
            {report.sampleImpact.length} file measure(s) checked
          </span>
        </div>

        <div className="card p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink-700">
              <CalendarClock className="h-4 w-4 shrink-0 text-clinical-600" aria-hidden="true" />
              {report.summary}
            </p>
            <span className="meta-pill font-mono text-[10.5px]" title={parsed.rootLocalName ?? undefined}>
              matched by measureId
            </span>
          </div>

          <div className="mt-3.5 grid grid-cols-2 gap-2 lg:grid-cols-4">
            <div className="stat-tile">
              <span className="stat-label">{report.nextYear} quality measures</span>
              <span className="stat-value">{report.counts.quality2027.toLocaleString('en-US')}</span>
              <span className="stat-note tabular-nums">
                {report.measureYear}: {report.counts.quality2026} · {diff.comparisonYear}: {report.counts.quality2025}
              </span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">{report.nextYear} core measures</span>
              <span className="stat-value text-care-700">{report.counts.coreMeasures2027}</span>
              <span className="stat-note">isCoreMeasure = true</span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">In file · present in {report.nextYear}</span>
              <span className="stat-value">
                {presentInSample}
                <span className="text-[13px] font-medium text-ink-400">
                  {' '}
                  / {report.sampleImpact.length}
                </span>
              </span>
              <span className="stat-note tabular-nums">
                {report.removedInSample.length} absent · {report.coreMeasuresInSample.length} core
              </span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">{report.nextYear} benchmarks</span>
              <span
                className={`stat-value ${report.hasNextYearBenchmarks ? 'text-care-700' : 'text-amber-700'}`}
              >
                {report.hasNextYearBenchmarks ? 'Available' : 'Unavailable'}
              </span>
              <span className="stat-note">
                {report.hasNextYearBenchmarks
                  ? 'Next-year benchmark file present'
                  : `Using ${String(meta.benchmarkYear)} benchmarks`}
              </span>
            </div>
          </div>

          {report.removedInSample.length > 0 ? (
            <div className="mt-3.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5">
              <p className="text-[12px] font-semibold text-amber-900">
                {report.removedInSample.length} measure{report.removedInSample.length === 1 ? '' : 's'} in this file absent from{' '}
                <code className="rounded bg-white/80 px-1 font-mono text-[11px]">
                  {meta.sourceFiles.nextMeasures}
                </code>
              </p>
              <ul className="mt-1 space-y-0.5 pl-5 text-[11.5px] leading-relaxed text-amber-900">
                {report.removedInSample.map((item) => (
                  <li key={item.scoreKey} className="list-disc">
                    <span className="font-mono font-semibold">{item.measureId}</span>{' '}
                    {item.cmsId ? `(${item.cmsId}) ` : ''}
                    {item.title} — file-presence finding only, not an official CMS sunset ruling.
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        {/* Per-measure mapping table */}
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-200/80 px-4 py-3 sm:px-5">
            <div>
              <h3 className="text-[14.5px] font-semibold text-ink-900">
                This file vs {report.nextYear} CMS catalog
              </h3>
              <p className="text-[11.5px] text-ink-500">
                {report.counts.ecqmWithUuid2027} eMeasureUuid values published in {report.nextYear}; matched via CMS measureId.
              </p>
            </div>
          </div>

          {report.sampleImpact.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <CircleQuestionMark className="mx-auto h-5 w-5 text-ink-400" aria-hidden="true" />
              <p className="mt-2 text-[12.5px] font-semibold text-ink-800">
                No eCQM measures were parsed from this file.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full border-collapse text-left text-[12px]">
                <thead className="bg-ink-50 text-[10.5px] uppercase tracking-[0.07em] text-ink-500">
                  <tr>
                    <th scope="col" className="px-4 py-2 font-semibold">
                      Measure
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      {report.measureYear} CMS ID
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      {report.nextYear} CMS ID
                    </th>
                    <th scope="col" className="px-3 py-2 font-semibold">
                      {report.nextYear} Core
                    </th>
                    <th scope="col" className="px-4 py-2 font-semibold">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {report.sampleImpact.map((item) => (
                    <tr key={item.scoreKey} className="align-top hover:bg-ink-50/50">
                      <td className="max-w-[400px] px-4 py-2.5">
                        <p className="font-semibold leading-snug text-ink-900">{item.title}</p>
                        <p className="mt-0.5 font-mono text-[10.5px] text-ink-500">
                          {item.measureId ? `Measure ${item.measureId}` : item.scoreKey.split('#')[0]}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11.5px] text-ink-600">
                        {item.cmsId ?? '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11.5px] text-ink-900">
                        {item.nextCmsId ?? '—'}
                        {item.cmsIdChanged ? (
                          <span className="ml-1.5 rounded bg-clinical-100 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-clinical-700">
                            updated
                          </span>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        {item.nextIsCoreMeasure === true ? (
                          <span className="badge border-care-200 bg-care-50 text-care-800">Core</span>
                        ) : item.nextIsCoreMeasure === false ? (
                          <span className="badge border-ink-200 bg-white text-ink-500">Not core</span>
                        ) : (
                          <span className="text-ink-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-col items-start gap-1">
                          {sampleStatusBadge(item, report.nextYear)}
                          {item.status === 'present-in-next' &&
                          item.cmsIdChanged &&
                          item.cmsId &&
                          item.nextCmsId ? (
                            <span className="font-mono text-[10.5px] text-ink-500">
                              {item.cmsId} → {item.nextCmsId}
                            </span>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Computed snapshot facts + full catalog delta */}
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="card p-4 sm:p-5">
            <h3 className="text-[14.5px] font-semibold text-ink-900">
              Observed snapshot findings
            </h3>
            <p className="mt-0.5 text-[11.5px] text-ink-500">
              Derived strictly by comparing the fetched CMS JSON files.
            </p>
            <ul className="mt-3 space-y-2">
              {cmsFlags.map((flag) => (
                <FlagCard key={flag.code} flag={flag} />
              ))}
            </ul>
          </div>

          <div className="card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-[14.5px] font-semibold text-ink-900">
                <GitCompareArrows className="h-4 w-4 text-clinical-600" aria-hidden="true" />
                {diff.fromYear} → {diff.toYear} catalog delta
              </h3>
              <span className="meta-pill font-mono text-[10.5px]">measures-data.json</span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="stat-tile">
                <span className="stat-label">Removed</span>
                <span className="stat-value text-amber-700">{diff.removedInNext.length}</span>
                <span className="stat-note">
                  {removedEcqms.length} eCQM{removedEcqms.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="stat-tile">
                <span className="stat-label">Added</span>
                <span className="stat-value text-care-700">{diff.addedInNext.length}</span>
                <span className="stat-note">{addedCore.length} core</span>
              </div>
              <div className="stat-tile">
                <span className="stat-label">CMS ID updates</span>
                <span className="stat-value">{diff.cmsIdChangedInNext.length}</span>
                <span className="stat-note">version bumped</span>
              </div>
              <div className="stat-tile">
                <span className="stat-label">eMeasureUuid count</span>
                <span
                  className={`stat-value ${report.counts.ecqmWithUuid2027 === 0 ? 'text-amber-700' : ''}`}
                >
                  {report.counts.ecqmWithUuid2027}
                </span>
                <span className="stat-note truncate" title={diff.ecqmUuidFieldDroppedInNext.detail}>
                  in {diff.toYear} JSON
                </span>
              </div>
            </div>

            <div className="mt-3 space-y-2">
              <details className="rounded-lg border border-ink-200 bg-ink-50/50 px-3 py-2">
                <summary className="flex cursor-pointer items-center justify-between text-[12px] font-semibold text-ink-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500">
                  <span className="inline-flex items-center gap-1.5">
                    <ChevronRight className="details-chevron h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                    Removed in {diff.toYear} ({diff.removedInNext.length})
                  </span>
                  <span className="font-mono text-[10.5px] font-medium text-ink-500">toggle</span>
                </summary>
                <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto pr-1 text-[11px] text-ink-600">
                  {diff.removedInNext.map((m) => (
                    <li key={m.measureId} className="flex items-baseline gap-2">
                      <span className="w-10 shrink-0 font-mono font-semibold text-ink-800">
                        {m.measureId}
                      </span>
                      <span className="truncate" title={m.title}>
                        {m.title}
                      </span>
                      {m.isEcqm ? (
                        <span className="ml-auto shrink-0 rounded bg-amber-100 px-1 text-[9.5px] font-bold uppercase text-amber-800">
                          eCQM
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </details>

              <details className="rounded-lg border border-ink-200 bg-ink-50/50 px-3 py-2">
                <summary className="flex cursor-pointer items-center justify-between text-[12px] font-semibold text-ink-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500">
                  <span className="inline-flex items-center gap-1.5">
                    <ChevronRight className="details-chevron h-3.5 w-3.5 text-care-600" aria-hidden="true" />
                    Added in {diff.toYear} ({diff.addedInNext.length})
                  </span>
                  <span className="font-mono text-[10.5px] font-medium text-ink-500">toggle</span>
                </summary>
                <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto pr-1 text-[11px] text-ink-600">
                  {diff.addedInNext.map((m) => (
                    <li key={m.measureId} className="flex items-baseline gap-2">
                      <span className="w-10 shrink-0 font-mono font-semibold text-ink-800">
                        {m.measureId}
                      </span>
                      <span className="truncate" title={m.title}>
                        {m.title}
                      </span>
                      {m.isCoreMeasure ? (
                        <span className="ml-auto shrink-0 rounded bg-care-100 px-1 text-[9.5px] font-bold uppercase text-care-800">
                          Core
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          </div>
        </div>
      </section>

      {/* Zone 2: General Policy Reminders (visually distinct muted style) */}
      <section
        aria-labelledby="zone-policy-heading"
        className="rounded-xl border border-dashed border-ink-300 bg-ink-100/65 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="eyebrow flex items-center gap-1.5 text-ink-500">
              <Info className="h-3.5 w-3.5" aria-hidden="true" />
              General {report.nextYear} CMS Policy Reminders
            </p>
            <h2
              id="zone-policy-heading"
              className="mt-0.5 text-[15.5px] font-semibold text-ink-700"
            >
              Background rulemaking context to verify separately
            </h2>
          </div>
          <span className="rounded-full border border-ink-300 bg-white/80 px-2.5 py-0.5 text-[10.5px] font-semibold text-ink-600">
            Not computed from fetched data
          </span>
        </div>
        <p className="mt-1 max-w-[82ch] text-[11.5px] text-ink-600">
          These notes are general reminders rather than snapshot facts. Verify against the current CMS Final Rule before updating clinical workflows.
        </p>
        <ul className="mt-3 grid gap-2 md:grid-cols-2">
          {policyFlags.map((flag) => (
            <FlagCard key={flag.code} flag={flag} muted />
          ))}
        </ul>
      </section>
    </div>
  )
}
