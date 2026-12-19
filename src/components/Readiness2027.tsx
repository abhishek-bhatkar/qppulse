import {
  ArrowUpRight,
  CalendarClock,
  CircleCheck,
  CircleQuestionMark,
  CircleX,
  Database,
  GitCompareArrows,
  Info,
  TriangleExclamationPoint,
} from 'lucide-react'
import type { EcqmData, ParsedQrda, ReadinessFlag, ReadinessReport, SampleMeasureReadiness } from '../core/types'

interface Readiness2027Props {
  report: ReadinessReport
  data: EcqmData
  parsed: ParsedQrda
}

function FlagCard({ flag }: { flag: ReadinessFlag }) {
  const tone =
    flag.severity === 'fail'
      ? 'border-alert-300 bg-alert-50/70'
      : flag.severity === 'warn'
        ? 'border-amber-300 bg-amber-50/60'
        : flag.severity === 'pass'
          ? 'border-care-300 bg-care-50/60'
          : 'border-ink-200 bg-ink-50/60'

  const iconTone =
    flag.severity === 'fail'
      ? 'text-alert-700'
      : flag.severity === 'warn'
        ? 'text-amber-700'
        : flag.severity === 'pass'
          ? 'text-care-700'
          : 'text-ink-500'

  return (
    <li className={`rounded-xl border px-3.5 py-3 ${tone}`}>
      <div className="flex items-start gap-2.5">
        <span className={`mt-0.5 shrink-0 ${iconTone}`}>
          {flag.severity === 'fail' ? (
            <CircleX className="h-4 w-4" aria-hidden="true" />
          ) : flag.severity === 'warn' ? (
            <TriangleExclamationPoint className="h-4 w-4" aria-hidden="true" />
          ) : flag.severity === 'pass' ? (
            <CircleCheck className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Info className="h-4 w-4" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-[13px] font-semibold leading-snug text-ink-950">{flag.title}</h3>
            <span className="badge border-ink-200 bg-white/80 font-mono text-[10px] text-ink-600">{flag.code}</span>
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-ink-700">{flag.detail}</p>
        </div>
      </div>
    </li>
  )
}

function sampleStatusBadge(item: SampleMeasureReadiness) {
  if (item.status === 'present-in-next') {
    return <span className="badge border-care-300 bg-care-100 text-care-800">Present in 2027 file</span>
  }
  if (item.status === 'removed-in-next') {
    return <span className="badge border-amber-300 bg-amber-100 text-amber-900">Absent from 2027 file</span>
  }
  return <span className="badge border-ink-300 bg-ink-100 text-ink-700">No 2027 metadata</span>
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
      <section className="card p-6" aria-labelledby="readiness-empty-heading">
        <p className="eyebrow">Year-over-year readiness</p>
        <h2 id="readiness-empty-heading" className="mt-1 text-[19px] font-semibold text-ink-950">
          No {report.nextYear} CMS measures file was available when this snapshot was fetched
        </h2>
        <p className="mt-2 max-w-[80ch] text-[13px] leading-relaxed text-ink-600">
          {report.summary} Re-run <code className="rounded bg-ink-100 px-1.5 py-0.5 font-mono text-[12px]">npm run sync:cms</code>{' '}
          when CMS publishes the next performance year.
        </p>
      </section>
    )
  }

  return (
    <div className="space-y-4">
      <section className="card p-5 sm:p-6" aria-labelledby="readiness-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="eyebrow flex items-center gap-1.5">
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
              {report.measureYear} → {report.nextYear} readiness
            </p>
            <h2 id="readiness-heading" className="mt-1 text-[19px] font-semibold tracking-[-0.015em] text-ink-950">
              What the CMS {report.nextYear} metadata says about this file
            </h2>
            <p className="mt-1 max-w-[82ch] text-[12.5px] leading-relaxed text-ink-600">{report.summary}</p>
          </div>
          <span className="meta-pill max-w-[280px] truncate font-mono" title={parsed.rootLocalName ?? undefined}>
            {report.sampleImpact.length} measure(s) checked
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <div className="stat-tile">
            <span className="stat-label">{report.nextYear} quality measures</span>
            <span className="stat-value">{report.counts.quality2027.toLocaleString('en-US')}</span>
            <span className="stat-note">{report.measureYear}: {report.counts.quality2026} · {diff.comparisonYear}: {report.counts.quality2025}</span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">{report.nextYear} core measures</span>
            <span className="stat-value text-care-700">{report.counts.coreMeasures2027}</span>
            <span className="stat-note">isCoreMeasure = true in fetched file</span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">In this file, present in {report.nextYear}</span>
            <span className="stat-value">
              {presentInSample}
              <span className="text-[14px] font-semibold text-ink-500"> / {report.sampleImpact.length}</span>
            </span>
            <span className="stat-note">
              {report.removedInSample.length} absent · {report.coreMeasuresInSample.length} flagged as {report.nextYear} core
            </span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">{report.nextYear} benchmarks</span>
            <span className={`stat-value ${report.hasNextYearBenchmarks ? 'text-care-700' : 'text-amber-800'}`}>
              {report.hasNextYearBenchmarks ? 'Available' : 'Not published'}
            </span>
            <span className="stat-note">
              {report.hasNextYearBenchmarks
                ? 'A next-year benchmark file exists in the snapshot.'
                : `Scoring still uses ${String(meta.benchmarkYear)} benchmarks; no ${report.nextYear} thresholds yet.`}
            </span>
          </div>
        </div>

        {report.removedInSample.length > 0 ? (
          <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
            <p className="text-[12.5px] font-semibold leading-relaxed text-amber-900">
              {report.removedInSample.length} measure{report.removedInSample.length === 1 ? ' is' : 's are'} in this file but
              absent from <code className="rounded bg-white/70 px-1 font-mono text-[11.5px]">{meta.sourceFiles.nextMeasures}</code>
            </p>
            <ul className="mt-1.5 space-y-1 pl-5 text-[12px] leading-relaxed text-amber-900">
              {report.removedInSample.map((item) => (
                <li key={item.scoreKey} className="list-disc">
                  <span className="font-mono font-semibold">{item.measureId}</span> {item.cmsId ? `(${item.cmsId}) ` : ''}
                  {item.title} — a file-presence finding only, not an official CMS sunset determination.
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <section className="card p-5 sm:p-6" aria-labelledby="sample-readiness-heading">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="eyebrow">Per-measure mapping</p>
            <h2 id="sample-readiness-heading" className="mt-1 text-[17px] font-semibold tracking-[-0.012em] text-ink-950">
              Measures in this QRDA-III vs the fetched {report.nextYear} file
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ink-500">
            <Database className="h-3.5 w-3.5" aria-hidden="true" />
            matched by measureId, not eMeasureUuid
          </span>
        </div>
        <p className="mt-1.5 max-w-[86ch] text-[12px] leading-relaxed text-ink-600">
          The fetched {report.nextYear} file publishes {report.counts.ecqmWithUuid2027} eMeasureUuid values, so QPPulse maps
          this file's {report.measureYear} eMeasureUuids to CMS measure IDs first, then checks those IDs in{' '}
          <code className="rounded bg-ink-100 px-1 font-mono text-[11px]">measures/{report.nextYear}/measures-data.json</code>.
        </p>

        {report.sampleImpact.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-ink-200 bg-ink-50/60 px-4 py-8 text-center">
            <CircleQuestionMark className="mx-auto h-6 w-6 text-ink-400" aria-hidden="true" />
            <p className="mt-2 text-[13px] font-semibold text-ink-800">No eCQM measures were parsed from this file.</p>
            <p className="mt-1 text-[12px] text-ink-500">Load a valid QRDA-III sample or export to see per-measure readiness.</p>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-xl border border-ink-200">
            <table className="min-w-full border-collapse text-left text-[12px]">
              <thead className="bg-ink-50 text-[10.5px] uppercase tracking-[0.08em] text-ink-500">
                <tr>
                  <th scope="col" className="px-3 py-2.5 font-bold">Measure in this file</th>
                  <th scope="col" className="px-3 py-2.5 font-bold">{report.measureYear} CMS ID</th>
                  <th scope="col" className="px-3 py-2.5 font-bold">{report.nextYear} CMS ID</th>
                  <th scope="col" className="px-3 py-2.5 font-bold">{report.nextYear} core?</th>
                  <th scope="col" className="px-3 py-2.5 font-bold">Status</th>
                </tr>
              </thead>
              <tbody>
                {report.sampleImpact.map((item) => (
                  <tr key={item.scoreKey} className="border-t border-ink-200/80 align-top odd:bg-white even:bg-ink-50/40">
                    <td className="max-w-[420px] px-3 py-2.5">
                      <p className="font-semibold leading-snug text-ink-900">{item.title}</p>
                      {item.measureId ? (
                        <p className="mt-0.5 font-mono text-[11px] text-ink-500">Measure {item.measureId}</p>
                      ) : (
                        <p className="mt-0.5 font-mono text-[11px] text-ink-500">{item.scoreKey.split('#')[0]}</p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11.5px] text-ink-700">
                      {item.cmsId ?? '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11.5px] text-ink-800">
                      {item.nextCmsId ?? '—'}
                      {item.cmsIdChanged ? (
                        <span className="ml-1.5 rounded bg-care-100 px-1.5 py-0.5 text-[10px] font-sans font-bold text-care-800">
                          updated
                        </span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      {item.nextIsCoreMeasure === true ? (
                        <span className="badge border-care-300 bg-care-100 text-care-800">Core</span>
                      ) : item.nextIsCoreMeasure === false ? (
                        <span className="badge border-ink-200 bg-white text-ink-600">Not core</span>
                      ) : (
                        <span className="text-ink-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-col items-start gap-1">
                        {sampleStatusBadge(item)}
                        {item.status === 'removed-in-next' ? (
                          <span className="text-[11px] leading-snug text-amber-800">
                            Confirm with CMS before removing this measure from workflows.
                          </span>
                        ) : null}
                        {item.status === 'present-in-next' && item.cmsIdChanged && item.cmsId && item.nextCmsId ? (
                          <span className="text-[11px] leading-snug text-ink-500">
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
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="card p-5 sm:p-6" aria-labelledby="cms-facts-heading">
          <p className="eyebrow flex items-center gap-1.5">
            <Database className="h-3.5 w-3.5" aria-hidden="true" />
            From the fetched CMS data
          </p>
          <h2 id="cms-facts-heading" className="mt-1 text-[17px] font-semibold tracking-[-0.012em] text-ink-950">
            Facts computed from the CMS snapshot
          </h2>
          <p className="mt-1 text-[12px] leading-relaxed text-ink-600">
            Each item below comes from comparing the fetched measures files. Nothing here is a policy guess.
          </p>
          <ul className="mt-3.5 space-y-2.5">
            {cmsFlags.map((flag) => (
              <FlagCard key={flag.code} flag={flag} />
            ))}
          </ul>
        </section>

        <section className="card border-ink-300 p-5 sm:p-6" aria-labelledby="policy-heading">
          <p className="eyebrow flex items-center gap-1.5">
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
            Policy reminders · not from fetched data
          </p>
          <h2 id="policy-heading" className="mt-1 text-[17px] font-semibold tracking-[-0.012em] text-ink-950">
            General CMS {report.nextYear} reminders to verify
          </h2>
          <p className="mt-1 text-[12px] leading-relaxed text-ink-600">
            These are background reminders about CMS rulemaking, not facts computed from the snapshot. Verify them in the
            current CMS final rule or guidance before changing workflows.
          </p>
          <ul className="mt-3.5 space-y-2.5">
            {policyFlags.map((flag) => (
              <FlagCard key={flag.code} flag={flag} />
            ))}
          </ul>
        </section>
      </div>

      <section className="card p-5 sm:p-6" aria-labelledby="diff-heading">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="eyebrow flex items-center gap-1.5">
              <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
              CMS snapshot year-over-year delta
            </p>
            <h2 id="diff-heading" className="mt-1 text-[17px] font-semibold tracking-[-0.012em] text-ink-950">
              {diff.fromYear} → {diff.toYear} measures-data.json
            </h2>
          </div>
          <span className="meta-pill">matched on measureId in measures-data.json</span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <div className="stat-tile">
            <span className="stat-label">Quality measures removed</span>
            <span className="stat-value text-amber-800">{diff.removedInNext.length}</span>
            <span className="stat-note">in {diff.fromYear}, absent in {diff.toYear} ({removedEcqms.length} eCQM{removedEcqms.length === 1 ? '' : 's'})</span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">Quality measures added</span>
            <span className="stat-value text-care-700">{diff.addedInNext.length}</span>
            <span className="stat-note">in {diff.toYear}, not in {diff.fromYear} ({addedCore.length} core)</span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">CMS ID updates</span>
            <span className="stat-value">{diff.cmsIdChangedInNext.length}</span>
            <span className="stat-note">measureId kept, versioned CMS ID changed</span>
          </div>
          <div className="stat-tile">
            <span className="stat-label">eMeasureUuid in {diff.toYear} file</span>
            <span className={`stat-value ${report.counts.ecqmWithUuid2027 === 0 ? 'text-amber-800' : ''}`}>
              {report.counts.ecqmWithUuid2027}
            </span>
            <span className="stat-note">{diff.ecqmUuidFieldDroppedInNext.detail}</span>
          </div>
        </div>

        <div className="mt-3.5 grid gap-2.5 lg:grid-cols-2">
          <details className="group rounded-xl border border-ink-200 bg-ink-50/50 px-3.5 py-2.5">
            <summary className="cursor-pointer list-none text-[12px] font-semibold text-ink-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-care-500">
              <span className="inline-flex items-center gap-1.5">
                <ArrowUpRight className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                Removed in {diff.toYear} ({diff.removedInNext.length})
              </span>
            </summary>
            <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto pr-1 text-[11.5px] leading-snug text-ink-600">
              {diff.removedInNext.map((m) => (
                <li key={m.measureId} className="flex items-baseline gap-2">
                  <span className="w-12 shrink-0 font-mono font-semibold text-ink-800">{m.measureId}</span>
                  <span className="truncate" title={m.title}>{m.title}</span>
                  {m.isEcqm ? <span className="ml-auto shrink-0 text-[10px] font-bold uppercase text-amber-800">eCQM</span> : null}
                </li>
              ))}
            </ul>
          </details>
          <details className="group rounded-xl border border-ink-200 bg-ink-50/50 px-3.5 py-2.5">
            <summary className="cursor-pointer list-none text-[12px] font-semibold text-ink-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-care-500">
              <span className="inline-flex items-center gap-1.5">
                <ArrowUpRight className="h-3.5 w-3.5 text-care-700" aria-hidden="true" />
                Added in {diff.toYear} ({diff.addedInNext.length})
              </span>
            </summary>
            <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto pr-1 text-[11.5px] leading-snug text-ink-600">
              {diff.addedInNext.map((m) => (
                <li key={m.measureId} className="flex items-baseline gap-2">
                  <span className="w-12 shrink-0 font-mono font-semibold text-ink-800">{m.measureId}</span>
                  <span className="truncate" title={m.title}>{m.title}</span>
                  {m.isCoreMeasure ? <span className="ml-auto shrink-0 text-[10px] font-bold uppercase text-care-700">Core</span> : null}
                </li>
              ))}
            </ul>
          </details>
        </div>

        <p className="mt-3 text-[11px] leading-relaxed text-ink-500">
          Delta is computed at sync time by <code className="rounded bg-ink-100 px-1 font-mono">npm run sync:cms</code> from{' '}
          {meta.sourceRepo}@{meta.branch}
          {meta.commitSha ? ` (${meta.commitSha.slice(0, 7)})` : ''}. The {diff.toYear} file lists{' '}
          {report.counts.quality2027} quality measures vs {report.counts.quality2026} for {diff.fromYear} and{' '}
          {report.counts.quality2025} for {diff.comparisonYear}.
        </p>
      </section>
    </div>
  )
}
