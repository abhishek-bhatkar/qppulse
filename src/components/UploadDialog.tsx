import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type MouseEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { Info, ShieldAlert, ShieldCheck, Upload } from 'lucide-react'

interface UploadDialogProps {
  open: boolean
  onClose: () => void
  onFileSelected: (file: File) => void
  busy?: boolean
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

function getFocusable(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) => element.tabIndex >= 0 && element.getAttribute('aria-hidden') !== 'true',
  )
}

export function UploadDialog({
  open,
  onClose,
  onFileSelected,
  busy = false,
}: UploadDialogProps) {
  const [dragActive, setDragActive] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const chooseButtonRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  const closeDialog = useCallback(() => {
    setDragActive(false)
    onCloseRef.current()
  }, [])

  useEffect(() => {
    if (!open) return
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    chooseButtonRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        setDragActive(false)
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const panel = panelRef.current
      if (!panel) return
      const focusable = getFocusable(panel)
      if (focusable.length === 0) {
        event.preventDefault()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement as HTMLElement | null
      if (event.shiftKey) {
        if (!active || active === first || !panel.contains(active)) {
          event.preventDefault()
          last.focus()
        }
      } else if (!active || active === last || !panel.contains(active)) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown, true)
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true)
      document.body.style.overflow = previousOverflow
      setDragActive(false)
      previouslyFocused?.focus()
    }
  }, [open])

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    onFileSelected(file)
    closeDialog()
  }

  const handleFileDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    setDragActive(false)
    const file = event.dataTransfer.files?.[0]
    if (!file) return
    onFileSelected(file)
    closeDialog()
  }

  const handleZoneDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    setDragActive(true)
  }

  const handleZoneDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.stopPropagation()
    const next = event.relatedTarget as Node | null
    if (!next || !event.currentTarget.contains(next)) setDragActive(false)
  }

  const handleBackdropClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) closeDialog()
  }

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-ink-900/30 p-4 backdrop-blur-[2px] sm:p-6"
      onClick={handleBackdropClick}
      onDragEnter={(event) => {
        event.preventDefault()
        event.stopPropagation()
      }}
      onDragOver={(event) => {
        event.preventDefault()
        event.stopPropagation()
      }}
      onDragLeave={(event) => event.stopPropagation()}
      onDrop={handleFileDrop}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-dialog-title"
        className="relative max-h-[calc(100vh-2rem)] w-full max-w-[430px] overflow-y-auto rounded-2xl border border-rule bg-white shadow-xl"
        onClick={(event) => event.stopPropagation()}
        onDragOver={(event) => {
          event.preventDefault()
          event.stopPropagation()
        }}
        onDrop={handleFileDrop}
      >
        <div className="px-5 pb-4 pt-5 sm:px-6">
          <h2
            id="upload-dialog-title"
            className="font-display text-[19px] font-medium leading-snug tracking-[-0.015em] text-ink-900"
          >
            Upload a QRDA-III XML file
          </h2>

          <ul className="mt-3.5 space-y-2.5">
            <li className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-clinical-200 bg-clinical-50 text-clinical-700">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <p className="text-[12px] leading-relaxed text-ink-600">
                <strong className="font-semibold text-ink-900">Stays on your computer.</strong>{' '}
                Parsed inside your browser. Nothing is uploaded or stored on any server.
              </p>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-amber-200 bg-amber-50 text-amber-700">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <p className="text-[12px] leading-relaxed text-ink-600">
                <strong className="font-semibold text-ink-900">Not HIPAA-covered.</strong> Do not
                use real patient files if your clinic requires a HIPAA Business Associate Agreement.
              </p>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-rule bg-ink-50 text-ink-600">
                <Info className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <p className="text-[12px] leading-relaxed text-ink-600">
                <strong className="font-semibold text-ink-900">Preview only.</strong> Not official
                CMS scoring advice. Verify final numbers in the QPP Portal.
              </p>
            </li>
          </ul>

          <div
            onDragEnter={(event) => {
              event.preventDefault()
              event.stopPropagation()
              setDragActive(true)
            }}
            onDragOver={handleZoneDragOver}
            onDragLeave={handleZoneDragLeave}
            onDrop={handleFileDrop}
            className={`mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed px-4 py-4 text-center transition-colors ${
              dragActive
                ? 'border-clinical-600 bg-clinical-50 ring-2 ring-clinical-500/20'
                : 'border-rule bg-ink-50/60'
            }`}
          >
            <Upload
              className={`h-4 w-4 ${dragActive ? 'text-clinical-700' : 'text-ink-500'}`}
              aria-hidden="true"
            />
            <p className="mt-1.5 text-[12px] font-semibold text-ink-900">
              Drop your .xml file here
            </p>
            <p className="mt-0.5 text-[10.5px] text-ink-600">Accepts .xml files up to 20 MB.</p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-rule bg-ink-50/40 px-5 py-3 sm:px-6">
          <button type="button" className="btn-ghost min-h-10 sm:min-h-8" onClick={closeDialog}>
            Cancel
          </button>
          <button
            ref={chooseButtonRef}
            type="button"
            className="btn-primary min-h-10 sm:min-h-8"
            disabled={busy}
            aria-busy={busy || undefined}
            onClick={() => inputRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Choose XML file</span>
          </button>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept=".xml,text/xml,application/xml"
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose a QRDA-III XML file"
          onChange={handleInputChange}
        />
      </div>
    </div>,
    document.body,
  )
}
