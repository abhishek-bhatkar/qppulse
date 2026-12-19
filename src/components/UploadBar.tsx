import { useRef, useState, type DragEvent } from 'react'
import { ArrowUpRight, CircleCheck, FileText, LoaderCircle, Upload } from 'lucide-react'
import { SAMPLE_FILES } from '../lib/constants'

interface UploadBarProps {
  activeSampleId: string | null
  sourceName: string | null
  busySampleId: string | null
  disabled?: boolean
  error: string | null
  onFileSelected: (file: File) => void
  onSampleSelected: (sampleId: string) => void
}

const toneDot: Record<string, string> = {
  amber: 'bg-amber-500',
  alert: 'bg-alert-500',
  care: 'bg-care-500',
}

export function UploadBar({
  activeSampleId,
  sourceName,
  busySampleId,
  disabled = false,
  error,
  onFileSelected,
  onSampleSelected,
}: UploadBarProps) {
  const [dragging, setDragging] = useState(false)
  const dragDepth = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    dragDepth.current += 1
    setDragging(true)
  }

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragging(false)
  }

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    const file = event.dataTransfer.files?.[0]
    if (file) onFileSelected(file)
  }

  return (
    <section className="card overflow-hidden" aria-labelledby="source-heading">
      <div className="flex flex-col gap-4 p-4 sm:p-5 xl:flex-row xl:items-stretch">
        <div className="xl:w-[38%] xl:shrink-0">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 id="source-heading" className="eyebrow flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              QRDA-III source
            </h2>
            {sourceName ? (
              <span className="max-w-[220px] truncate rounded-full bg-ink-100 px-2.5 py-0.5 font-mono text-[11px] text-ink-700" title={sourceName}>
                {sourceName}
              </span>
            ) : null}
          </div>
          <div
            role="button"
            tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                inputRef.current?.click()
              }
            }}
            onDragEnter={handleDragEnter}
            onDragLeave={handleDragLeave}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            className={`group flex min-h-[96px] cursor-pointer flex-col justify-center rounded-xl border-2 border-dashed px-4 py-3 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-care-500 focus-visible:ring-offset-2 ${
              dragging
                ? 'border-care-500 bg-care-50'
                : 'border-ink-200 bg-ink-50/60 hover:border-care-400 hover:bg-care-50/50'
            } ${disabled ? 'pointer-events-none opacity-60' : ''}`}
            aria-label="Drop a QRDA-III XML file here or activate to browse"
          >
            <input
              ref={inputRef}
              type="file"
              accept=".xml,application/xml,text/xml"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) onFileSelected(file)
                event.target.value = ''
              }}
            />
            <div className="flex items-start gap-3">
              <div
                className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                  dragging
                    ? 'border-care-400 bg-white text-care-700'
                    : 'border-ink-200 bg-white text-ink-600 group-hover:text-care-700'
                }`}
              >
                <Upload className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-[14px] font-semibold text-ink-950">
                  {dragging ? 'Release to parse locally' : 'Drop a QRDA-III XML here'}
                </p>
                <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-600">
                  or <span className="font-semibold text-care-700 underline decoration-care-300 underline-offset-2">browse this device</span>. Parsed in your browser; nothing is uploaded.
                </p>
              </div>
            </div>
          </div>
          {error ? (
            <p className="mt-2 rounded-lg border border-alert-200 bg-alert-50 px-3 py-2 text-[12px] font-medium text-alert-800" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <div className="min-w-0 flex-1 xl:border-l xl:border-ink-200/80 xl:pl-5">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="eyebrow">One-click synthetic samples</p>
            <span className="text-[11px] text-ink-500">real eMeasureUuids · placeholder cert ID</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {SAMPLE_FILES.map((sample) => {
              const active = activeSampleId === sample.id
              const busy = busySampleId === sample.id
              return (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => onSampleSelected(sample.id)}
                  disabled={disabled || busySampleId !== null}
                  aria-pressed={active}
                  className={`group flex min-h-[72px] flex-col items-start rounded-xl border px-3 py-2.5 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-care-500 focus-visible:ring-offset-2 disabled:cursor-wait ${
                    active
                      ? 'border-care-500 bg-care-50 shadow-sm'
                      : 'border-ink-200 bg-white hover:-translate-y-px hover:border-ink-300 hover:shadow-sm'
                  }`}
                >
                  <span className="flex w-full items-center gap-1.5">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${toneDot[sample.tone]}`} aria-hidden="true" />
                    <span className="truncate text-[13px] font-semibold text-ink-950">{sample.label}</span>
                    <span className="ml-auto shrink-0 text-ink-400 group-hover:text-ink-700">
                      {busy ? (
                        <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : active ? (
                        <CircleCheck className="h-3.5 w-3.5 text-care-700" aria-hidden="true" />
                      ) : (
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </span>
                  </span>
                  <span className="mt-1.5 text-[11.5px] leading-snug text-ink-600">{sample.blurb}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
