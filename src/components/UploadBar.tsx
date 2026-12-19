import { useRef, type ChangeEvent } from 'react'
import { LoaderCircle, Upload } from 'lucide-react'
import { SAMPLE_FILES } from '../lib/constants'

interface SampleSwitcherProps {
  activeSampleId: string | null
  busySampleId: string | null
  disabled?: boolean
  onSampleSelected: (sampleId: string) => void
}

const dotClass: Record<string, string> = {
  amber: 'bg-amber-500',
  alert: 'bg-alert-500',
  care: 'bg-care-600',
  clinical: 'bg-clinical-700',
}

export function SampleSwitcher({
  activeSampleId,
  busySampleId,
  disabled = false,
  onSampleSelected,
}: SampleSwitcherProps) {
  return (
    <div
      role="group"
      aria-label="Sample quality files"
      className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-0.5 rounded-lg border border-rule bg-ink-50 p-0.5 lg:flex-nowrap"
    >
      {SAMPLE_FILES.map((sample) => {
        const active = activeSampleId === sample.id
        const busy = busySampleId === sample.id
        return (
          <button
            key={sample.id}
            type="button"
            title={`${sample.id} — ${sample.blurb}`}
            aria-pressed={active}
            disabled={disabled || busySampleId !== null}
            onClick={() => onSampleSelected(sample.id)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-[background-color,color,box-shadow] focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 disabled:cursor-wait ${
              active
                ? 'bg-white font-semibold text-ink-900 ring-1 ring-rule'
                : 'text-ink-600 hover:bg-white/70 hover:text-ink-900'
            }`}
          >
            {busy ? (
              <LoaderCircle className="h-3 w-3 shrink-0 animate-spin text-clinical-600" aria-hidden="true" />
            ) : (
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass[sample.tone]}`} aria-hidden="true" />
            )}
            <span>{sample.label}</span>
          </button>
        )
      })}
    </div>
  )
}

interface UploadTriggerProps {
  disabled?: boolean
  loading?: boolean
  onFileSelected: (file: File) => void
}

export function UploadTrigger({ disabled = false, loading = false, onFileSelected }: UploadTriggerProps) {
  const inputRef = useRef<HTMLInputElement>(null)

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) onFileSelected(file)
    event.target.value = ''
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".xml,application/xml,text/xml"
        className="sr-only"
        tabIndex={-1}
        onChange={handleChange}
        aria-label="Choose a QRDA-III XML file"
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        title="Upload a QRDA-III XML export from your EHR (or drag and drop anywhere on the page)"
        className="btn-ghost whitespace-nowrap"
      >
        {loading ? (
          <LoaderCircle className="h-3.5 w-3.5 animate-spin text-clinical-600" aria-hidden="true" />
        ) : (
          <Upload className="h-3.5 w-3.5 text-ink-500" aria-hidden="true" />
        )}
        <span>Upload file</span>
      </button>
    </>
  )
}

export function WorkspaceDropOverlay({ visible }: { visible: boolean }) {
  if (!visible) return null
  return (
    <div
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-ink-900/25 p-6 backdrop-blur-[2px]"
      aria-hidden="true"
    >
      <div className="flex max-w-md flex-col items-center rounded-2xl border-2 border-dashed border-clinical-600 bg-white px-10 py-8 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-clinical-50 text-clinical-700">
          <Upload className="h-6 w-6" />
        </div>
        <p className="mt-3 text-[16px] font-semibold tracking-[-0.015em] text-ink-900">
          Drop your quality file here
        </p>
        <p className="mt-1 text-[12.5px] text-ink-600">
          QRDA-III XML · parsed in your browser. Nothing leaves this tab.
        </p>
      </div>
    </div>
  )
}
