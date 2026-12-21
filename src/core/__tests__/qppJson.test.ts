import { describe, expect, it } from 'vitest'
import { buildQppJson, mapProgramNameAndEntity } from '../qppJson'
import { parseQrda } from '../qrdaParser'
import { validateQrda } from '../validator'
import { cmsData, sampleXml } from './fixtures'

const AT_RISK_OFFICIAL_CMS_QPP_JSON = {
  performanceYear: 2026,
  entityType: 'individual',
  nationalProviderIdentifier: '1234567893',
  taxpayerIdentificationNumber: '123456789',
  measurementSets: [
    {
      category: 'quality',
      submissionMethod: 'electronicHealthRecord',
      cehrtId: '0015E00DEMO0001',
      measurements: [
        {
          measureId: '001',
          value: {
            isEndToEndReported: true,
            performanceMet: 20,
            eligiblePopulationExclusion: 0,
            performanceNotMet: 0,
            eligiblePopulation: 20,
          },
        },
        {
          measureId: '005',
          value: {
            isEndToEndReported: true,
            performanceMet: 36,
            performanceNotMet: 4,
            eligiblePopulation: 40,
            eligiblePopulationExclusion: 0,
            eligiblePopulationException: 0,
          },
        },
        {
          measureId: '130',
          value: {
            isEndToEndReported: true,
            performanceMet: 50,
            eligiblePopulationException: 0,
            performanceNotMet: 0,
            eligiblePopulation: 50,
          },
        },
        {
          measureId: '134',
          value: {
            isEndToEndReported: true,
            performanceMet: 35,
            eligiblePopulationExclusion: 0,
            eligiblePopulationException: 0,
            performanceNotMet: 15,
            eligiblePopulation: 50,
          },
        },
        {
          measureId: '236',
          value: {
            isEndToEndReported: true,
            performanceMet: 40,
            eligiblePopulationExclusion: 0,
            performanceNotMet: 10,
            eligiblePopulation: 50,
          },
        },
        {
          measureId: '374',
          value: {
            isEndToEndReported: true,
            performanceMet: 39,
            performanceNotMet: 11,
            eligiblePopulation: 50,
          },
        },
        {
          measureId: '377',
          value: {
            isEndToEndReported: true,
            performanceMet: 0,
            eligiblePopulationExclusion: 0,
            performanceNotMet: 20,
            eligiblePopulation: 20,
          },
        },
      ],
      programName: 'mips',
      performanceStart: '2026-01-01',
      performanceEnd: '2026-12-31',
      source: 'qrda3',
    },
  ],
}

const HIGH_PERFORMER_OFFICIAL_CMS_QPP_JSON = {
  performanceYear: 2026,
  entityType: 'individual',
  nationalProviderIdentifier: '1234567893',
  taxpayerIdentificationNumber: '123456789',
  measurementSets: [
    {
      category: 'quality',
      submissionMethod: 'electronicHealthRecord',
      cehrtId: '0015E00DEMO0001',
      measurements: [
        {
          measureId: '001',
          value: {
            isEndToEndReported: true,
            performanceMet: 4,
            eligiblePopulationExclusion: 0,
            performanceNotMet: 36,
            eligiblePopulation: 40,
          },
        },
        {
          measureId: '005',
          value: {
            isEndToEndReported: true,
            performanceMet: 38,
            performanceNotMet: 2,
            eligiblePopulation: 40,
            eligiblePopulationExclusion: 0,
            eligiblePopulationException: 0,
          },
        },
        {
          measureId: '008',
          value: {
            isEndToEndReported: true,
            performanceMet: 40,
            performanceNotMet: 0,
            eligiblePopulation: 40,
            eligiblePopulationExclusion: 0,
            eligiblePopulationException: 0,
          },
        },
        {
          measureId: '130',
          value: {
            isEndToEndReported: true,
            performanceMet: 50,
            eligiblePopulationException: 0,
            performanceNotMet: 0,
            eligiblePopulation: 50,
          },
        },
        {
          measureId: '236',
          value: {
            isEndToEndReported: true,
            performanceMet: 44,
            eligiblePopulationExclusion: 0,
            performanceNotMet: 6,
            eligiblePopulation: 50,
          },
        },
        {
          measureId: '318',
          value: {
            isEndToEndReported: true,
            performanceMet: 50,
            eligiblePopulationExclusion: 0,
            performanceNotMet: 0,
            eligiblePopulation: 50,
          },
        },
        {
          measureId: '374',
          value: {
            isEndToEndReported: true,
            performanceMet: 48,
            performanceNotMet: 2,
            eligiblePopulation: 50,
          },
        },
        {
          measureId: '378',
          value: {
            isEndToEndReported: true,
            performanceMet: 0,
            eligiblePopulationExclusion: 0,
            performanceNotMet: 40,
            eligiblePopulation: 40,
          },
        },
      ],
      programName: 'mips',
      performanceStart: '2026-01-01',
      performanceEnd: '2026-12-31',
      source: 'qrda3',
    },
  ],
}

const COMPLETE_WITH_PI_IA_OFFICIAL_CMS_QPP_JSON = {
  performanceYear: 2026,
  entityType: 'individual',
  nationalProviderIdentifier: '1234567893',
  taxpayerIdentificationNumber: '123456789',
  measurementSets: [
    ...AT_RISK_OFFICIAL_CMS_QPP_JSON.measurementSets,
    {
      category: 'pi',
      submissionMethod: 'electronicHealthRecord',
      cehrtId: '0015E00DEMO0001',
      measurements: [
        { measureId: 'PI_EP_1', value: { numerator: 170, denominator: 200 } },
        { measureId: 'PI_EP_2_EX_1', value: true },
        { measureId: 'PI_HIE_5', value: true },
        { measureId: 'PI_PEA_1', value: { numerator: 380, denominator: 500 } },
        { measureId: 'PI_PHCDRR_1_PROD', value: true },
        { measureId: 'PI_PHCDRR_3', value: true },
        { measureId: 'PI_PHCDRR_4', value: true },
        { measureId: 'PI_PPHI_1', value: true },
        { measureId: 'PI_PPHI_2', value: true },
        { measureId: 'PI_INFBLO_1', value: true },
      ],
      programName: 'mips',
      performanceStart: '2026-01-01',
      performanceEnd: '2026-06-30',
      source: 'qrda3',
    },
    {
      category: 'ia',
      submissionMethod: 'electronicHealthRecord',
      measurements: [
        { measureId: 'IA_EPA_3', value: true },
        { measureId: 'IA_CC_10', value: true },
      ],
      programName: 'mips',
      performanceStart: '2026-01-01',
      performanceEnd: '2026-04-30',
      source: 'qrda3',
    },
  ],
}

describe('buildQppJson', () => {
  const data = cmsData

  it('matches official CMSgov/qpp-conversion-tool output for at-risk-primary-care.xml', () => {
    const parsed = parseQrda(sampleXml('at-risk-primary-care.xml'))
    const findings = validateQrda(parsed, data, { completenessPercent: 100 })
    const result = buildQppJson(parsed, data, { findings })

    expect(result.payload).toEqual(AT_RISK_OFFICIAL_CMS_QPP_JSON)
    expect(result.warnings).toEqual([])
    expect(result.skippedMeasures).toEqual([])
    expect(result.isSubmissionReady).toBe(false)
  })

  it('matches official CMSgov/qpp-conversion-tool output for high-performer.xml', () => {
    const parsed = parseQrda(sampleXml('high-performer.xml'))
    const findings = validateQrda(parsed, data, { completenessPercent: 100 })
    const result = buildQppJson(parsed, data, { findings })

    expect(result.payload).toEqual(HIGH_PERFORMER_OFFICIAL_CMS_QPP_JSON)
    expect(result.warnings).toEqual([])
    expect(result.skippedMeasures).toEqual([])
    expect(result.isSubmissionReady).toBe(false)
  })

  it('applies simulated care-gap closures cleanly without mutating baseline', () => {
    const parsed = parseQrda(sampleXml('at-risk-primary-care.xml'))
    const m377Index = parsed.measures.findIndex(
      (m) => data.measures[m.eMeasureUuid]?.measureId === '377',
    )
    const m377Key = `${parsed.measures[m377Index].eMeasureUuid}#${m377Index}`
    const simulated = buildQppJson(parsed, data, { adjustments: { [m377Key]: 1 } })
    const baseline = buildQppJson(parsed, data)

    const simQuality = simulated.payload.measurementSets[0]
    const baseQuality = baseline.payload.measurementSets[0]
    expect(simQuality.category).toBe('quality')
    expect(baseQuality.category).toBe('quality')
    if (simQuality.category !== 'quality' || baseQuality.category !== 'quality') return

    const sim377 = simQuality.measurements.find((m) => m.measureId === '377')
    const base377 = baseQuality.measurements.find((m) => m.measureId === '377')

    expect(sim377?.value.performanceMet).toBe(1)
    expect(sim377?.value.performanceNotMet).toBe(19)
    expect(base377?.value.performanceMet).toBe(0)
    expect(base377?.value.performanceNotMet).toBe(20)
  })

  it('matches official CMSgov/qpp-conversion-tool output for complete-with-pi-ia.xml', () => {
    const parsed = parseQrda(sampleXml('complete-with-pi-ia.xml'))
    const findings = validateQrda(parsed, data, { completenessPercent: 100 })
    const result = buildQppJson(parsed, data, { findings })

    expect(result.payload).toEqual(COMPLETE_WITH_PI_IA_OFFICIAL_CMS_QPP_JSON)
    expect(result.warnings).toEqual([])
    expect(result.skippedMeasures).toEqual([])
    expect(result.isSubmissionReady).toBe(false)
    const iaSet = result.payload.measurementSets.find((s) => s.category === 'ia')
    expect(iaSet).toBeDefined()
    expect(iaSet && 'cehrtId' in iaSet).toBe(false)
  })

  it('skips unknown GUIDs and reports warnings on submission-blockers.xml', () => {
    const parsed = parseQrda(sampleXml('submission-blockers.xml'))
    const findings = validateQrda(parsed, data, { completenessPercent: 100 })
    const result = buildQppJson(parsed, data, { findings })

    expect(result.isSubmissionReady).toBe(false)
    expect(result.skippedMeasures).toHaveLength(1)
    expect(result.skippedMeasures[0].uuid).toBe('AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE')
    const qSet = result.payload.measurementSets[0]
    expect(qSet.category === 'quality' && qSet.cehrtId).toBeUndefined()
    expect(result.warnings.some((w) => w.includes('CEHRT'))).toBe(true)
    expect(result.warnings.some((w) => w.includes('skipped'))).toBe(true)
  })

  it('warns on PI/IA period fallback and duplicate PI/IA measure IDs (last wins)', () => {
    const parsed = parseQrda(sampleXml('complete-with-pi-ia.xml'))
    const mutated = {
      ...parsed,
      piReportingPeriod: undefined,
      iaReportingPeriod: undefined,
      piMeasures: [
        ...parsed.piMeasures,
        {
          measureId: 'PI_EP_2_EX_1',
          title: null,
          kind: 'boolean' as const,
          valueBool: false,
          organizerTemplateRoot: '2.16.840.1.113883.10.20.27.3.29',
          organizerTemplateExtension: '2016-09-01',
        },
      ],
      iaMeasures: [
        ...parsed.iaMeasures,
        {
          measureId: 'IA_EPA_3',
          title: null,
          valueBool: false,
          organizerTemplateRoot: '2.16.840.1.113883.10.20.27.3.33',
          organizerTemplateExtension: '2016-09-01',
        },
      ],
    }

    const result = buildQppJson(mutated, data)
    expect(result.isSubmissionReady).toBe(false)
    expect(result.warnings.some((w) => w.includes('PI section is missing its own reporting period'))).toBe(true)
    expect(result.warnings.some((w) => w.includes('IA section is missing its own reporting period'))).toBe(true)
    expect(result.warnings.some((w) => w.includes('Duplicate PI measure PI_EP_2_EX_1'))).toBe(true)
    expect(result.warnings.some((w) => w.includes('Duplicate IA activity IA_EPA_3'))).toBe(true)

    const piSet = result.payload.measurementSets.find((s) => s.category === 'pi')
    const iaSet = result.payload.measurementSets.find((s) => s.category === 'ia')
    expect(piSet?.category === 'pi' && piSet.measurements.filter((m) => m.measureId === 'PI_EP_2_EX_1')).toEqual([
      { measureId: 'PI_EP_2_EX_1', value: false },
    ])
    expect(iaSet?.category === 'ia' && iaSet.measurements.filter((m) => m.measureId === 'IA_EPA_3')).toEqual([
      { measureId: 'IA_EPA_3', value: false },
    ])
  })

  it('maps CMS programName values to official QPP program and entityType pairs', () => {
    expect(mapProgramNameAndEntity('MIPS_INDIV')).toEqual({
      programName: 'mips',
      entityType: 'individual',
    })
    expect(mapProgramNameAndEntity('MIPS_GROUP')).toEqual({
      programName: 'mips',
      entityType: 'group',
    })
    expect(mapProgramNameAndEntity('MIPS_VIRTUALGROUP')).toEqual({
      programName: 'mips',
      entityType: 'virtualGroup',
    })
    expect(mapProgramNameAndEntity(null)).toBeNull()
  })
})
