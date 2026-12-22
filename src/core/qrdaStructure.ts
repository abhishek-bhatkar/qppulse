import { ParseOption, XmlBufferInputProvider, XmlDocument, XsdValidator, xmlRegisterInputProvider } from 'libxml2-wasm'
import { checks, namespaces, schemas } from './cms/structure.json'

export interface StructureResult {
  errors: string[]
  warnings: string[]
  conversionIssues?: string[]
  organizerCount?: number
}

const buffers = Object.fromEntries(Object.entries(schemas).map(([name, text]) =>
  [name, Uint8Array.from(new TextEncoder().encode(text))],
))
xmlRegisterInputProvider(new XmlBufferInputProvider(buffers))
const schema = XsdValidator.fromDoc(XmlDocument.fromString(schemas['CDA_SDTC.xsd']))

export function validateStructure(xml: string): StructureResult {
  const result: StructureResult = { errors: [], warnings: [] }
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return { ...result, errors: ['DOCTYPE and entity declarations are unsupported.'] }
  const doc = XmlDocument.fromString(xml, { option: ParseOption.XML_PARSE_NONET })
  try {
    try {
      schema.validate(doc)
    } catch {
      result.errors.push('The XML does not match the CMS CDA schema.')
    }
    for (const { phase, query, message, id } of checks) {
      const count = doc.find(query, namespaces).length
      if (count) {
        const issues = phase === 'errors' ? result.errors : result.warnings
        issues.push(`${id} (${count}): ${message}`)
      }
    }
    if (result.errors.length) return result

    const count = (path: string) => doc.find(path, namespaces).length
    const issues: string[] = []
    const performer = '/cda:ClinicalDocument/cda:documentationOf/cda:serviceEvent/cda:performer'
    const entity = performer + '/cda:assignedEntity'
    if (count(performer) !== 1 || count(entity) !== 1 ||
        count(entity + "/cda:id[@root='2.16.840.1.113883.4.6']") !== 1 ||
        count(entity + "/cda:representedOrganization/cda:id[@root='2.16.840.1.113883.4.2']") !== 1) {
      issues.push('Include exactly one clinician with one NPI and one TIN.')
    }
    if (count("//cda:id[@root='2.16.840.1.113883.3.249.7']") !== 1 ||
        count("//cda:id[@root='2.16.840.1.113883.3.2074.1']") !== 1) {
      issues.push('Include one reporting program and one CMS EHR certification ID.')
    }
    const period = '//cda:section/cda:entry/cda:act/cda:effectiveTime'
    if (count(period) !== 1 || count(period + "[cda:low/@value='20260101' and cda:high/@value='20261231']") !== 1) {
      issues.push('Include one explicit full-year 2026 reporting period in the Quality section.')
    }
    const organizerCount = count('//cda:organizer')
    if (count('//cda:section') !== 1 || count("//cda:section[cda:code/@code='55186-1']/cda:entry/cda:organizer") !== organizerCount) {
      issues.push('Only a single Quality section with one organizer per measure can be converted.')
    }
    if (count("//cda:organizer/cda:component/cda:observation[cda:code/@code='ASSERTION'][count(cda:entryRelationship/cda:observation[cda:code/@code='MSRAGG']) != 1]")) {
      issues.push('Each Quality population must have a single aggregate count.')
    }
    return { ...result, conversionIssues: issues, organizerCount }
  } finally {
    doc.dispose()
  }
}
