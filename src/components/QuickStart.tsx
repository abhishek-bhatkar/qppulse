import { useState } from 'react'

const preference = 'qppulse.quickStart.dismissed'

export function QuickStart({ target, reached }: { target: number; reached: boolean }) {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(preference) !== 'yes'
    } catch {
      return true
    }
  })

  function toggle() {
    setOpen(!open)
    try {
      if (open) localStorage.setItem(preference, 'yes')
      else localStorage.removeItem(preference)
    } catch {
      // Private browsing may only allow an in-memory preference.
    }
  }

  return (
    <section className="no-print text-xs text-ink-700" aria-label="Quick start">
      <button type="button" className="font-semibold text-clinical-700 hover:underline"
        aria-expanded={open} aria-controls="quick-start" onClick={toggle}>
        {open ? 'Hide quick start' : 'Show quick start'}
      </button>
      <div id="quick-start" hidden={!open} className="mt-1.5 rounded-xl border border-rule-soft bg-clinical-50 p-3 sm:p-4">
        <h2 className="font-display text-lg font-medium text-ink-900">Can this clinic reach {target} points?</h2>
        <ol className="mt-2 grid gap-3 leading-relaxed md:grid-cols-3">
          <li><strong className="block">1. Check the starting score</strong>
            The gauge shows this fictional clinic’s estimated MIPS score out of 100. Quality is one of four categories that contribute to it.</li>
          <li><strong className="block">2. Try closing a care gap</strong>
            A gap is a missed opportunity to meet a measure, such as completing an assessment.
            {' '}{reached ? 'The projected score already meets the goal.' : <>
              <a className="font-semibold text-clinical-700 underline" href="#target-planner">Open the planner</a>
              {' '}and choose “Find my path to {target}”.</>}</li>
          <li><strong className="block">3. Compare the results</strong>
            Apply a simulated change and expand “How care gaps affect the score”. Reset simulation restores the starting values.</li>
        </ol>
      </div>
    </section>
  )
}
