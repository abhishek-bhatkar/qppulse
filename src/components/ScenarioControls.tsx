import { RotateCcw, SlidersHorizontal } from 'lucide-react'
import type { EcqmMeta, ScoreResult, ScoringOptions, ScoringWeights } from '../core/types'
import { fmtNumber } from '../lib/format'

interface ScenarioControlsProps {
  options: ScoringOptions
  meta: EcqmMeta
  score: ScoreResult
  onChange: (patch: Partial<ScoringOptions>) => void
  onReset: () => void
}

type WeightKey = keyof ScoringWeights

function RangeRow({
  id,
  label,
  hint,
  value,
  min,
  max,
  step = 1,
  suffix = '%',
  accentClass,
  onChange,
}: {
  id: string
  label: string
  hint?: string
  value: number
  min: number
  max: number
  step?: number
  suffix?: string
  accentClass: string
  onChange: (value: number) => void
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[12.5px] font-semibold text-ink-800">
          {label}
        </label>
        <span className="min-w-[46px] rounded-md border border-ink-200 bg-white px-2 py-0.5 text-right font-mono text-[11.5px] font-semibold text-ink-900">
          {value}
          {suffix}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className={`range-input mt-2 w-full ${accentClass}`}
      />
      {hint ? <p className="mt-1 text-[11px] leading-snug text-ink-500">{hint}</p> : null}
    </div>
  )
}

export function ScenarioControls({ options, meta, score, onChange, onReset }: ScenarioControlsProps) {
  const weights = options.weights
  const weightSum = weights.quality + weights.pi + weights.ia + weights.cost
  const completenessLow = options.completenessPercent < meta.dataCompletenessThreshold

  const setWeight = (key: WeightKey, value: number) => {
    onChange({ weights: { ...weights, [key]: value } })
  }

  return (
    <section className="card p-5 sm:p-6" aria-labelledby="scenario-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow flex items-center gap-1.5">
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            Scenario assumptions
          </p>
          <h2 id="scenario-heading" className="mt-1 text-[17px] font-semibold tracking-[-0.015em] text-ink-950">
            Tune the non-quality categories and weights
          </h2>
        </div>
        <button type="button" className="btn-ghost" onClick={onReset}>
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset scenario
        </button>
      </div>

      <div className="mt-4 grid gap-x-7 gap-y-5 lg:grid-cols-2">
        <div>
          <h3 className="section-label">Category scores</h3>
          <div className="mt-3 space-y-4">
            <div className="rounded-xl border border-care-200 bg-care-50/60 px-3.5 py-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[12.5px] font-semibold text-ink-900">Quality</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-ink-600">Derived live from the QRDA-III and top-6 rule.</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[16px] font-bold text-care-800">
                    {fmtNumber(score.qualityCategoryScore, 1)}
                  </span>
                  <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-care-700">
                    derived
                  </span>
                </div>
              </div>
            </div>

            <RangeRow
              id="scenario-pi"
              label="Promoting Interoperability (PI)"
              hint="Measures such as e-prescribing, health information exchange, and security risk analysis."
              value={options.piScore}
              min={0}
              max={100}
              accentClass="accent-care-600"
              onChange={(value) => onChange({ piScore: value })}
            />
            <RangeRow
              id="scenario-ia"
              label="Improvement Activities (IA)"
              hint="Activities such as care coordination, patient engagement, and clinician workflow improvements."
              value={options.iaScore}
              min={0}
              max={100}
              accentClass="accent-ink-600"
              onChange={(value) => onChange({ iaScore: value })}
            />
            <RangeRow
              id="scenario-cost"
              label="Cost performance"
              hint="Cost measures such as Medicare Spending per Beneficiary and episode-based cost measures."
              value={options.costScore}
              min={0}
              max={100}
              accentClass="accent-alert-500"
              onChange={(value) => onChange({ costScore: value })}
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <h3 className="section-label">Category weights</h3>
            <span
              className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                Math.abs(weightSum - 100) > 1e-9 ? 'bg-amber-100 text-amber-900' : 'bg-ink-100 text-ink-600'
              }`}
            >
              {weightSum}% total{Math.abs(weightSum - 100) > 1e-9 ? ' → normalized' : ''}
            </span>
          </div>
          <div className="mt-3 space-y-4">
            <RangeRow
              id="weight-quality"
              label="Quality weight"
              value={weights.quality}
              min={0}
              max={60}
              accentClass="accent-care-600"
              onChange={(value) => setWeight('quality', value)}
            />
            <RangeRow
              id="weight-pi"
              label="PI weight"
              value={weights.pi}
              min={0}
              max={60}
              accentClass="accent-care-500"
              onChange={(value) => setWeight('pi', value)}
            />
            <RangeRow
              id="weight-ia"
              label="IA weight"
              value={weights.ia}
              min={0}
              max={60}
              accentClass="accent-ink-600"
              onChange={(value) => setWeight('ia', value)}
            />
            <RangeRow
              id="weight-cost"
              label="Cost weight"
              value={weights.cost}
              min={0}
              max={60}
              accentClass="accent-alert-500"
              onChange={(value) => setWeight('cost', value)}
            />
          </div>
          <p className="mt-3 rounded-lg bg-ink-50 px-3 py-2 text-[11px] leading-relaxed text-ink-600">
            Weight sliders are relative; QPPulse normalizes them to 100% before weighting category scores. If all weights are 0,
            the default 30 / 25 / 15 / 30 mix is used.
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-4 border-t border-ink-200/70 pt-4 md:grid-cols-2">
        <div className="flex items-start justify-between gap-4 rounded-xl border border-ink-200/80 bg-ink-50/50 px-3.5 py-3">
          <div className="min-w-0">
            <label htmlFor="small-practice-toggle" className="text-[12.5px] font-semibold text-ink-900">
              Small practice (1–15 clinicians)
            </label>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-600">
              Applies the 3-point floor to eligible measures with no benchmark, fewer than 20 eligible patients, or incomplete
              data. Standard benchmark measures still earn 1–10 points.
            </p>
          </div>
          <button
            id="small-practice-toggle"
            type="button"
            role="switch"
            aria-checked={options.smallPractice}
            aria-label="Small practice 3-point floor"
            onClick={() => onChange({ smallPractice: !options.smallPractice })}
            className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-care-500 focus-visible:ring-offset-2 ${
              options.smallPractice ? 'border-care-700 bg-care-600' : 'border-ink-300 bg-ink-200'
            }`}
          >
            <span
              className={`inline-block h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform ${
                options.smallPractice ? 'translate-x-[22px]' : 'translate-x-[3px]'
              }`}
              aria-hidden="true"
            />
          </button>
        </div>

        <div className="rounded-xl border border-ink-200/80 bg-ink-50/50 px-3.5 py-3">
          <RangeRow
            id="completeness-percent"
            label="Assumed data completeness"
            value={options.completenessPercent}
            min={0}
            max={100}
            accentClass={completenessLow ? 'accent-alert-500' : 'accent-care-600'}
            onChange={(value) => onChange({ completenessPercent: value })}
          />
          <p className={`mt-1.5 text-[11px] leading-relaxed ${completenessLow ? 'font-medium text-alert-700' : 'text-ink-600'}`}>
            {completenessLow
              ? `Below the ${meta.dataCompletenessThreshold}% CMS threshold: affected measures fall to the floor (${options.smallPractice ? '3 points in small-practice mode' : '0 points outside small-practice mode'}).`
              : `CMS ${meta.measureYear} threshold is ${meta.dataCompletenessThreshold}%. QRDA-III files do not reliably carry total all-payer denominators, so this is an explicit assumption.`}
          </p>
        </div>
      </div>
    </section>
  )
}
