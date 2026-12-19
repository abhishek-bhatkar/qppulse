import {
  CalendarClock,
  ChevronRight,
  CircleCheck,
  CircleQuestionMark,
  CircleX,
  GitCompareArrows,
  Info,
  TriangleExclamationPoint,
} from 'lucide-react'
import type {
  EcqmData,
  ReadinessFlag,
  ReadinessReport,
  SampleMeasureReadiness,
} from '../core/types'
import { friendlyReadinessSummary, humanizeReadinessFlag } from '../lib/copy'

interface Readiness2027Props {
  report: ReadinessReport
  data: EcqmData
}

function FlagCard({ flag, muted = false }: { flag: ReadinessFlag; muted?: boolean }) {
  const display = humanizeReadinessFlag(flag)
  const tone = muted
    ? ''
    : display.severity === 'fail'
      ? 'bg-alert-50/70'
      : display.severity === 'warn'
        ? 'bg-amber-50/65'
        : display.severity === 'pass'
          ? 'bg-care-50/65'
          : 'bg-ink-50/70'

  const iconTone = muted
    ? 'text-ink-500'
    : display.severity === 'fail'
      ? 'text-alert-600'
      : display.severity === 'warn'
        ? 'text-amber-600'
        : display.severity === 'pass'
          ? 'text-care-600'
          : 'text-ink-500'

  return (
    <li
      className={
        muted
          ? `py-2.5 first:pt-0 last:pb-0`
          : `rounded-lg px-3.5 py-3 ${tone}`
      }
    >
      <div className="flex items-start gap-2.5">
        <span className={`mt-0.5 shrink-0 ${iconTone}`}>
          {display.severity === 'fail' && !muted ? (
            <CircleX className="h-4 w-4" aria-hidden="true" />
          ) : display.severity === 'warn' && !muted ? (
            <TriangleExclamationPoint className="h-4 w-4" aria-hidden="true" />
          ) : display.severity === 'pass' && !muted ? (
            <CircleCheck className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Info className="h-4 w-4" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0">
          <h4
            className={`text-[12.5px] font-semibold leading-snug ${muted ? 'text-ink-700' : 'text-ink-900'}`}
            title={display.code}
          >
            {display.title}
          </h4>
          <p className="mt-1 text-[11.5px] leading-relaxed text-ink-600">{display.detail}</p>
        </div>
      </div>
    </li>
  )
}

function sampleStatusBadge(item: SampleMeasureReadiness, nextYear: number) {
  if (item.status === 'present-in-next') {
    return <span className="badge border-care-200 bg-care-50 text-care-800">In {nextYear} list</span>
  }
  if (item.status === 'removed-in-next') {
    return (
      <span className="badge border-amber-200 bg-amber-50 text-amber-900">Not listed in {nextYear}</span>
    )
  }
  return <span className="badge border-rule bg-ink-50 text-ink-600">No {nextYear} data</span>
}

export function Readiness2027({ report, data }: Readiness2027Props) {
  const diff = data.yearDiff
  const cmsFlags = report.flags.filter((f) => f.source === 'cms-data')
  const policyFlags = report.flags.filter((f) => f.source === 'policy-reminder')
  const presentInSample = report.sampleImpact.filter((s) => s.status === 'present-in-next').length
  const removedEcqms = diff.removedInNext.filter((m) => m.isEcqm)
  const addedCore = diff.addedInNext.filter((m) => m.isCoreMeasure)

  if (!report.hasNextYearData) {
    return (
      <section className="card min-w-0 p-5 sm:p-6" aria-labelledby="readiness-empty-heading">
        <h2
          id="readiness-empty-heading"
          className="text-pretty font-display text-[24px] font-medium leading-[1.12] tracking-[-0.02em] text-ink-900 sm:text-[28px]"
        >
          No {report.nextYear} CMS measure list yet
        </h2>
        <p className="mt-2 max-w-[78ch] text-[12.5px] leading-relaxed text-ink-600">
          The CMS {report.nextYear} measure list is not available in this snapshot. Check back after CMS publishes the {report.nextYear} quality measures. General policy notes are still shown below.
        </p>
      </section>
    )
  }

  return (
    <div className="space-y-6">
      {/* Zone 1: Published CMS data */}
      <section aria-labelledby="zone-observed-heading" className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-rule pb-3">
          <div className="min-w-0">
            <h2
              id="zone-observed-heading"
              className="flex flex-wrap items-center gap-2 text-pretty font-display text-[26px] font-medium leading-[1.1] tracking-[-0.02em] text-ink-900 sm:text-[30px]"
            >
              <CalendarClock className="h-5 w-5 shrink-0 text-clinical-700" aria-hidden="true" />
              What changes in {report.nextYear}
            </h2>
            <p className="mt-1 text-[12px] text-ink-600">
              Based on published CMS {report.nextYear} measure lists.
            </p>
          </div>
          <span className="pill-clinical font-mono">
            {report.sampleImpact.length} measure{report.sampleImpact.length === 1 ? '' : 's'} checked
          </span>
        </div>

        <div className="card min-w-0 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="flex items-start gap-1.5 text-[12.5px] font-medium leading-relaxed text-ink-700">
              <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-clinical-700" aria-hidden="true" />
              {friendlyReadinessSummary(report)}
            </p>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1 border-y border-rule sm:gap-x-6 lg:grid-cols-4 lg:gap-x-0 lg:divide-x lg:divide-rule">
            <div className="min-w-0 py-3.5 lg:px-4 lg:first:pl-0">
              <span className="stat-label block">{report.nextYear} measures</span>
              <span className="stat-value mt-1 block">
                {report.counts.quality2027.toLocaleString('en-US')}
              </span>
              <span className="stat-note mt-1.5 block tabular-nums">
                {report.measureYear}: {report.counts.quality2026} · {diff.comparisonYear}: {report.counts.quality2025}
              </span>
            </div>
            <div className="min-w-0 py-3.5 lg:px-4">
              <span className="stat-label block">Core measures</span>
              <span className="stat-value mt-1 block text-care-700">{report.counts.coreMeasures2027}</span>
              <span className="stat-note mt-1.5 block">Marked core for {report.nextYear}</span>
            </div>
            <div className="min-w-0 py-3.5 lg:px-4">
              <span className="stat-label block">In this file</span>
              <span className="stat-value mt-1 block">
                {presentInSample}
                <span className="text-[13px] font-medium text-ink-500">
                  {' '}
                  / {report.sampleImpact.length}
                </span>
              </span>
              <span className="stat-note mt-1.5 block tabular-nums">
                {report.removedInSample.length} not listed · {report.coreMeasuresInSample.length} core
              </span>
            </div>
            <div className="min-w-0 py-3.5 lg:px-4 lg:last:pr-0">
              <span className="stat-label block">{report.nextYear} benchmarks</span>
              <span
                className={`stat-value mt-1 block ${report.hasNextYearBenchmarks ? 'text-care-700' : 'text-amber-700'}`}
              >
                {report.hasNextYearBenchmarks ? 'Available' : 'Not published yet'}
              </span>
              <span className="stat-note mt-1.5 block">
                {report.hasNextYearBenchmarks
                  ? 'Next-year benchmark file present'
                  : `Using ${report.measureYear} PY benchmarks`}
              </span>
            </div>
          </div>

          {report.removedInSample.length > 0 ? (
            <div className="mt-4 rounded-lg bg-amber-50 px-3.5 py-3">
              <p className="text-[12px] font-semibold text-amber-900">
                {report.removedInSample.length} measure{report.removedInSample.length === 1 ? '' : 's'} in this file{' '}
                {report.removedInSample.length === 1 ? 'is' : 'are'} not in the {report.nextYear} CMS measure list
              </p>
              <ul className="mt-1 space-y-0.5 pl-5 text-[11.5px] leading-relaxed text-amber-900">
                {report.removedInSample.map((item) => (
                  <li key={item.scoreKey} className="list-disc">
                    <span className="font-mono font-semibold">{item.measureId}</span>{' '}
                    {item.cmsId ? `(${item.cmsId}) ` : ''}
                    {item.title} — file comparison only, not an official CMS removal notice.
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        {/* Per-measure mapping table */}
        <div className="card min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-4 py-3.5 sm:px-5">
            <div>
              <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-ink-900">
                This file vs {report.nextYear} CMS list
              </h3>
              <p className="mt-0.5 text-[11.5px] text-ink-600">
                How each measure in this file maps to the {report.nextYear} CMS list.
              </p>
            </div>
          </div>

          {report.sampleImpact.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <CircleQuestionMark className="mx-auto h-5 w-5 text-ink-500" aria-hidden="true" />
              <p className="mt-2 text-[12.5px] font-semibold text-ink-800">
                No measures were read from this file.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full border-collapse text-left text-[12px]">
                <thead className="bg-ink-50 text-[10.5px] uppercase tracking-[0.06em] text-ink-600">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Measure
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-semibold">
                      {report.measureYear} ID
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-semibold">
                      {report.nextYear} ID
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-semibold">
                      Core
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule-soft">
                  {report.sampleImpact.map((item) => (
                    <tr key={item.scoreKey} className="align-top hover:bg-ink-50/60">
                      <td className="max-w-[400px] px-4 py-3">
                        <p className="font-semibold leading-snug text-ink-900">{item.title}</p>
                        <p className="mt-0.5 font-mono text-[10.5px] text-ink-600">
                          {item.measureId ? `Measure ${item.measureId}` : item.scoreKey.split('#')[0]}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono text-[11.5px] text-ink-600">
                        {item.cmsId ?? '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono text-[11.5px] text-ink-900">
                        {item.nextCmsId ?? '—'}
                        {item.cmsIdChanged ? (
                          <span className="ml-1.5 rounded bg-clinical-50 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-clinical-700">
                            updated
                          </span>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        {item.nextIsCoreMeasure === true ? (
                          <span className="badge border-care-200 bg-care-50 text-care-800">Core</span>
                        ) : item.nextIsCoreMeasure === false ? (
                          <span className="badge border-rule bg-white text-ink-600">Not core</span>
                        ) : (
                          <span className="text-ink-500">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col items-start gap-1">
                          {sampleStatusBadge(item, report.nextYear)}
                          {item.status === 'present-in-next' &&
                          item.cmsIdChanged &&
                          item.cmsId &&
                          item.nextCmsId ? (
                            <span className="font-mono text-[10.5px] text-ink-600">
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

        {/* Published snapshot facts + full list changes */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="card min-w-0 p-4 sm:p-5">
            <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-ink-900">
              What the {report.nextYear} data shows
            </h3>
            <p className="mt-1 text-[11.5px] text-ink-600">
              Facts from the published CMS {report.nextYear} measure list.
            </p>
            <ul className="mt-3.5 space-y-2">
              {cmsFlags.map((flag) => (
                <FlagCard key={flag.code} flag={flag} />
              ))}
            </ul>
          </div>

          <div className="card min-w-0 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-[14px] font-semibold tracking-[-0.01em] text-ink-900">
                <GitCompareArrows className="h-4 w-4 text-clinical-700" aria-hidden="true" />
                {diff.fromYear} → {diff.toYear} list changes
              </h3>
            </div>

            <div className="mt-3.5 grid grid-cols-3 border-y border-rule">
              <div className="min-w-0 py-3 pr-3">
                <span className="stat-label block">Not listed in {diff.toYear}</span>
                <span className="stat-value mt-1 block text-amber-700">{diff.removedInNext.length}</span>
                <span className="stat-note mt-1.5 block">
                  {removedEcqms.length} eCQM{removedEcqms.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="min-w-0 border-l border-rule py-3 pl-3 pr-3">
                <span className="stat-label block">Added in {diff.toYear}</span>
                <span className="stat-value mt-1 block text-care-700">{diff.addedInNext.length}</span>
                <span className="stat-note mt-1.5 block">{addedCore.length} core</span>
              </div>
              <div className="min-w-0 border-l border-rule py-3 pl-3">
                <span className="stat-label block">CMS ID updates</span>
                <span className="stat-value mt-1 block">{diff.cmsIdChangedInNext.length}</span>
                <span className="stat-note mt-1.5 block">new measure numbers</span>
              </div>
            </div>

            <div className="mt-3.5 space-y-2">
              <details className="rounded-lg bg-ink-50/70 px-3 py-2">
                <summary className="flex cursor-pointer items-center justify-between text-[12px] font-semibold text-ink-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500">
                  <span className="inline-flex items-center gap-1.5">
                    <ChevronRight className="details-chevron h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                    Not listed in {diff.toYear} ({diff.removedInNext.length})
                  </span>
                </summary>
                <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto pr-1 text-[11px] text-ink-600">
                  {diff.removedInNext.map((m) => (
                    <li key={m.measureId} className="flex items-baseline gap-2">
                      <span className="w-10 shrink-0 font-mono font-semibold text-ink-800">
                        {m.measureId}
                      </span>
                      <span className="min-w-0 truncate" title={m.title}>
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

              <details className="rounded-lg bg-ink-50/70 px-3 py-2">
                <summary className="flex cursor-pointer items-center justify-between text-[12px] font-semibold text-ink-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500">
                  <span className="inline-flex items-center gap-1.5">
                    <ChevronRight className="details-chevron h-3.5 w-3.5 text-care-700" aria-hidden="true" />
                    Added in {diff.toYear} ({diff.addedInNext.length})
                  </span>
                </summary>
                <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto pr-1 text-[11px] text-ink-600">
                  {diff.addedInNext.map((m) => (
                    <li key={m.measureId} className="flex items-baseline gap-2">
                      <span className="w-10 shrink-0 font-mono font-semibold text-ink-800">
                        {m.measureId}
                      </span>
                      <span className="min-w-0 truncate" title={m.title}>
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

      {/* Zone 2: General policy reminders (visually distinct muted panel) */}
      <section
        aria-labelledby="zone-policy-heading"
        className="min-w-0 rounded-xl border border-dashed border-ink-300 bg-ink-50/80 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2
              id="zone-policy-heading"
              className="flex flex-wrap items-center gap-2 text-[15px] font-semibold tracking-[-0.01em] text-ink-800"
            >
              <Info className="h-4 w-4 shrink-0 text-ink-600" aria-hidden="true" />
              {report.nextYear} CMS policy notes
            </h2>
            <p className="mt-0.5 text-[12px] text-ink-600">
              General reminders, not from the data file
            </p>
          </div>
          <span className="rounded-full border border-ink-300 bg-white/80 px-2.5 py-0.5 text-[10.5px] font-semibold text-ink-700">
            Not from the data file
          </span>
        </div>
        <p className="mt-2 max-w-[82ch] text-[11.5px] leading-relaxed text-ink-600 text-pretty">
          These notes are general reminders rather than facts from the published data. Verify against the current CMS Final Rule before updating clinical workflows.
        </p>
        <ul className="mt-3 divide-y divide-rule-soft border-t border-rule">
          {policyFlags.map((flag) => (
            <FlagCard key={flag.code} flag={flag} muted />
          ))}
        </ul>
      </section>
    </div>
  )
}
