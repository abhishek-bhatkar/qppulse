import { useEffect, useState } from 'react'
import type { Plan, SearchInput } from '../core/optimizer'
import { fmtComposite } from '../lib/format'

interface Props {
  search: SearchInput
  target: number
  onApply: (next: SearchInput['adjustments']) => void
}

export function TargetPlan({ search, target, onApply }: Props) {
  const [request, setRequest] = useState<SearchInput>()
  const [result, setResult] = useState<Plan | 'error'>()
  const active = request === search
  useEffect(() => {
    if (!active) return
    const worker = new Worker(new URL('../core/optimizer.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent<Plan>) => {
      setResult(event.data)
      worker.terminate()
    }
    worker.onerror = () => {
      setResult('error')
      worker.terminate()
    }
    worker.postMessage(search)
    return () => worker.terminate()
  }, [active, search])

  return (
    <section id="target-planner" tabIndex={-1} className="scroll-mt-24 no-print space-y-2 bg-clinical-50 p-3 text-sm text-ink-900" aria-label="Target planner">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>Fewest additional care gaps</strong>
        <button className="btn-primary text-xs" type="button" aria-expanded={active} onClick={() => {
          setResult(undefined)
          setRequest(active ? undefined : search)
        }}>
          {active ? (result ? 'Close' : 'Cancel') : `Find my path to ${target}`}
        </button>
      </div>
      {active && <div role="status" className="space-y-1">
        {!result ? 'Comparing measure combinations…'
          : result === 'error' ? 'Search failed. Close and retry.'
          : result.status === 'unsupported' ? 'Minimum unknown. Search supports up to 2,048 additional gaps and requires consistent measure types for duplicate IDs.'
          : result.status === 'unreachable' ? `Closing all modeled gaps reaches only ${fmtComposite(result.maximum)} under current assumptions.`
          : result.status === 'found' ? <>
            <p><strong>{result.count} {result.count === 1 ? 'closure' : 'closures'} minimum</strong> · Projected score {fmtComposite(result.projected)}</p>
            <ul>{result.steps.map(step => <li key={step.key}>Measure {step.label} · +{step.extra}</li>)}</ul>
            <p className="text-xs">Counts gaps across measures. One patient may have several gaps.</p>
            <button type="button" className="btn-emerald text-xs" onClick={() => onApply(result.adjustments)}>Simulate plan</button>
          </> : 'Target already reached.'}
      </div>}
    </section>
  )
}
