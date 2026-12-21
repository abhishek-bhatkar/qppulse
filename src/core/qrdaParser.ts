import {
  CMS_TEMPLATE_ROOTS,
  POPULATION_CODES,
  type EhrCertIdOidSource,
  type ParseError,
  type ParsedIaMeasure,
  type ParsedMeasure,
  type ParsedPiMeasure,
  type ParsedQrda,
  type PopulationCode,
  type PopulationCounts,
  type ReportingPeriod,
  type ReportingPeriodSource,
  type TemplateIdRef,
} from './types'

/**
 * QRDA-III parser.
 *
 * Uses DOMParser with application/xml. Works with the default HL7 v3 namespace
 * (urn:hl7-org:v3) and with prefixed documents by comparing element localName.
 * Never throws: malformed XML becomes a structured ParseError.
 */

const POP_CODE_SET = new Set<string>(POPULATION_CODES)

function elementsNamed(root: ParentNode, localName: string): Element[] {
  const out: Element[] = []
  const all = root.querySelectorAll('*')
  for (let i = 0; i < all.length; i += 1) {
    const el = all[i]
    if (el.localName === localName) out.push(el)
  }
  return out
}

function directChildren(el: Element, localName: string): Element[] {
  const out: Element[] = []
  for (let i = 0; i < el.children.length; i += 1) {
    const child = el.children[i]
    if (child.localName === localName) out.push(child)
  }
  return out
}

function firstDirectChild(el: Element, localName: string): Element | null {
  for (let i = 0; i < el.children.length; i += 1) {
    if (el.children[i].localName === localName) return el.children[i]
  }
  return null
}

function attr(el: Element | null, name: string): string | null {
  if (!el) return null
  const value = el.getAttribute(name)
  return value === null ? null : value
}

function textOf(el: Element): string {
  return (el.textContent ?? '').trim()
}

/** Returns the population code carried by an observation's direct code or <code> child. */
function observationCode(obs: Element): string | null {
  const fromAttr = attr(obs, 'code')
  if (fromAttr) return fromAttr.trim()
  const codeEl = firstDirectChild(obs, 'code')
  const fromChild = attr(codeEl, 'code')
  return fromChild ? fromChild.trim() : null
}

/** Reads the integer value from an observation (attribute or <value> child). */
function observationRawValue(obs: Element): string | null {
  // Real QRDA-III: <value xsi:type="INT" value="100"/>
  const valueChild = firstDirectChild(obs, 'value')
  if (valueChild) {
    const v = attr(valueChild, 'value')
    if (v !== null) return v.trim()
  }
  const v = attr(obs, 'value')
  if (v !== null) return v.trim()
  const text = textOf(obs)
  if (text.length > 0 && /^-?\d+$/.test(text)) return text
  return null
}

function parseIntStrict(raw: string | null): number | null {
  if (raw === null) return null
  const trimmed = raw.trim()
  if (!/^-?\d+$/.test(trimmed)) return null
  const n = Number.parseInt(trimmed, 10)
  return Number.isSafeInteger(n) ? n : null
}

function extractTemplateIds(el: Element): TemplateIdRef[] {
  const out: TemplateIdRef[] = []
  for (const t of directChildren(el, 'templateId')) {
    const root = attr(t, 'root')?.trim()
    if (!root) continue
    const extension = attr(t, 'extension')?.trim() || null
    out.push({ root, extension })
  }
  return out
}

function mergeTemplateIds(target: TemplateIdRef[], additions: TemplateIdRef[]): void {
  const seen = new Set(target.map((t) => `${t.root}|${t.extension ?? ''}`))
  for (const t of additions) {
    const key = `${t.root}|${t.extension ?? ''}`
    if (!seen.has(key)) {
      seen.add(key)
      target.push(t)
    }
  }
}

function extractPopulationUuid(obs: Element): string | null {
  for (const ref of directChildren(obs, 'reference')) {
    for (const extObs of directChildren(ref, 'externalObservation')) {
      for (const id of directChildren(extObs, 'id')) {
        const root = attr(id, 'root')?.trim()
        if (root) return root
      }
    }
  }
  return null
}

interface ExtractedObservation {
  code: PopulationCode
  raw: string | null
  value: number | null
  source: 'direct' | 'nested-assertion'
  populationUuid: string | null
  templateIds: TemplateIdRef[]
}

/**
 * Extracts population observations from one measure organizer.
 * Supports:
 *  1. Simplified direct form: observation/code[@code="DENOM"] + value/@value
 *  2. CMS nested form: observation (ASSERTION) / value[@code="DENOM"]
 *     -> entryRelationship/observation (MSRAGG) / value/@value
 */
function extractObservations(organizer: Element): ExtractedObservation[] {
  const results: ExtractedObservation[] = []
  const observations = elementsNamed(organizer, 'observation')
  const consumed = new Set<Element>()

  for (const obs of observations) {
    if (consumed.has(obs)) continue
    const code = observationCode(obs)

    // Nested CMS assertion form.
    if (code === 'ASSERTION') {
      const valueChild = firstDirectChild(obs, 'value')
      const vcode = attr(valueChild, 'code')?.trim() ?? null
      if (vcode && POP_CODE_SET.has(vcode)) {
        consumed.add(obs)
        const nested = elementsNamed(obs, 'observation')
        let countRaw: string | null = null
        for (const childObs of nested) {
          if (consumed.has(childObs)) continue
          if (observationCode(childObs) === 'MSRAGG') {
            consumed.add(childObs)
            countRaw = observationRawValue(childObs)
            break
          }
        }
        results.push({
          code: vcode as PopulationCode,
          raw: countRaw,
          value: parseIntStrict(countRaw),
          source: 'nested-assertion',
          populationUuid: extractPopulationUuid(obs),
          templateIds: extractTemplateIds(obs),
        })
        continue
      }
    }

    if (code && POP_CODE_SET.has(code)) {
      consumed.add(obs)
      const raw = observationRawValue(obs)
      results.push({
        code: code as PopulationCode,
        raw,
        value: parseIntStrict(raw),
        source: 'direct',
        populationUuid: extractPopulationUuid(obs),
        templateIds: extractTemplateIds(obs),
      })
    }
  }

  return results
}

function readEffectiveTime(container: Element): { low?: string; high?: string } | null {
  const eff = firstDirectChild(container, 'effectiveTime')
  if (!eff) return null
  const low = attr(firstDirectChild(eff, 'low'), 'value')?.trim() || undefined
  const high = attr(firstDirectChild(eff, 'high'), 'value')?.trim() || undefined
  return low || high ? { low, high } : null
}

function actHasReportingParamsTemplate(act: Element): boolean {
  return directChildren(act, 'templateId').some(
    (t) => attr(t, 'root')?.trim() === CMS_TEMPLATE_ROOTS.reportingParametersAct,
  )
}

function extractReportingPeriod(doc: Element): {
  low?: string
  high?: string
  source?: ReportingPeriodSource
  fromFallback: boolean
  hasReportingParametersAct: boolean
} {
  let hasReportingParametersAct = false
  let firstActPeriod: { low?: string; high?: string } | null = null
  let measureSectionActPeriod: { low?: string; high?: string } | null = null

  for (const section of elementsNamed(doc, 'section')) {
    const isMeasureSection = directChildren(section, 'templateId').some(
      (t) => attr(t, 'root')?.trim() === CMS_TEMPLATE_ROOTS.measureSection,
    )
    for (const act of elementsNamed(section, 'act')) {
      if (!actHasReportingParamsTemplate(act)) continue
      hasReportingParametersAct = true
      const range = readEffectiveTime(act)
      if (!range) continue
      if (!firstActPeriod) firstActPeriod = range
      if (isMeasureSection && !measureSectionActPeriod) measureSectionActPeriod = range
    }
  }

  // CMS 2026 primary: Reporting Parameters Act (.17.3.8) nested inside the Measure Section (.2.3),
  // then any Reporting Parameters Act elsewhere in the document.
  const preferredAct = measureSectionActPeriod ?? firstActPeriod
  if (preferredAct) {
    return { ...preferredAct, source: 'reportingParametersAct', fromFallback: false, hasReportingParametersAct }
  }

  // Next: documentationOf/serviceEvent/effectiveTime.
  for (const docOf of elementsNamed(doc, 'documentationOf')) {
    for (const svc of elementsNamed(docOf, 'serviceEvent')) {
      const range = readEffectiveTime(svc)
      if (range) return { ...range, source: 'serviceEvent', fromFallback: false, hasReportingParametersAct }
    }
  }

  // Fallback used by some real CMS QRDA-III exports: an effectiveTime inside the
  // reporting-parameters section (template .2.1) without an explicit .17.3.8 act template.
  for (const section of elementsNamed(doc, 'section')) {
    const hasReportingParamTemplate = directChildren(section, 'templateId').some(
      (t) => attr(t, 'root')?.trim() === CMS_TEMPLATE_ROOTS.reportingParametersSection,
    )
    if (!hasReportingParamTemplate) continue
    for (const eff of elementsNamed(section, 'effectiveTime')) {
      const low = attr(firstDirectChild(eff, 'low'), 'value')?.trim() || undefined
      const high = attr(firstDirectChild(eff, 'high'), 'value')?.trim() || undefined
      if (low || high) {
        return {
          low,
          high,
          source: 'reportingParametersSection',
          fromFallback: true,
          hasReportingParametersAct,
        }
      }
    }
  }

  return { fromFallback: false, hasReportingParametersAct }
}

function findParticipantId(doc: Element, rootOid: string, preferredTypeCodes: string[]): string | null {
  const participants = elementsNamed(doc, 'participant')
  const readId = (participant: Element): string | null => {
    for (const assoc of directChildren(participant, 'associatedEntity')) {
      for (const id of directChildren(assoc, 'id')) {
        if (attr(id, 'root')?.trim() !== rootOid) continue
        const ext = attr(id, 'extension')?.trim()
        if (ext) return ext
      }
    }
    return null
  }

  for (const typeCode of preferredTypeCodes) {
    for (const p of participants) {
      if (attr(p, 'typeCode')?.trim() !== typeCode) continue
      const found = readId(p)
      if (found) return found
    }
  }

  for (const p of participants) {
    const found = readId(p)
    if (found) return found
  }

  return null
}

function extractEhrCertificationId(doc: Element): { id: string | null; source: EhrCertIdOidSource } {
  const cms2026 = findParticipantId(doc, CMS_TEMPLATE_ROOTS.ehrCertificationIdRoot, ['OTH', 'DEV'])
  if (cms2026) return { id: cms2026, source: 'cms-2026' }

  const legacy = findParticipantId(doc, CMS_TEMPLATE_ROOTS.ehrCertificationIdRootLegacy, ['DEV', 'OTH'])
  if (legacy) return { id: legacy, source: 'legacy' }

  return { id: null, source: 'none' }
}

function extractProgramName(doc: Element): string | null {
  for (const infoRec of directChildren(doc, 'informationRecipient')) {
    for (const intended of directChildren(infoRec, 'intendedRecipient')) {
      for (const id of directChildren(intended, 'id')) {
        if (attr(id, 'root')?.trim() !== CMS_TEMPLATE_ROOTS.programNameRoot) continue
        const ext = attr(id, 'extension')?.trim()
        if (ext) return ext
      }
    }
  }
  return null
}

function extractProviderIds(doc: Element): { npi: string | null; tin: string | null } {
  let npi: string | null = null
  let tin: string | null = null

  for (const docOf of directChildren(doc, 'documentationOf')) {
    for (const svc of directChildren(docOf, 'serviceEvent')) {
      for (const perf of directChildren(svc, 'performer')) {
        for (const entity of directChildren(perf, 'assignedEntity')) {
          if (!npi) {
            for (const id of directChildren(entity, 'id')) {
              if (attr(id, 'root')?.trim() !== CMS_TEMPLATE_ROOTS.npiRoot) continue
              const ext = attr(id, 'extension')?.trim()
              if (attr(id, 'nullFlavor')) continue
              if (ext) {
                npi = ext
                break
              }
            }
          }
          if (!tin) {
            for (const org of directChildren(entity, 'representedOrganization')) {
              for (const id of directChildren(org, 'id')) {
                if (attr(id, 'root')?.trim() !== CMS_TEMPLATE_ROOTS.tinRoot) continue
                const ext = attr(id, 'extension')?.trim()
                if (attr(id, 'nullFlavor')) continue
                if (ext) {
                  tin = ext
                  break
                }
              }
              if (tin) break
            }
          }
          if (npi && tin) return { npi, tin }
        }
      }
    }
  }

  return { npi, tin }
}

function extractSectionTemplates(doc: Element): { ids: string[]; refs: TemplateIdRef[] } {
  const ids = new Set<string>()
  const refs: TemplateIdRef[] = []
  const seenRefs = new Set<string>()
  for (const section of elementsNamed(doc, 'section')) {
    for (const t of extractTemplateIds(section)) {
      if (!t.root.startsWith('2.16.840.1.113883.10.20.27.2.')) continue
      ids.add(t.root)
      const key = `${t.root}|${t.extension ?? ''}`
      if (!seenRefs.has(key)) {
        seenRefs.add(key)
        refs.push(t)
      }
    }
  }
  return { ids: [...ids], refs }
}

function extractMeasures(doc: Element, warnings: string[]): ParsedMeasure[] {
  const measures: ParsedMeasure[] = []
  const byUuid = new Map<string, ParsedMeasure>()
  const organizers = elementsNamed(doc, 'organizer')

  for (const organizer of organizers) {
    const organizerTemplateIds = extractTemplateIds(organizer)
    const hasMeasureTemplate = organizerTemplateIds.some(
      (t) =>
        t.root === CMS_TEMPLATE_ROOTS.measureReferenceResults ||
        t.root === CMS_TEMPLATE_ROOTS.measureReferenceOrganizer,
    )
    if (!hasMeasureTemplate) continue

    let rawUuid: string | null = null
    for (const extDoc of elementsNamed(organizer, 'externalDocument')) {
      for (const id of elementsNamed(extDoc, 'id')) {
        if (attr(id, 'root')?.trim() === CMS_TEMPLATE_ROOTS.eMeasureIdRoot) {
          const ext = attr(id, 'extension')?.trim()
          if (ext) {
            rawUuid = ext
            break
          }
        }
      }
      if (rawUuid) break
    }

    if (!rawUuid) {
      warnings.push(
        'Measure organizer found without externalDocument/id (root 2.16.840.1.113883.4.738). It was skipped.',
      )
      continue
    }

    const uuid = rawUuid.toUpperCase()
    const observations = extractObservations(organizer)
    const organizerIndex = byUuid.get(uuid)?.organizerCount ?? 0
    const entries = observations.map(({ code, populationUuid, raw }) => ({
      organizer: organizerIndex, code, populationUuid, raw,
    }))

    const repeatedCodes = new Set<PopulationCode>()
    const seenCodes = new Set<PopulationCode>()
    for (const obs of observations) {
      if (seenCodes.has(obs.code)) repeatedCodes.add(obs.code)
      seenCodes.add(obs.code)
    }
    const populations: PopulationCounts = {}
    const rawValues: Partial<Record<PopulationCode, string>> = {}
    const populationUuids: Partial<Record<PopulationCode, string>> = {}
    const observationTemplateIds: TemplateIdRef[] = []
    const organizerNotes: string[] = []

    for (const obs of observations) {
      if (repeatedCodes.has(obs.code)) continue
      if (obs.raw !== null) rawValues[obs.code] = obs.raw
      else organizerNotes.push(`${obs.code} observation has no readable integer value.`)
      if (obs.value !== null) populations[obs.code] = obs.value
      if (obs.value === null && obs.raw !== null) {
        organizerNotes.push(`${obs.code} value "${obs.raw}" is not an integer.`)
      }
      if (obs.populationUuid) populationUuids[obs.code] = obs.populationUuid
      mergeTemplateIds(observationTemplateIds, obs.templateIds)
    }

    if (repeatedCodes.size) organizerNotes.push(`Repeated population codes: ${[...repeatedCodes].join(', ')}. Counts are ambiguous.`)

    if (observations.length === 0) {
      organizerNotes.push('No population observations (IPOP/IPP/DENOM/NUMER/DENEX/DENEXCEP) found in organizer.')
    }

    const existing = byUuid.get(uuid)
    if (existing) {
      existing.organizerCount += 1
      existing.observations?.push(...entries)
      existing.populationSets.push(populations)
      existing.ambiguous = true
      existing.notes.push(
        `Multiple measure organizers (${existing.organizerCount}) share this eMeasureUuid; likely multiple strata or populations. Counts are kept separate and not summed.`,
      )
      // Surface raw values and population UUIDs only if they do not conflict; validator checks ambiguity separately.
      for (const [k, v] of Object.entries(rawValues) as [PopulationCode, string][]) {
        if (!(k in existing.rawValues)) existing.rawValues[k] = v
      }
      for (const [k, v] of Object.entries(populationUuids) as [PopulationCode, string][]) {
        if (!(k in existing.populationUuids)) existing.populationUuids[k] = v
      }
      existing.populationUuidCount = Object.keys(existing.populationUuids).length
      existing.hasPopulationUuid = existing.populationUuidCount > 0
      mergeTemplateIds(existing.organizerTemplateIds, organizerTemplateIds)
      mergeTemplateIds(existing.observationTemplateIds, observationTemplateIds)
    } else {
      const populationUuidCount = Object.keys(populationUuids).length
      const measure: ParsedMeasure = {
        eMeasureUuid: uuid,
        rawUuid,
        organizerCount: 1,
        populations,
        observations: entries,
        populationSets: [populations],
        ambiguous: repeatedCodes.size > 0,
        notes: organizerNotes,
        rawValues,
        populationUuids,
        populationUuidCount,
        hasPopulationUuid: populationUuidCount > 0,
        organizerTemplateIds,
        observationTemplateIds,
      }
      byUuid.set(uuid, measure)
      measures.push(measure)
    }
  }

  return measures
}

function extractSectionReportingPeriod(section: Element): ReportingPeriod | undefined {
  for (const act of elementsNamed(section, 'act')) {
    if (!actHasReportingParamsTemplate(act)) continue
    const range = readEffectiveTime(act)
    if (range) return range
  }
  return undefined
}

function extractRefDocument(organizer: Element): { measureId: string | null; title: string | null } {
  for (const ref of directChildren(organizer, 'reference')) {
    for (const extDoc of directChildren(ref, 'externalDocument')) {
      let measureId: string | null = null
      for (const id of directChildren(extDoc, 'id')) {
        const ext = attr(id, 'extension')?.trim()
        if (ext) {
          measureId = ext
          break
        }
      }
      const textEl = firstDirectChild(extDoc, 'text')
      const title = textEl ? textOf(textEl) || null : null
      if (measureId !== null || title !== null) return { measureId, title }
    }
  }
  return { measureId: null, title: null }
}

function hasTemplateRoot(el: Element, root: string): boolean {
  return directChildren(el, 'templateId').some((t) => attr(t, 'root')?.trim() === root)
}

function extractPiAggregateCount(obs: Element): number | undefined {
  for (const rel of directChildren(obs, 'entryRelationship')) {
    for (const childObs of directChildren(rel, 'observation')) {
      if (!hasTemplateRoot(childObs, CMS_TEMPLATE_ROOTS.piAggregateCount)) continue
      const parsed = parseIntStrict(observationRawValue(childObs))
      if (parsed !== null) return parsed
    }
  }
  // Fallback: direct observation value in simplified XML.
  const direct = parseIntStrict(observationRawValue(obs))
  return direct !== null ? direct : undefined
}

function extractMeasurePerformed(organizer: Element): { valueBool: boolean | null; rawValue?: string } {
  for (const obs of elementsNamed(organizer, 'observation')) {
    if (!hasTemplateRoot(obs, CMS_TEMPLATE_ROOTS.measurePerformed)) continue
    const valueChild = firstDirectChild(obs, 'value')
    const raw = attr(valueChild, 'code')?.trim() ?? attr(valueChild, 'value')?.trim() ?? null
    if (raw === null || raw.length === 0) return { valueBool: null }
    const upper = raw.toUpperCase()
    if (upper === 'Y' || upper === 'TRUE') return { valueBool: true, rawValue: raw }
    if (upper === 'N' || upper === 'FALSE') return { valueBool: false, rawValue: raw }
    return { valueBool: null, rawValue: raw }
  }
  return { valueBool: null }
}

function extractPiSection(doc: Element, warnings: string[]): {
  present: boolean
  measures: ParsedPiMeasure[]
  reportingPeriod?: ReportingPeriod
} {
  let present = false
  let reportingPeriod: ReportingPeriod | undefined
  const measures: ParsedPiMeasure[] = []

  for (const section of elementsNamed(doc, 'section')) {
    if (!hasTemplateRoot(section, CMS_TEMPLATE_ROOTS.piSection)) continue
    present = true
    if (!reportingPeriod) reportingPeriod = extractSectionReportingPeriod(section)

    for (const organizer of elementsNamed(section, 'organizer')) {
      const templateIds = extractTemplateIds(organizer)
      const propRef = templateIds.find((t) => t.root === CMS_TEMPLATE_ROOTS.piProportionOrganizer)
      const boolRef = templateIds.find((t) => t.root === CMS_TEMPLATE_ROOTS.piMeasurePerformedOrganizer)
      if (!propRef && !boolRef) continue

      const ref = extractRefDocument(organizer)
      if (!ref.measureId) {
        warnings.push('PI measure organizer found without reference/externalDocument/id/@extension. It was skipped.')
        continue
      }

      if (propRef) {
        let numerator: number | undefined
        let denominator: number | undefined
        let performanceRate: number | undefined

        for (const obs of elementsNamed(organizer, 'observation')) {
          if (hasTemplateRoot(obs, CMS_TEMPLATE_ROOTS.piNumerator)) {
            numerator = extractPiAggregateCount(obs)
          } else if (hasTemplateRoot(obs, CMS_TEMPLATE_ROOTS.piDenominator)) {
            denominator = extractPiAggregateCount(obs)
          } else if (hasTemplateRoot(obs, '2.16.840.1.113883.10.20.27.3.30')) {
            const rawRate = attr(firstDirectChild(obs, 'value'), 'value')?.trim()
            if (rawRate !== undefined) {
              const num = Number.parseFloat(rawRate)
              if (Number.isFinite(num)) performanceRate = num
            }
          }
        }

        measures.push({
          measureId: ref.measureId,
          title: ref.title,
          kind: 'proportion',
          ...(numerator !== undefined ? { numerator } : {}),
          ...(denominator !== undefined ? { denominator } : {}),
          ...(performanceRate !== undefined ? { performanceRate } : {}),
          organizerTemplateRoot: propRef.root,
          organizerTemplateExtension: propRef.extension,
        })
      } else if (boolRef) {
        const performed = extractMeasurePerformed(organizer)
        measures.push({
          measureId: ref.measureId,
          title: ref.title,
          kind: 'boolean',
          valueBool: performed.valueBool,
          ...(performed.rawValue !== undefined ? { rawValue: performed.rawValue } : {}),
          organizerTemplateRoot: boolRef.root,
          organizerTemplateExtension: boolRef.extension,
        })
      }
    }
  }

  return { present, measures, reportingPeriod }
}

function extractIaSection(doc: Element, warnings: string[]): {
  present: boolean
  measures: ParsedIaMeasure[]
  reportingPeriod?: ReportingPeriod
} {
  let present = false
  let reportingPeriod: ReportingPeriod | undefined
  const measures: ParsedIaMeasure[] = []

  for (const section of elementsNamed(doc, 'section')) {
    if (!hasTemplateRoot(section, CMS_TEMPLATE_ROOTS.iaSection)) continue
    present = true
    if (!reportingPeriod) reportingPeriod = extractSectionReportingPeriod(section)

    for (const organizer of elementsNamed(section, 'organizer')) {
      const templateIds = extractTemplateIds(organizer)
      const iaRef = templateIds.find((t) => t.root === CMS_TEMPLATE_ROOTS.iaMeasureOrganizer)
      if (!iaRef) continue

      const ref = extractRefDocument(organizer)
      if (!ref.measureId) {
        warnings.push('IA measure organizer found without reference/externalDocument/id/@extension. It was skipped.')
        continue
      }

      const performed = extractMeasurePerformed(organizer)
      measures.push({
        measureId: ref.measureId,
        title: ref.title,
        valueBool: performed.valueBool,
        ...(performed.rawValue !== undefined ? { rawValue: performed.rawValue } : {}),
        organizerTemplateRoot: iaRef.root,
        organizerTemplateExtension: iaRef.extension,
      })
    }
  }

  return { present, measures, reportingPeriod }
}

export function parseQrda(xml: string): ParsedQrda {
  const sourceLength = typeof xml === 'string' ? xml.length : 0
  const base: ParsedQrda = {
    ok: false,
    qrdaTemplateIds: [],
    documentTemplateIds: [],
    sectionTemplateIds: [],
    sectionTemplates: [],
    hasReportingParametersAct: false,
    programName: null,
    ehrCertificationId: null,
    ehrCertIdOidSource: 'none',
    npi: null,
    tin: null,
    measures: [],
    piSectionPresent: false,
    piMeasures: [],
    iaSectionPresent: false,
    iaMeasures: [],
    warnings: [],
    sourceLength,
  }

  try {
    if (typeof xml !== 'string' || xml.trim().length === 0) {
      const error: ParseError = {
        code: 'XML_EMPTY',
        message: 'The file is empty. Load a QRDA-III XML file.',
      }
      return { ...base, error }
    }

    if (typeof DOMParser === 'undefined') {
      const error: ParseError = {
        code: 'PARSER_UNAVAILABLE',
        message: 'DOMParser is not available in this environment.',
      }
      return { ...base, error }
    }

    // Strip a UTF-8 BOM if present before parsing.
    const cleaned = xml.charCodeAt(0) === 0xfeff ? xml.slice(1) : xml
    const dom = new DOMParser().parseFromString(cleaned, 'application/xml')

    const parserErrors = elementsNamed(dom, 'parsererror')
    if (
      parserErrors.length > 0 ||
      !dom.documentElement ||
      dom.documentElement.localName === 'parsererror'
    ) {
      const detail = parserErrors[0] ? textOf(parserErrors[0]).slice(0, 400) : 'Unknown XML parser error'
      const error: ParseError = {
        code: 'XML_MALFORMED',
        message: 'The XML is not well-formed and cannot be parsed.',
        detail,
      }
      return { ...base, error }
    }

    const root = dom.documentElement
    if (!root) {
      const error: ParseError = {
        code: 'XML_NO_ROOT',
        message: 'The XML document has no root element.',
      }
      return { ...base, error }
    }

    const warnings: string[] = []
    const documentTemplateIds = extractTemplateIds(root)
    const qrdaTemplateIds = documentTemplateIds.map((t) => t.root)

    const sectionTemplates = extractSectionTemplates(root)
    const period = extractReportingPeriod(root)
    if (period.fromFallback) {
      warnings.push(
        'Reporting period came from the Reporting Parameters section because documentationOf/serviceEvent/effectiveTime was absent.',
      )
    }

    const programName = extractProgramName(root)
    const cert = extractEhrCertificationId(root)
    const { npi, tin } = extractProviderIds(root)
    const measures = extractMeasures(root, warnings)
    const piSection = extractPiSection(root, warnings)
    const iaSection = extractIaSection(root, warnings)

    if (measures.length === 0) {
      warnings.push(
        'No QRDA-III measure organizers (templateId 2.16.840.1.113883.10.20.27.3.17 or 2.16.840.1.113883.10.20.27.3.1) were found.',
      )
    }

    return {
      ok: true,
      rootLocalName: root.localName,
      namespaceUri: root.namespaceURI,
      qrdaTemplateIds,
      documentTemplateIds,
      sectionTemplateIds: sectionTemplates.ids,
      sectionTemplates: sectionTemplates.refs,
      reportingPeriod: period.low || period.high ? { low: period.low, high: period.high } : undefined,
      reportingPeriodSource: period.source,
      hasReportingParametersAct: period.hasReportingParametersAct,
      programName,
      mvpPresent: elementsNamed(root, 'id').some((id) => attr(id, 'root')?.trim() === '2.16.840.1.113883.3.249.5.6') || directChildren(root, 'participant').some((p) => attr(p, 'typeCode')?.trim() === 'TRC'),
      ehrCertificationId: cert.id,
      ehrCertIdOidSource: cert.source,
      npi,
      tin,
      measures,
      piSectionPresent: piSection.present,
      piMeasures: piSection.measures,
      ...(piSection.reportingPeriod ? { piReportingPeriod: piSection.reportingPeriod } : {}),
      iaSectionPresent: iaSection.present,
      iaMeasures: iaSection.measures,
      ...(iaSection.reportingPeriod ? { iaReportingPeriod: iaSection.reportingPeriod } : {}),
      warnings,
      sourceLength,
    }
  } catch (err) {
    const error: ParseError = {
      code: 'XML_MALFORMED',
      message: 'The XML could not be parsed.',
      detail: err instanceof Error ? err.message : String(err),
    }
    return { ...base, error }
  }
}
