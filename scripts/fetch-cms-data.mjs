#!/usr/bin/env node
/**
 * QPPulse CMS data sync.
 *
 * Pulls REAL public CMS data from https://github.com/CMSgov/qpp-measures-data
 * and writes a compact browser-friendly snapshot to public/data/ecqm-compact.json.
 *
 * Verified source layout (as of the fetch):
 *   - Repo default branch: develop
 *   - measures/2026/measures-data.json  (eCQM metadata, 49 eCQMs with eMeasureUuid)
 *   - benchmarks/2026.json              (2026 benchmarks; uses `percentiles`, not `deciles`)
 *   - measures/2025/measures-data.json  (comparison year)
 *   - measures/2027/measures-data.json  (next year; exists, but has NO eMeasureUuid)
 *   - benchmarks/2027.json              (does NOT exist yet)
 *
 * No CMS values are invented here. Derived fields are explicitly labeled.
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const OUT_FILE = resolve(ROOT, 'public/data/ecqm-compact.json')
const PI_IA_OUT_FILE = resolve(ROOT, 'public/data/pi-ia-compact.json')

const REPO = 'CMSgov/qpp-measures-data'
const API_BASE = `https://api.github.com/repos/${REPO}`
const RAW_BASE = `https://raw.githubusercontent.com/${REPO}`

/** Target + comparison years. 2026 is the latest published benchmark year. */
const MEASURE_YEAR = 2026
const COMPARISON_YEAR = 2025
const NEXT_YEAR = 2027
const COLLECTION_TYPE = 'electronicHealthRecord'

const DATA_COMPLETENESS_THRESHOLD = 75 // percent (CMS MIPS 2026 data completeness)
const CASE_MINIMUM = 20 // eligible patients per eCQM
const PERFORMANCE_THRESHOLD = 75 // MIPS 2026 performance threshold

async function fetchJson(url, { optional = false } = {}) {
  const res = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json, application/json',
      'User-Agent': 'qppulse-cms-sync',
    },
  })
  if (!res.ok) {
    if (optional && res.status === 404) return null
    throw new Error(`Fetch failed (${res.status}) for ${url}`)
  }
  return res.json()
}

async function fetchText(url, { optional = false } = {}) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'qppulse-cms-sync' },
  })
  if (!res.ok) {
    if (optional && res.status === 404) return null
    throw new Error(`Fetch failed (${res.status}) for ${url}`)
  }
  return res.text()
}

function normalizeUuid(uuid) {
  return String(uuid || '').trim().toUpperCase()
}

function isQualityEcqm(measure) {
  return (
    measure &&
    measure.category === 'quality' &&
    typeof measure.eMeasureUuid === 'string' &&
    measure.eMeasureUuid.trim().length > 0 &&
    Array.isArray(measure.submissionMethods) &&
    measure.submissionMethods.includes(COLLECTION_TYPE)
  )
}

function sortPercentileKeys(obj) {
  return Object.keys(obj)
    .map(Number)
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b)
}

function buildMeasureRecord(measure, benchmark, comparisonIds, nextById) {
  const uuid = normalizeUuid(measure.eMeasureUuid)
  const capped =
    Boolean(benchmark?.isToppedOutByProgram) &&
    !(Array.isArray(measure.sevenPointCapRemoved) &&
      measure.sevenPointCapRemoved.includes(COLLECTION_TYPE))

  const percentiles = benchmark?.percentiles
    ? Object.fromEntries(sortPercentileKeys(benchmark.percentiles).map((k) => [String(k), benchmark.percentiles[k]]))
    : null

  // The 2026 CMS benchmark schema publishes a `percentiles` object, not `deciles`.
  // We expose the nine p10..p90 anchors as `deciles` for UI/back-compat only and
  // flag the derivation. Scoring reads `percentiles` directly.
  const deciles = percentiles
    ? [10, 20, 30, 40, 50, 60, 70, 80, 90].map((k) => percentiles[String(k)]).filter((v) => typeof v === 'number')
    : null

  const next = nextById.get(measure.measureId)

  return {
    cmsId: measure.eMeasureId ?? null,
    measureId: measure.measureId,
    title: measure.title,
    description: measure.description,
    eMeasureUuid: uuid,
    rawEMeasureUuid: measure.eMeasureUuid,
    collectionType: COLLECTION_TYPE,
    isInverse: Boolean(measure.isInverse),
    isHighPriority: Boolean(measure.isHighPriority),
    measureType: measure.measureType ?? null,
    isRegistryMeasure: Boolean(measure.isRegistryMeasure),
    isRiskAdjusted: Boolean(measure.isRiskAdjusted),
    metricType: measure.metricType ?? null,
    strataCount: Array.isArray(measure.strata) ? measure.strata.length : 0,
    overallAlgorithm: measure.overallAlgorithm ?? null,
    sevenPointCapRemoved: Boolean(measure.isSevenPointCapRemoved),
    isToppedOut: benchmark ? Boolean(benchmark.isToppedOut) : null,
    isToppedOutByProgram: benchmark ? Boolean(benchmark.isToppedOutByProgram) : null,
    isCapped: benchmark ? capped : null,
    benchmarkYear: benchmark ? benchmark.benchmarkYear : null,
    benchmarkStatus: benchmark ? 'available' : 'no-benchmark',
    percentiles,
    deciles,
    decilesDerived: true,
    inComparisonYear: comparisonIds ? comparisonIds.has(measure.measureId) : false,
    inNextYear: Boolean(next),
    nextCmsId: next?.eMeasureId ?? null,
    nextIsCoreMeasure: next ? Boolean(next.isCoreMeasure) : null,
  }
}

function summarizeYearDiff(measures2026, measures2025, measures2027) {
  const quality2026 = measures2026.filter((m) => m.category === 'quality')
  const quality2027 = measures2027.filter((m) => m.category === 'quality')
  const quality2025 = measures2025.filter((m) => m.category === 'quality')

  const ids2026 = new Map(quality2026.map((m) => [m.measureId, m]))
  const ids2027 = new Map(quality2027.map((m) => [m.measureId, m]))
  const ids2025 = new Map(quality2025.map((m) => [m.measureId, m]))

  const removedInNext = []
  const addedInNext = []
  const cmsIdChangedInNext = []

  for (const [id, m] of ids2026) {
    if (!ids2027.has(id)) {
      removedInNext.push({
        measureId: id,
        cmsId: m.eMeasureId ?? null,
        title: m.title,
        isEcqm: Boolean(m.eMeasureUuid),
        reason: `absent from measures/${NEXT_YEAR}/measures-data.json`,
      })
    }
  }
  for (const [id, m] of ids2027) {
    if (!ids2026.has(id)) {
      addedInNext.push({
        measureId: id,
        cmsId: m.eMeasureId ?? null,
        title: m.title,
        isCoreMeasure: Boolean(m.isCoreMeasure),
        reason: `present only in measures/${NEXT_YEAR}/measures-data.json`,
      })
    } else if (
      ids2026.get(id).eMeasureId &&
      (ids2026.get(id).eMeasureId ?? null) !== (m.eMeasureId ?? null)
    ) {
      cmsIdChangedInNext.push({
        measureId: id,
        fromCmsId: ids2026.get(id).eMeasureId ?? null,
        toCmsId: m.eMeasureId ?? null,
        title: m.title,
      })
    }
  }

  const coreMeasuresNext = quality2027
    .filter((m) => m.isCoreMeasure)
    .map((m) => ({
      measureId: m.measureId,
      cmsId: m.eMeasureId ?? null,
      title: m.title,
      isEcqmIn2026: Boolean(ids2026.get(m.measureId)?.eMeasureUuid),
    }))

  const addedInComparison = []
  const removedSinceComparison = []
  for (const [id, m] of ids2026) {
    if (!ids2025.has(id)) addedInComparison.push({ measureId: id, cmsId: m.eMeasureId ?? null, title: m.title })
  }
  for (const [id, m] of ids2025) {
    if (!ids2026.has(id)) removedSinceComparison.push({ measureId: id, cmsId: m.eMeasureId ?? null, title: m.title })
  }

  const ecqm2026 = quality2026.filter((m) => m.eMeasureUuid)
  const ecqm2025 = quality2025.filter((m) => m.eMeasureUuid)
  const ecqm2027 = quality2027.filter((m) => m.eMeasureUuid)

  return {
    fromYear: MEASURE_YEAR,
    toYear: NEXT_YEAR,
    comparisonYear: COMPARISON_YEAR,
    counts: {
      quality2026: quality2026.length,
      quality2025: quality2025.length,
      quality2027: quality2027.length,
      ecqm2026: ecqm2026.length,
      ecqm2025: ecqm2025.length,
      ecqmWithUuid2027: ecqm2027.length,
      coreMeasures2027: coreMeasuresNext.length,
    },
    removedInNext,
    addedInNext,
    cmsIdChangedInNext,
    coreMeasuresNext,
    addedInComparison,
    removedSinceComparison,
    ecqmUuidFieldDroppedInNext: {
      count: ecqm2026.length,
      detail: `measures/${NEXT_YEAR}/measures-data.json exists but publishes no eMeasureUuid field for any measure. Year-over-year eCQM UUID matching is not possible from that file.`,
    },
    nextBenchmarksAvailable: false,
  }
}

function buildPiRecord(measure) {
  return {
    measureId: measure.measureId,
    title: measure.title,
    description: measure.description,
    objective: measure.objective ?? null,
    metricType: measure.metricType ?? null,
    isRequired: Boolean(measure.isRequired),
    isBonus: Boolean(measure.isBonus),
    reportingCategory: measure.reportingCategory ?? null,
    substitutes: Array.isArray(measure.substitutes) ? measure.substitutes : [],
    exclusion: Array.isArray(measure.exclusion) ? measure.exclusion : [],
    firstPerformanceYear: measure.firstPerformanceYear ?? null,
    lastPerformanceYear: measure.lastPerformanceYear ?? null,
    specificationUrl: measure.measureSpecification?.default ?? null,
  }
}

function buildIaRecord(measure) {
  return {
    measureId: measure.measureId,
    title: measure.title,
    description: measure.description,
    subcategoryId: measure.subcategoryId ?? null,
    metricType: measure.metricType ?? null,
    firstPerformanceYear: measure.firstPerformanceYear ?? null,
    lastPerformanceYear: measure.lastPerformanceYear ?? null,
  }
}

function buildPiIaOutput(measures2026, { branch, commitSha }) {
  const piList = measures2026
    .filter((m) => m && m.category === 'pi' && typeof m.measureId === 'string')
    .sort((a, b) => (a.measureId < b.measureId ? -1 : a.measureId > b.measureId ? 1 : 0))
  const iaList = measures2026
    .filter((m) => m && m.category === 'ia' && typeof m.measureId === 'string')
    .sort((a, b) => (a.measureId < b.measureId ? -1 : a.measureId > b.measureId ? 1 : 0))

  const piMeasures = {}
  for (const m of piList) piMeasures[m.measureId] = buildPiRecord(m)

  const iaMeasures = {}
  for (const m of iaList) iaMeasures[m.measureId] = buildIaRecord(m)

  const hasPiWeight = piList.some((m) => m.weight !== undefined)
  const hasIaWeight = iaList.some((m) => m.weight !== undefined)

  return {
    _meta: {
      sourceRepo: `https://github.com/${REPO}`,
      branch,
      commitSha,
      measureYear: MEASURE_YEAR,
      fetchedAt: new Date().toISOString(),
      counts: {
        piCount: piList.length,
        iaCount: iaList.length,
      },
      piReportingPeriodMinDays: 180,
      iaReportingPeriodMinDays: 90,
      iaRequiredActivities: {
        standard: 2,
        smallPractice: 1,
      },
      iaWeightsRemoved: !hasIaWeight,
      sourceFiles: {
        measures: `measures/${MEASURE_YEAR}/measures-data.json`,
      },
      notes: [
        `Source: ${REPO}@${branch}${commitSha ? ` (${commitSha.slice(0, 12)})` : ''}.`,
        `measures/${MEASURE_YEAR}/measures-data.json does not publish \`weight\` or \`submissionMethods\` for PI measures (hasWeight=${hasPiWeight}) or IA measures (hasWeight=${hasIaWeight}).`,
        `Starting PY 2025 (continuing in ${MEASURE_YEAR}), CMS removed high/medium IA weights: all ${iaList.length} IA activities are boolean and equally weighted (standard: 2 activities, small practice: 1 activity).`,
        `PI point weights (100 base + up to 5 bonus) are defined as explicit CMS PY ${MEASURE_YEAR} scoring constants in src/core/piIaScorer.ts.`,
      ],
    },
    piMeasures,
    iaMeasures,
  }
}

async function main() {
  console.log(`QPPulse CMS sync — repo ${REPO}`)

  const repoInfo = await fetchJson(API_BASE)
  const branch = repoInfo?.default_branch || 'develop'
  const commit = await fetchJson(`${API_BASE}/commits/${branch}`).catch(() => null)
  const commitSha = commit?.sha ?? null

  const [measures2026, measures2025, measures2027, benchmarks2026, benchmarks2025] = await Promise.all([
    fetchJson(`${RAW_BASE}/${branch}/measures/${MEASURE_YEAR}/measures-data.json`),
    fetchJson(`${RAW_BASE}/${branch}/measures/${COMPARISON_YEAR}/measures-data.json`, { optional: true }),
    fetchJson(`${RAW_BASE}/${branch}/measures/${NEXT_YEAR}/measures-data.json`, { optional: true }),
    fetchJson(`${RAW_BASE}/${branch}/benchmarks/${MEASURE_YEAR}.json`),
    fetchJson(`${RAW_BASE}/${branch}/benchmarks/${COMPARISON_YEAR}.json`, { optional: true }),
  ])

  // Probe for a next-year benchmark file; record availability honestly.
  const nextBenchRaw = await fetchText(`${RAW_BASE}/${branch}/benchmarks/${NEXT_YEAR}.json`, { optional: true })
  const nextBenchmarkAvailable = nextBenchRaw !== null

  if (!Array.isArray(measures2026)) throw new Error('Unexpected measures/2026/measures-data.json shape')
  if (!Array.isArray(benchmarks2026)) throw new Error('Unexpected benchmarks/2026.json shape')

  const comparisons = Array.isArray(measures2025) ? measures2025.filter((m) => m.category === 'quality') : []
  const comparisonIds = comparisons.length ? new Set(comparisons.map((m) => m.measureId)) : null

  const comparisonEcqmIds = comparisons.length
    ? new Set(comparisons.filter((m) => m.eMeasureUuid).map((m) => m.measureId))
    : null

  const nextMeasures = Array.isArray(measures2027) ? measures2027.filter((m) => m.category === 'quality') : []
  const nextById = new Map(nextMeasures.map((m) => [m.measureId, m]))

  const ehrBenchmarks = new Map(
    benchmarks2026
      .filter((b) => b.submissionMethod === COLLECTION_TYPE && Number(b.performanceYear) === MEASURE_YEAR)
      .map((b) => [b.measureId, b]),
  )

  const ecqms = measures2026.filter(isQualityEcqm)

  const measures = {}
  const byMeasureId = {}
  const byCmsId = {}

  for (const m of ecqms) {
    const uuid = normalizeUuid(m.eMeasureUuid)
    const benchmark = ehrBenchmarks.get(m.measureId) ?? null
    const record = buildMeasureRecord(m, benchmark, comparisonEcqmIds, nextById)
    measures[uuid] = record
    byMeasureId[m.measureId] = uuid
    if (m.eMeasureId) byCmsId[m.eMeasureId] = uuid
  }

  // Sanity checks: never silently map two measures to one UUID.
  const uuidSet = new Set(ecqms.map((m) => normalizeUuid(m.eMeasureUuid)))
  if (uuidSet.size !== ecqms.length) {
    throw new Error(`Duplicate eMeasureUuid detected: ${ecqms.length} eCQMs vs ${uuidSet.size} unique UUIDs`)
  }

  const benchmarkYears = [...new Set([...ehrBenchmarks.values()].map((b) => b.benchmarkYear))].sort()
  const benchmarkCoverage = ecqms.filter((m) => ehrBenchmarks.has(m.measureId)).length
  const noBenchmark = ecqms.filter((m) => !ehrBenchmarks.has(m.measureId)).map((m) => m.measureId)

  const notes = [
    `Source: ${REPO}@${branch}${commitSha ? ` (${commitSha.slice(0, 12)})` : ''}.`,
    `CMS ${MEASURE_YEAR} benchmarks publish a \`percentiles\` object (keys 1,10,...,99) instead of a \`deciles\` array. \`percentiles\` is stored verbatim and is what the scorer uses.`,
    `\`deciles\` is a derived 9-value view (p10..p90) kept for compatibility; it is not used for scoring and is flagged \`decilesDerived: true\`.`,
    `The 7.0-point topped-out cap is driven by benchmark \`isToppedOutByProgram\` (not \`isToppedOut\` alone), and is removed when the measure's \`sevenPointCapRemoved\` includes \`${COLLECTION_TYPE}\`.`,
    `Benchmarks are filtered to submissionMethod="${COLLECTION_TYPE}" because QRDA-III reports eCQMs. ${benchmarkCoverage} of ${ecqms.length} CMS ${MEASURE_YEAR} eCQMs have an EHR benchmark; ${noBenchmark.length} are marked no-benchmark: ${noBenchmark.join(', ')}.`,
    `Benchmark data years present for EHR: ${benchmarkYears.join(', ')}.`,
    nextBenchmarkAvailable
      ? `benchmarks/${NEXT_YEAR}.json exists and was detected.`
      : `benchmarks/${NEXT_YEAR}.json does not exist in the repo, and measures/${NEXT_YEAR}/measures-data.json publishes no eMeasureUuid. 2027 deltas are limited to measure-ID/CMS-ID/core-measure metadata.`,
    `Synthetic QRDA-III samples use real eMeasureUuids from this file with a placeholder EHR Certification ID.`,
  ]

  const output = {
    _meta: {
      sourceRepo: `https://github.com/${REPO}`,
      branch,
      commitSha,
      measureYear: MEASURE_YEAR,
      benchmarkYear: benchmarkYears.length === 1 ? benchmarkYears[0] : benchmarkYears,
      comparisonYear: COMPARISON_YEAR,
      nextMeasureYear: NEXT_YEAR,
      fetchedAt: new Date().toISOString(),
      dataCompletenessThreshold: DATA_COMPLETENESS_THRESHOLD,
      caseMinimum: CASE_MINIMUM,
      performanceThreshold: PERFORMANCE_THRESHOLD,
      collectionType: COLLECTION_TYPE,
      benchmarkFormat: 'percentiles',
      sourceFiles: {
        measures: `measures/${MEASURE_YEAR}/measures-data.json`,
        benchmarks: `benchmarks/${MEASURE_YEAR}.json`,
        comparisonMeasures: `measures/${COMPARISON_YEAR}/measures-data.json`,
        nextMeasures: `measures/${NEXT_YEAR}/measures-data.json`,
        nextBenchmarks: nextBenchmarkAvailable ? `benchmarks/${NEXT_YEAR}.json` : null,
        comparisonBenchmarks: Array.isArray(benchmarks2025) ? `benchmarks/${COMPARISON_YEAR}.json` : null,
      },
      notes,
    },
    measures,
    indexes: { byMeasureId, byCmsId },
    yearDiff: summarizeYearDiff(measures2026, Array.isArray(measures2025) ? measures2025 : [], Array.isArray(measures2027) ? measures2027 : []),
  }

  // Patch the real next-benchmark availability into yearDiff (summarizeYearDiff is pure).
  output.yearDiff.nextBenchmarksAvailable = nextBenchmarkAvailable

  await mkdir(dirname(OUT_FILE), { recursive: true })
  const json = JSON.stringify(output)
  await writeFile(OUT_FILE, json + '\n', 'utf8')

  const piIaOutput = buildPiIaOutput(measures2026, { branch, commitSha })
  const piIaJson = JSON.stringify(piIaOutput)
  await writeFile(PI_IA_OUT_FILE, piIaJson + '\n', 'utf8')

  const kb = (Buffer.byteLength(json) / 1024).toFixed(1)
  const piIaKb = (Buffer.byteLength(piIaJson) / 1024).toFixed(1)
  console.log(`Wrote ${OUT_FILE}`)
  console.log(`  eCQMs: ${Object.keys(measures).length}`)
  console.log(`  with EHR benchmark: ${benchmarkCoverage}`)
  console.log(`  without EHR benchmark: ${noBenchmark.length}`)
  console.log(`  benchmark year(s): ${benchmarkYears.join(', ')}`)
  console.log(`  comparison year (${COMPARISON_YEAR}) eCQMs matched: ${Object.values(measures).filter((m) => m.inComparisonYear).length}`)
  console.log(`  next-year (${NEXT_YEAR}) measure file present: ${Array.isArray(measures2027)}; benchmarks present: ${nextBenchmarkAvailable}`)
  console.log(`  size: ${kb} KB`)
  console.log(`Wrote ${PI_IA_OUT_FILE}`)
  console.log(`  PI measures: ${piIaOutput._meta.counts.piCount}`)
  console.log(`  IA activities: ${piIaOutput._meta.counts.iaCount}`)
  console.log(`  IA weights removed: ${piIaOutput._meta.iaWeightsRemoved}`)
  console.log(`  size: ${piIaKb} KB`)
}

main().catch((err) => {
  console.error('CMS sync failed:', err)
  process.exit(1)
})
