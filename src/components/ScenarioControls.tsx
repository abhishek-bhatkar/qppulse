import { useState, type CSSProperties } from 'react'
import { ChevronRight, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { DEFAULT_WEIGHTS } from '../core/scorer'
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

function isCustomWeights(w: ScoringWeights): boolean {
  return (
    w.quality !== DEFAULT_WEIGHTS.quality ||
    w.pi !== DEFAULT_WEIGHTS.pi ||
    w.ia !== DEFAULT_WEIGHTS.ia ||
    w.cost !== DEFAULT_WEIGHTS.cost
  )
}

function RangeRow({
  id,
  label,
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
  value: number
  min: number
  max: number
  step?: number
  suffix?: string
  accentClass: string
  onChange: (value: number) => void
}) {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-[12px] font-medium text-ink-700">
          {label}
        </label>
        <span className="font-mono text-[11.5px] font-semibold text-ink-900 tabular-nums">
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
        style={{ '--range-pct': `${pct}%` } as CSSProperties}
        className={`range-input mt-1 w-full ${accentClass}`}
      />
    </div>
  )
}

export function ScenarioControls({ options, meta, score, onChange, onReset }: ScenarioControlsProps) {
  const weights = options.weights
  const customWeights = isCustomWeights(weights)
  const [weightsOpen, setWeightsOpen] = useState(customWeights)
  const weightSum = weights.quality + weights.pi + weights.ia + weights.cost
  const completenessLow = options.completenessPercent < meta.dataCompletenessThreshold

  const setWeight = (key: WeightKey, value: number) => {
    onChange({ weights: { ...weights, [key]: value } })
  }

  return (
    <section className="card min-w-0 p-4 sm:p-5" aria-labelledby="scenario-heading">
      <div className="flex items-center justify-between gap-2">
        <h2 id="scenario-heading" className="card-title">
          <SlidersHorizontal className="h-3.5 w-3.5 text-ink-500" aria-hidden="true" />
          Other scores
        </h2>
        <button type="button" className="btn-ghost px-2 py-1 text-[11px]" onClick={onReset}>
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          Reset
        </button>
      </div>

      {/* Derived Quality readout */}
      <div className="mt-3.5 flex items-center justify-between gap-3 border-y border-rule py-2.5">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-ink-900">Quality</p>
          <p className="mt-0.5 text-[10.5px] text-ink-600">From uploaded file (top 6)</p>
        </div>
        <span className="font-mono text-[19px] font-bold leading-none text-clinical-700 tabular-nums">
          {fmtNumber(score.qualityCategoryScore, 1)}
        </span>
      </div>

      {/* Non-quality category sliders */}
      <div className="mt-3.5 space-y-3.5">
        <RangeRow
          id="scenario-pi"
          label="Promoting Interoperability (PI)"
          value={options.piScore}
          min={0}
          max={100}
          accentClass="accent-clinical"
          onChange={(value) => onChange({ piScore: value })}
        />
        <RangeRow
          id="scenario-ia"
          label="Improvement Activities (IA)"
          value={options.iaScore}
          min={0}
          max={100}
          accentClass="accent-care"
          onChange={(value) => onChange({ iaScore: value })}
        />
        <RangeRow
          id="scenario-cost"
          label="Cost performance"
          value={options.costScore}
          min={0}
          max={100}
          accentClass="accent-slate"
          onChange={(value) => onChange({ costScore: value })}
        />
      </div>

      {/* Small-practice toggle & data completeness */}
      <div className="mt-4 space-y-3.5 border-t border-rule-soft pt-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <label htmlFor="small-practice-toggle" className="text-[12px] font-semibold text-ink-800">
              Small practice (1–15 clinicians)
            </label>
            <p className="mt-0.5 text-[10.5px] leading-snug text-ink-500">
              Earns 3 points on measures with no benchmark, fewer than 20 patients, or incomplete data.
            </p>
          </div>
          <button
            id="small-practice-toggle"
            type="button"
            role="switch"
            aria-checked={options.smallPractice}
            aria-label="Small practice 3-point floor for measures with no benchmark, fewer than 20 patients, or incomplete data"
            onClick={() => onChange({ smallPractice: !options.smallPractice })}
            className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 focus-visible:ring-offset-2 ${
              options.smallPractice
                ? 'border-clinical-700 bg-clinical-700'
                : 'border-ink-300 bg-ink-200'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                options.smallPractice ? 'translate-x-[17px]' : 'translate-x-[2px]'
              }`}
              aria-hidden="true"
            />
          </button>
        </div>

        <div>
          <RangeRow
            id="completeness-percent"
            label="Assumed data completeness"
            value={options.completenessPercent}
            min={0}
            max={100}
            accentClass={completenessLow ? 'accent-alert' : 'accent-clinical'}
            onChange={(value) => onChange({ completenessPercent: value })}
          />
          <p
            className={`mt-1 text-[10.5px] leading-snug ${
              completenessLow ? 'font-medium text-alert-700' : 'text-ink-500'
            }`}
          >
            {completenessLow
              ? `Below the CMS ${meta.dataCompletenessThreshold}% minimum — measures earn ${options.smallPractice ? 'the 3-point floor' : '0 points'}.`
              : `CMS ${meta.measureYear} minimum is ${meta.dataCompletenessThreshold}%.`}
          </p>
        </div>
      </div>

      {/* Collapsible advanced category weights */}
      <div className="mt-4 border-t border-rule-soft pt-3">
        <button
          type="button"
          onClick={() => setWeightsOpen((prev) => !prev)}
          aria-expanded={weightsOpen}
          className="flex w-full items-center justify-between gap-2 rounded-lg px-1 py-1 text-left transition-colors hover:bg-ink-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
        >
          <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-ink-700">
            <ChevronRight
              className={`h-3.5 w-3.5 text-ink-500 transition-transform ${
                weightsOpen ? 'rotate-90' : ''
              }`}
              aria-hidden="true"
            />
            Adjust category weights
          </span>
          <span
            className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
              Math.abs(weightSum - 100) > 1e-9
                ? 'bg-amber-100 text-amber-900'
                : 'bg-ink-100 text-ink-600'
            }`}
          >
            {weights.quality}/{weights.pi}/{weights.ia}/{weights.cost}
          </span>
        </button>

        {weightsOpen ? (
          <div className="mt-2.5 space-y-3 border-l border-rule pl-3.5">
            <div className="flex items-center justify-between text-[10.5px] text-ink-600">
              <span>Weights adjust to total 100%</span>
              <span className="font-mono font-semibold tabular-nums text-ink-700">
                entered {weightSum}%
              </span>
            </div>
            <RangeRow
              id="weight-quality"
              label="Quality weight"
              value={weights.quality}
              min={0}
              max={60}
              accentClass="accent-clinical"
              onChange={(value) => setWeight('quality', value)}
            />
            <RangeRow
              id="weight-pi"
              label="PI weight"
              value={weights.pi}
              min={0}
              max={60}
              accentClass="accent-clinical"
              onChange={(value) => setWeight('pi', value)}
            />
            <RangeRow
              id="weight-ia"
              label="IA weight"
              value={weights.ia}
              min={0}
              max={60}
              accentClass="accent-care"
              onChange={(value) => setWeight('ia', value)}
            />
            <RangeRow
              id="weight-cost"
              label="Cost weight"
              value={weights.cost}
              min={0}
              max={60}
              accentClass="accent-slate"
              onChange={(value) => setWeight('cost', value)}
            />
          </div>
        ) : null}
      </div>
    </section>
  )
}
