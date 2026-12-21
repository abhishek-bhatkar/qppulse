import { useState, type CSSProperties } from 'react'
import { ChevronRight, RotateCcw, SlidersHorizontal } from 'lucide-react'
import type {
  EcqmMeta,
  PiScoreResult,
  ScoreResult,
  ScoringOptions,
  ScoringWeights,
} from '../core/types'
import { validCoverage } from '../core/scorer'
import { sourceLabels, type ScoreSource, type ScoreSources } from '../lib/scoreSources'
import { fmtNumber } from '../lib/format'

interface ScenarioControlsProps {
  options: ScoringOptions
  meta: EcqmMeta
  score: ScoreResult
  piResult: PiScoreResult | null
  sources: ScoreSources
  hasCustomWeights: boolean
  onChange: (patch: Partial<ScoringOptions>) => void
  onPiChange: (value: number) => void
  onIaChange: (value: number) => void
  onResetPiOverride: () => void
  onResetIaOverride: () => void
  onResetPiWhatIf?: () => void
  onResetIaWhatIf?: () => void
  onResetWeights: () => void
  onReset: () => void
}

type WeightKey = keyof ScoringWeights

function RangeRow({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  suffix = '%',
  accentClass,
  statusLabel,
  disabled = false,
  tickValue,
  onResetOverride,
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
  statusLabel?: ScoreSource | 'reweighted'
  disabled?: boolean
  tickValue?: number
  onResetOverride?: () => void
  onChange: (value: number) => void
}) {
  if (statusLabel === 'missing') {
    return (
      <div className="flex justify-between gap-2 text-[11.5px] text-ink-700">
        <span>{label}</span>
        <span className="shrink-0 font-medium">{sourceLabels.missing}</span>
      </div>
    )
  }
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0
  const tickPct =
    typeof tickValue === 'number' && max > min
      ? Math.max(0, Math.min(100, ((tickValue - min) / (max - min)) * 100))
      : null
  const displayValue = Number.isInteger(value) ? String(value) : fmtNumber(value, 1)
  return (
    <div className={disabled ? 'opacity-60' : undefined}>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="min-w-0 truncate text-[11.5px] font-medium leading-tight text-ink-700">
          {label}
        </label>
        <div className="flex shrink-0 items-center gap-1.5">
          {statusLabel === 'reweighted' ? (
            <span className="rounded bg-clinical-50 px-1.5 py-0.5 text-[11px] font-semibold text-clinical-700">
              Reweighted 0%
            </span>
          ) : statusLabel === 'from-file' ? (
            <span className="rounded bg-care-50 px-1.5 py-0.5 text-[11px] font-semibold text-care-800">
              {sourceLabels[statusLabel]}
            </span>
          ) : statusLabel === 'simulated' ? (
            <span className="inline-flex min-h-6 items-center gap-1 rounded bg-clinical-50 px-1.5 text-[11px] font-semibold text-clinical-700">
              {sourceLabels[statusLabel]}
              {onResetOverride ? (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={onResetOverride}
                    aria-label={`Reset ${label} what-if changes to file value`}
                    className="inline-flex min-h-6 items-center px-0.5 underline decoration-clinical-300 underline-offset-2 hover:text-ink-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
                  >
                    Reset
                  </button>
                </>
              ) : null}
            </span>
          ) : statusLabel === 'override' ? (
            <span className="inline-flex min-h-6 items-center gap-1 rounded bg-amber-50 px-1.5 text-[11px] font-semibold text-amber-900">
              {sourceLabels[statusLabel]}
              {onResetOverride ? (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={onResetOverride}
                    aria-label={`Reset ${label} to file value`}
                    className="inline-flex min-h-6 items-center px-0.5 underline decoration-amber-400 underline-offset-2 hover:text-ink-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
                  >
                    Reset
                  </button>
                </>
              ) : null}
            </span>
          ) : statusLabel === 'estimate' ? (
            <span className="rounded bg-ink-100 px-1.5 py-0.5 text-[11px] font-medium text-ink-600">
              {sourceLabels[statusLabel]}
            </span>
          ) : null}
          <span hidden={statusLabel === 'reweighted'} className="font-mono text-[11.5px] font-semibold text-ink-900 tabular-nums">
            {displayValue}
            {suffix}
          </span>
        </div>
      </div>
      <div hidden={statusLabel === 'reweighted'} className="relative mt-0.5">
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(Number(event.target.value))}
          style={{ '--range-pct': `${pct}%` } as CSSProperties}
          className={`range-input range-input-compact block min-h-10 w-full sm:min-h-0 ${accentClass} ${disabled ? 'cursor-not-allowed' : ''}`}
        />
        {tickPct !== null ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 h-2.5 w-[1.5px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/90 shadow-[0_0_0_1px_rgba(13,20,24,0.3)]"
            style={{ left: `calc(7.5px + (100% - 15px) * ${tickPct / 100})` }}
          />
        ) : null}
      </div>
    </div>
  )
}

export function ScenarioControls({
  options,
  meta,
  score,
  piResult,
  sources,
  hasCustomWeights,
  onChange,
  onPiChange,
  onIaChange,
  onResetPiOverride,
  onResetIaOverride,
  onResetPiWhatIf,
  onResetIaWhatIf,
  onResetWeights,
  onReset,
}: ScenarioControlsProps) {
  const weights = score.weightsUsed
  const [weightsOpen, setWeightsOpen] = useState(hasCustomWeights)
  const weightSum = weights.quality + weights.pi + weights.ia + weights.cost
  const completenessLow = options.completenessPercent < meta.dataCompletenessThreshold
  const piAutoReweighted = score.piReweightReason === 'small-practice-auto'
  const piSubmittedSmallPractice = score.piReweightReason === 'small-practice-pi-submitted'
  const piStatus = piAutoReweighted ? 'reweighted' : sources.pi
  const iaStatus = sources.ia
  const piRawBeforeCheck = piResult
    ? Math.min(100, piResult.rawEarnedPoints + piResult.bonusPoints)
    : 0

  const setWeight = (key: WeightKey, value: number) => {
    onChange({ weights: { ...weights, [key]: value } })
  }

  return (
    <section id="scoring-assumptions" className="no-print card min-w-0 scroll-mt-20 p-3" aria-labelledby="scenario-heading">
      <div className="flex items-center justify-between gap-2">
        <h2 id="scenario-heading" className="card-title text-[12.5px]">
          <SlidersHorizontal className="h-3.5 w-3.5 text-ink-500" aria-hidden="true" />
          Scoring assumptions
        </h2>
        <button type="button" className="btn-ghost min-h-6 px-2 py-0.5 text-[11px]" onClick={onReset}>
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          Reset
        </button>
      </div>

      <a href="#score-summary" className="mt-2 inline-flex min-h-10 items-center text-xs font-semibold text-clinical-700 underline xl:hidden">
        Return to score
      </a>
      <div className="mt-2 space-y-2 border-t border-rule pt-2">
        <div>
          <RangeRow
            id="scenario-pi"
            label="EHR Use (PI)"
            value={options.piScore}
            min={0}
            max={100}
            step={0.1}
            accentClass="accent-clinical"
            statusLabel={piStatus}
            disabled={piAutoReweighted}
            onResetOverride={
              piStatus === 'override' ? onResetPiOverride : piStatus === 'simulated' ? onResetPiWhatIf : undefined
            }
            onChange={onPiChange}
          />
          {piAutoReweighted ? (
            <p className="mt-1 rounded-md bg-clinical-50 px-2 py-1 text-[11px] leading-snug text-clinical-700">
              This scenario assumes no qualifying PI submission. Quality 40%, IA 30%, Cost 30%.
            </p>
          ) : piSubmittedSmallPractice ? (
            <p className="mt-1 rounded-md bg-amber-50 px-2 py-1 text-[11px] leading-snug text-amber-900">
              This scenario assumes a qualifying PI submission and keeps PI at 25%.
            </p>
          ) : null}
          {!piAutoReweighted && piResult?.zeroScoreRisk && piStatus !== 'override' ? (
            <p className="mt-1 rounded-md bg-alert-50 px-2 py-1 text-[11px] leading-snug text-alert-800 tabular-nums">
              Required check missing or not met — CMS scores 0 ({fmtNumber(piRawBeforeCheck, 1)} pts earned before check).
            </p>
          ) : null}
        </div>
        <RangeRow
          id="scenario-ia"
          label="Improvement Activities (IA)"
          value={options.iaScore}
          min={0}
          max={100}
          step={1}
          accentClass="accent-care"
          statusLabel={iaStatus}
          onResetOverride={
            iaStatus === 'override' ? onResetIaOverride : iaStatus === 'simulated' ? onResetIaWhatIf : undefined
          }
          onChange={onIaChange}
        />
        <RangeRow
          id="scenario-cost"
          label="Cost performance"
          value={options.costScore}
          min={0}
          max={100}
          accentClass="accent-slate"
          statusLabel={sources.cost}
          onChange={(value) => onChange({ costScore: value })}
        />
      </div>

      {/* Small-practice toggle & data completeness */}
      <div className="mt-2 space-y-2 border-t border-rule-soft pt-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-500">
          Policy
        </p>
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0">
            <label htmlFor="small-practice-toggle" className="text-[11.5px] font-semibold leading-tight text-ink-800">
              Small practice (1–15 clinicians)
            </label>
            <p className="mt-0.5 text-[11px] leading-tight text-ink-500">
              3-pt floor, +6 Quality bonus, 1 IA, PI at 0% unless a qualifying submission is assumed.
            </p>
          </div>
          <button
            id="small-practice-toggle"
            type="button"
            role="switch"
            aria-checked={options.smallPractice}
            aria-label="Small practice mode: 3-point floor, +6 Quality bonus, 1 IA activity, and PI reweighted unless a qualifying submission is assumed"
            onClick={() => onChange({ smallPractice: !options.smallPractice })}
            className="group inline-flex min-h-6 shrink-0 items-center py-0.5 focus:outline-none"
          >
            <span
              className={`relative inline-flex h-5 w-9 items-center rounded-full border transition-colors group-focus-visible:ring-2 group-focus-visible:ring-clinical-500 group-focus-visible:ring-offset-2 ${
                options.smallPractice
                  ? 'border-clinical-700 bg-clinical-700'
                  : 'border-ink-300 bg-ink-200'
              }`}
              aria-hidden="true"
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                  options.smallPractice ? 'translate-x-[17px]' : 'translate-x-[2px]'
                }`}
              />
            </span>
          </button>
        </div>

        <div>
          <RangeRow
            id="completeness-percent"
            label="Assumed data completeness"
            value={options.completenessPercent}
            min={0}
            max={100}
            tickValue={meta.dataCompletenessThreshold}
            accentClass={completenessLow ? 'accent-alert' : 'accent-clinical'}
            onChange={(value) => onChange({ completenessPercent: value })}
          />
          <p
            className={`mt-0.5 text-[11px] leading-tight ${
              completenessLow ? 'font-medium text-alert-700' : 'text-ink-500'
            }`}
          >
            {completenessLow
              ? `Below the CMS ${meta.dataCompletenessThreshold}% minimum — measures earn ${options.smallPractice ? 'the 3-point floor' : '0 points'}.`
              : `Default 100% · CMS ${meta.measureYear} minimum is ${meta.dataCompletenessThreshold}%. Verify each measure separately.`}
          </p>
        </div>
      </div>

      {!options.smallPractice && (
        <label className="mt-2 flex items-start gap-2 text-xs">
          <input type="checkbox" checked={!!options.oneActivityStatus}
            onChange={event => onChange({ oneActivityStatus: event.target.checked })} />
          Model one IA activity for confirmed rural, non-patient-facing or HPSA status
        </label>
      )}
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer font-medium">Coverage by measure</summary>
        <p className="my-2 text-ink-600">Enter reported and eligible cases across all payers for 2026. Blank pairs use the assumed percentage. Counts are user supplied.</p>
        {score.measureScores.map(({ measureId: id }) => {
          if (!id) return null
          const pair = options.coverage?.[id]
          const invalid = pair && !validCoverage(pair)
          return (
            <div key={id} className="mb-1 grid grid-cols-[3rem_1fr_1fr_3rem] items-center gap-1">
              <span>{id}</span>
              {(['reported', 'eligible'] as const).map(key => (
                <input key={key} type="number" min={key === 'eligible' ? 1 : 0} step={1}
                  className="input-field min-w-0 text-xs" placeholder={key} aria-label={`${id} ${key} cases`}
                  aria-invalid={!!invalid} value={pair && Number.isFinite(pair[key]) ? pair[key] : ''}
                  onChange={event => {
                    const coverage = { ...options.coverage }
                    const next = { reported: NaN, eligible: NaN, ...pair, [key]: event.target.valueAsNumber }
                    if (Number.isNaN(next.reported) && Number.isNaN(next.eligible)) delete coverage[id]
                    else coverage[id] = next
                    onChange({ coverage })
                  }} />
              ))}
              <span>{pair && !invalid ? `${Math.floor(100 * pair.reported / pair.eligible)}%` : '—'}</span>
              {invalid && <p className="col-span-full text-alert-700">Enter whole counts with reported ≤ eligible and eligible above zero.</p>}
            </div>
          )
        })}
      </details>
      {options.smallPractice && !options.customWeights && (
        <label className="mt-2 flex items-start gap-2 text-xs">
          <input type="checkbox" checked={!!options.piSubmitted} onChange={e => onChange({ piSubmitted: e.target.checked })} />
          Assume a complete qualifying PI submission, including any separate reporting
        </label>
      )}

      {/* Collapsible advanced category weights */}
      <div className="mt-2 border-t border-rule-soft pt-2">
        <button
          type="button"
          onClick={() => setWeightsOpen((prev) => !prev)}
          aria-expanded={weightsOpen}
          className="flex min-h-6 w-full items-center justify-between gap-2 rounded-lg px-1 py-0.5 text-left transition-colors hover:bg-ink-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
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
            className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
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
            <div className="flex items-center justify-between gap-2 text-[11px] text-ink-600">
              <span>
                {piAutoReweighted
                  ? 'Auto-reweighted (small practice)'
                  : 'Weights adjust to total 100%'}
              </span>
              <div className="flex shrink-0 items-center gap-2">
                {hasCustomWeights ? (
                  <button
                    type="button"
                    onClick={onResetWeights}
                    className="inline-flex min-h-6 items-center px-0.5 font-semibold text-clinical-700 underline decoration-clinical-300 underline-offset-2 hover:text-ink-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500"
                  >
                    Reset
                  </button>
                ) : null}
                <span className="font-mono font-semibold tabular-nums text-ink-700">
                  entered {weightSum}%
                </span>
              </div>
            </div>
            {options.smallPractice && (
              <div className="flex flex-wrap gap-1 text-xs">
                <button className="btn-ghost" onClick={() => onChange({ weights: { quality: 50, pi: 0, ia: 50, cost: 0 } })}>Model PI and Cost at 0%</button>
                <button className="btn-ghost" onClick={() => onChange({ weights: { quality: 0, pi: 0, ia: 50, cost: 50 } })}>Model PI and Quality at 0%</button>
              </div>
            )}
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
