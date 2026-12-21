import { lookupMeasureRecord } from './scorer'
import type {
  EcqmData,
  ParsedQrda,
  ReadinessFlag,
  ReadinessReport,
  SampleMeasureReadiness,
} from './types'

export function buildReadinessReport(
  parsed: Pick<ParsedQrda, 'measures'>,
  data: EcqmData,
): ReadinessReport {
  const diff = data.yearDiff
  const hasNextYearData = diff.counts.quality2027 > 0
  const hasNextYearBenchmarks = Boolean(diff.nextBenchmarksAvailable)

  const sampleImpact: SampleMeasureReadiness[] = parsed.measures.map((m, index) => {
    const record = lookupMeasureRecord(data, m.eMeasureUuid)
    const scoreKey = `${m.eMeasureUuid}#${index}`

    if (!record) {
      return {
        scoreKey,
        measureId: null,
        cmsId: null,
        title: `Unknown eCQM ${m.rawUuid}`,
        status: 'no-next-metadata',
        nextCmsId: null,
        cmsIdChanged: false,
        nextIsCoreMeasure: null,
      }
    }

    if (!hasNextYearData) {
      return {
        scoreKey,
        measureId: record.measureId,
        cmsId: record.cmsId,
        title: record.title,
        status: 'no-next-metadata',
        nextCmsId: null,
        cmsIdChanged: false,
        nextIsCoreMeasure: null,
      }
    }

    const status = record.inNextYear ? 'present-in-next' : 'removed-in-next'
    const cmsIdChanged =
      record.inNextYear && Boolean(record.nextCmsId) && record.nextCmsId !== record.cmsId

    return {
      scoreKey,
      measureId: record.measureId,
      cmsId: record.cmsId,
      title: record.title,
      status,
      nextCmsId: record.nextCmsId,
      cmsIdChanged,
      nextIsCoreMeasure: record.inNextYear ? Boolean(record.nextIsCoreMeasure) : null,
    }
  })

  const removedInSample = sampleImpact.filter((s) => s.status === 'removed-in-next')
  const versionChangedInSample = sampleImpact
    .filter((s) => s.cmsIdChanged && s.status === 'present-in-next')
    .map((s) => ({
      measureId: s.measureId,
      fromCmsId: s.cmsId,
      toCmsId: s.nextCmsId,
      title: s.title,
    }))
  const coreMeasuresInSample = sampleImpact
    .filter((s) => s.status === 'present-in-next' && s.nextIsCoreMeasure === true)
    .map((s) => ({ measureId: s.measureId, nextCmsId: s.nextCmsId, title: s.title }))
  const nonCoreInSample = sampleImpact
    .filter((s) => s.status === 'present-in-next' && s.nextIsCoreMeasure === false)
    .map((s) => ({ measureId: s.measureId, nextCmsId: s.nextCmsId, title: s.title }))

  const flags: ReadinessFlag[] = []

  /* --------------------------- CMS data-derived --------------------------- */

  flags.push(
    hasNextYearData
      ? {
          severity: 'pass',
          code: 'NEXT_YEAR_MEASURES_FETCHED',
          title: `CMS ${diff.toYear} measures-data.json was fetched`,
          detail: `The fetched file lists ${diff.counts.quality2027} quality measures (${diff.fromYear}: ${diff.counts.quality2026}; ${diff.comparisonYear}: ${diff.counts.quality2025}).`,
          source: 'cms-data',
        }
      : {
          severity: 'warn',
          code: 'NEXT_YEAR_MEASURES_UNAVAILABLE',
          title: `CMS ${diff.toYear} measures-data.json was not available`,
          detail: 'Year-over-year presence checks are unavailable from this snapshot.',
          source: 'cms-data',
        },
  )

  if (hasNextYearData) {
    if (diff.counts.ecqmWithUuid2027 === 0) flags.push({
      severity: 'warn',
      code: 'NEXT_YEAR_ECQM_UUIDS_NOT_PUBLISHED',
      title: `${diff.toYear} file publishes eMeasureUuid for 0 measures`,
      detail: `measures/${diff.toYear}/measures-data.json contains ${diff.counts.ecqmWithUuid2027} measures with eMeasureUuid (${diff.fromYear}: ${diff.counts.ecqm2026}). UUID matching to 2027 is not possible from that file; this report matches by measureId.`,
      source: 'cms-data',
    })

    flags.push(
      hasNextYearBenchmarks
        ? {
            severity: 'pass',
            code: 'NEXT_YEAR_BENCHMARKS_AVAILABLE',
            title: `CMS ${diff.toYear} benchmarks are available`,
            detail: `benchmarks/${diff.toYear}.json was detected in the fetched repository.`,
            source: 'cms-data',
          }
        : {
            severity: 'info',
            code: 'NEXT_YEAR_BENCHMARKS_UNAVAILABLE',
            title: `No CMS ${diff.toYear} benchmark file in the fetched snapshot`,
            detail: `benchmarks/${diff.toYear}.json is absent from this snapshot.`,
            source: 'cms-data',
          },
    )

    flags.push({
      severity: 'info',
      code: 'CORE_MEASURE_FLAGS_PUBLISHED',
      title: `${diff.counts.coreMeasures2027} quality measures carry isCoreMeasure=true for ${diff.toYear}`,
      detail: `The fetched measures/${diff.toYear}/measures-data.json introduces isCoreMeasure and coreMeasureFor fields (0 rows in ${diff.fromYear}). ${diff.counts.ecqmWithUuid2027 === 0 ? 'The file does not carry eMeasureUuid.' : ''}`.trim(),
      source: 'cms-data',
    })

    for (const removed of removedInSample) {
      flags.push({
        severity: 'warn',
        code: `REMOVED_IN_${diff.toYear}_${removed.measureId ?? 'UNKNOWN'}`,
        title: `${removed.measureId ?? removed.title} is not in the fetched ${diff.toYear} measures file`,
        detail: `${removed.title} (${removed.cmsId ?? 'no CMS ID'}) is present for ${diff.fromYear} but its measureId is absent from measures/${diff.toYear}/measures-data.json. This is a file-presence finding, not an official CMS sunset determination.`,
        source: 'cms-data',
      })
    }

    for (const changed of versionChangedInSample) {
      flags.push({
        severity: 'info',
        code: `CMS_ID_UPDATED_${changed.measureId ?? 'UNKNOWN'}`,
        title: `${changed.measureId} CMS ID changes to ${changed.toCmsId}`,
        detail: `${changed.fromCmsId} in the ${diff.fromYear} file becomes ${changed.toCmsId} in the ${diff.toYear} file.`,
        source: 'cms-data',
      })
    }

    if (coreMeasuresInSample.length > 0) {
      flags.push({
        severity: 'pass',
        code: 'SAMPLE_CORE_MEASURES',
        title: `${coreMeasuresInSample.length} measure(s) in this file are 2027 core measures`,
        detail: coreMeasuresInSample
          .map((m) => `${m.measureId} ${m.nextCmsId ?? ''}`.trim())
          .join(', '),
        source: 'cms-data',
      })
    }
    if (sampleImpact.every(m => m.status === 'present-in-next') && parsed.measures.length > 0) {
      flags.push({
        severity: 'pass',
        code: 'SAMPLE_MEASURES_PRESENT_IN_NEXT',
        title: 'All measures in this file are present in the fetched 2027 measures file',
        detail: `${parsed.measures.length} measure UUID(s) matched by measureId to measures/${diff.toYear}/measures-data.json.`,
        source: 'cms-data',
      })
    }
  }

  const totalSample = sampleImpact.length
  const presentCount = sampleImpact.filter((s) => s.status === 'present-in-next').length
  const coreCount = coreMeasuresInSample.length
  const summary = hasNextYearData
    ? `CMS ${diff.toYear} file: ${diff.counts.quality2027} quality measures (${diff.counts.coreMeasures2027} core). This file: ${presentCount} of ${totalSample} present in 2027 metadata, ${removedInSample.length} absent, ${coreCount} flagged as 2027 core measures. ${hasNextYearBenchmarks ? 'Benchmark file present.' : 'No benchmark file in this snapshot.'}`
    : `CMS ${diff.toYear} measures file was not available in this snapshot.`

  return {
    measureYear: data._meta.measureYear,
    nextYear: diff.toYear,
    hasNextYearData,
    hasNextYearBenchmarks,
    counts: diff.counts,
    sampleImpact,
    removedInSample,
    versionChangedInSample,
    coreMeasuresInSample,
    nonCoreInSample,
    flags,
    summary,
  }
}
