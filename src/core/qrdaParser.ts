import {
  CMS_TEMPLATE_ROOTS,
  POPULATION_CODES,
  type ParseError,
  type ParsedMeasure,
  type ParsedQrda,
  type PopulationCode,
  type PopulationCounts,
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

interface ExtractedObservation {
  code: PopulationCode
  raw: string | null
  value: number | null
  source: 'direct' | 'nested-assertion'
}

/**
 * Extracts population observations from one measure organizer.
 * Supports:
 *  1. Simplified direct form: observation/code[@code="DENOM"] + value/@value
 *  2. CMS nested form: observation (ASSERTION) / value[@code="DENOM"]
 *     -> entryRelationship/observation (MSRAGG) / value/@value
 */
function extractObservations(organizer: Element, warnings: string[]): ExtractedObservation[] {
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
      })
    }
  }

  // Flag duplicate codes within a single organizer; the caller keeps the last.
  const seen = new Set<string>()
  for (const r of results) {
    if (seen.has(r.code)) {
      warnings.push(`Duplicate ${r.code} observation in one measure organizer; the last value is used.`)
    }
    seen.add(r.code)
  }

  return results
}

function extractReportingPeriod(doc: Element): { low?: string; high?: string; fromFallback: boolean } {
  for (const docOf of elementsNamed(doc, 'documentationOf')) {
    for (const svc of elementsNamed(docOf, 'serviceEvent')) {
      const eff = firstDirectChild(svc, 'effectiveTime')
      if (!eff) continue
      const low = attr(firstDirectChild(eff, 'low'), 'value')?.trim() || undefined
      const high = attr(firstDirectChild(eff, 'high'), 'value')?.trim() || undefined
      if (low || high) return { low, high, fromFallback: false }
    }
  }

  // Fallback used by some real CMS QRDA-III exports: an effectiveTime inside the
  // reporting-parameters section (template .2.1).
  for (const section of elementsNamed(doc, 'section')) {
    const hasReportingParamTemplate = directChildren(section, 'templateId').some(
      (t) => attr(t, 'root') === CMS_TEMPLATE_ROOTS.reportingParametersSection,
    )
    if (!hasReportingParamTemplate) continue
    for (const eff of elementsNamed(section, 'effectiveTime')) {
      const low = attr(firstDirectChild(eff, 'low'), 'value')?.trim() || undefined
      const high = attr(firstDirectChild(eff, 'high'), 'value')?.trim() || undefined
      if (low || high) return { low, high, fromFallback: true }
    }
  }

  return { fromFallback: false }
}

function extractEhrCertificationId(doc: Element): string | null {
  for (const participant of elementsNamed(doc, 'participant')) {
    if (attr(participant, 'typeCode') !== 'DEV') continue
    for (const id of elementsNamed(participant, 'id')) {
      if (attr(id, 'root') !== CMS_TEMPLATE_ROOTS.ehrCertificationIdRoot) continue
      const ext = attr(id, 'extension')?.trim()
      if (ext) return ext
    }
  }
  return null
}

function extractSectionTemplateIds(doc: Element): string[] {
  const ids = new Set<string>()
  for (const section of elementsNamed(doc, 'section')) {
    for (const t of directChildren(section, 'templateId')) {
      const root = attr(t, 'root')?.trim()
      if (!root) continue
      if (root.startsWith('2.16.840.1.113883.10.20.27.2.')) ids.add(root)
    }
  }
  return [...ids]
}

function extractMeasures(doc: Element, warnings: string[]): ParsedMeasure[] {
  const measures: ParsedMeasure[] = []
  const byUuid = new Map<string, ParsedMeasure>()
  const organizers = elementsNamed(doc, 'organizer')

  for (const organizer of organizers) {
    const hasMeasureTemplate = directChildren(organizer, 'templateId').some(
      (t) => attr(t, 'root') === CMS_TEMPLATE_ROOTS.measureReferenceOrganizer,
    )
    if (!hasMeasureTemplate) continue

    let rawUuid: string | null = null
    for (const extDoc of elementsNamed(organizer, 'externalDocument')) {
      for (const id of elementsNamed(extDoc, 'id')) {
        if (attr(id, 'root') === CMS_TEMPLATE_ROOTS.eMeasureIdRoot) {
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
    const observations = extractObservations(organizer, warnings)

    const populations: PopulationCounts = {}
    const rawValues: Partial<Record<PopulationCode, string>> = {}
    const organizerNotes: string[] = []

    for (const obs of observations) {
      if (obs.raw !== null) rawValues[obs.code] = obs.raw
      else organizerNotes.push(`${obs.code} observation has no readable integer value.`)
      if (obs.value !== null) populations[obs.code] = obs.value
      if (obs.value === null && obs.raw !== null) {
        organizerNotes.push(`${obs.code} value "${obs.raw}" is not an integer.`)
      }
      // IPOP (current) and IPP (legacy) both describe the initial population.
      if (obs.code === 'IPOP' || obs.code === 'IPP') {
        // keep both if both are present; scorer prefers IPOP
      }
    }

    if (observations.length === 0) {
      organizerNotes.push('No population observations (IPOP/IPP/DENOM/NUMER/DENEX/DENEXCEP) found in organizer.')
    }

    const existing = byUuid.get(uuid)
    if (existing) {
      existing.organizerCount += 1
      existing.populationSets.push(populations)
      existing.ambiguous = true
      existing.notes.push(
        `Multiple measure organizers (${existing.organizerCount}) share this eMeasureUuid; likely multiple strata or populations. Counts are kept separate and not summed.`,
      )
      // Surface raw values only if they do not conflict; validator checks ambiguity separately.
      for (const [k, v] of Object.entries(rawValues) as [PopulationCode, string][]) {
        if (!(k in existing.rawValues)) existing.rawValues[k] = v
      }
    } else {
      const measure: ParsedMeasure = {
        eMeasureUuid: uuid,
        rawUuid,
        organizerCount: 1,
        populations,
        populationSets: [populations],
        ambiguous: false,
        notes: organizerNotes,
        rawValues,
      }
      byUuid.set(uuid, measure)
      measures.push(measure)
    }
  }

  return measures
}

export function parseQrda(xml: string): ParsedQrda {
  const sourceLength = typeof xml === 'string' ? xml.length : 0
  const base: ParsedQrda = {
    ok: false,
    qrdaTemplateIds: [],
    sectionTemplateIds: [],
    ehrCertificationId: null,
    measures: [],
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
    const qrdaTemplateIds = directChildren(root, 'templateId')
      .map((t) => attr(t, 'root')?.trim())
      .filter((v): v is string => Boolean(v))

    const sectionTemplateIds = extractSectionTemplateIds(root)
    const period = extractReportingPeriod(root)
    if (period.fromFallback) {
      warnings.push(
        'Reporting period came from the Reporting Parameters section because documentationOf/serviceEvent/effectiveTime was absent.',
      )
    }

    const ehrCertificationId = extractEhrCertificationId(root)
    const measures = extractMeasures(root, warnings)

    if (measures.length === 0) {
      warnings.push('No QRDA-III measure organizers (templateId 2.16.840.1.113883.10.20.27.3.1) were found.')
    }

    return {
      ok: true,
      rootLocalName: root.localName,
      namespaceUri: root.namespaceURI,
      qrdaTemplateIds,
      sectionTemplateIds,
      reportingPeriod: period.low || period.high ? { low: period.low, high: period.high } : undefined,
      ehrCertificationId,
      measures,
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
