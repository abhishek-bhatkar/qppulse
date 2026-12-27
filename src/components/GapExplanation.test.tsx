import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { cmsData, sampleXml, UUID } from '../core/__tests__/fixtures'
import { parseQrda } from '../core/qrdaParser'
import { scoreMeasures } from '../core/scorer'
import { simulate } from '../core/simulator'
import { GapExplanation } from './GapExplanation'
import { QuickStart } from './QuickStart'

const inputs = parseQrda(sampleXml('at-risk-primary-care.xml')).measures

function explain(uuid: string, costScore: number) {
  const before = scoreMeasures(inputs, cmsData, { costScore })
  const key = before.measureScores.find(m => m.uuid === uuid)!.scoreKey
  const result = simulate(inputs, cmsData, { [key]: 1 }, { costScore })
  return renderToStaticMarkup(<GapExplanation before={before} after={result.score} measures={result.measures} />)
}

it('explains a Top 6 swap independently of the Cost estimate', () => {
  const html = explain(UUID.m377, 70)
  expect(html).toContain('71.7 to 75.3')
  expect(html).toContain('1.0 → 8.2')
  expect(html).toContain('377 replaced 001')
  expect(html).toContain('50.6 ÷ 60 × 30.0 = 25.3')
  expect(explain(UUID.m377, 30)).toContain('+3.6 pts')
})

it('describes inverse measures correctly', () => {
  expect(explain(UUID.m001, 70)).toContain('Lower is better.')
})

it('remembers dismissal and avoids linking to an unavailable planner', () => {
  expect(renderToStaticMarkup(<QuickStart target={75} reached={false} />)).toContain('Hide quick start')
  localStorage.setItem('qppulse.quickStart.dismissed', 'yes')
  try {
    const html = renderToStaticMarkup(<QuickStart target={75} reached />)
    expect(html).toContain('Show quick start')
    expect(html).not.toContain('#target-planner')
  } finally {
    localStorage.removeItem('qppulse.quickStart.dismissed')
  }
})
