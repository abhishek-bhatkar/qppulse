import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'
import {
  Check,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  LoaderCircle,
  Printer,
  Upload,
} from 'lucide-react'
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

const SAMPLE_MENU_WIDTH = 300
const SAMPLE_MENU_MAX_HEIGHT = 360
const SAMPLE_VIEWPORT_MARGIN = 8

export function SampleSwitcher({
  activeSampleId,
  busySampleId,
  disabled = false,
  onSampleSelected,
}: SampleSwitcherProps) {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState({ top: 0, left: 0, width: SAMPLE_MENU_WIDTH })
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const pendingFocusRef = useRef<'first' | 'last'>('first')
  const menuId = useId()

  const activeSample = SAMPLE_FILES.find((sample) => sample.id === activeSampleId) ?? null
  const isBusy = busySampleId !== null
  const triggerDisabled = disabled || isBusy

  const handleOutsidePointer = useCallback((event: MouseEvent | TouchEvent) => {
    const target = event.target as Node | null
    if (!target) return
    if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return
    setOpen(false)
  }, [])

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const viewportWidth =
      window.innerWidth || document.documentElement.clientWidth || SAMPLE_MENU_WIDTH + 16
    const viewportHeight =
      window.innerHeight || document.documentElement.clientHeight || SAMPLE_MENU_MAX_HEIGHT + 16
    const width = Math.min(SAMPLE_MENU_WIDTH, Math.max(220, viewportWidth - 16))
    const menuHeight = menuRef.current?.offsetHeight ?? 280
    const maxLeft = Math.max(SAMPLE_VIEWPORT_MARGIN, viewportWidth - width - SAMPLE_VIEWPORT_MARGIN)
    const left = Math.min(Math.max(SAMPLE_VIEWPORT_MARGIN, rect.right - width), maxLeft)
    const below = rect.bottom + 6
    const above = rect.top - menuHeight - 6
    const top =
      below + menuHeight <= viewportHeight - SAMPLE_VIEWPORT_MARGIN ||
      above < SAMPLE_VIEWPORT_MARGIN
        ? Math.min(
            below,
            Math.max(SAMPLE_VIEWPORT_MARGIN, viewportHeight - menuHeight - SAMPLE_VIEWPORT_MARGIN),
          )
        : above
    setPosition({ top, left, width })
  }, [])

  const focusItem = useCallback((index: number) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [],
    )
    if (items.length === 0) return
    const next = ((index % items.length) + items.length) % items.length
    items[next]?.focus()
  }, [])

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpen(false)
    if (restoreFocus) triggerRef.current?.focus()
  }, [])

  useEffect(() => {
    if (triggerDisabled) {
      // oxlint-disable-next-line react/set-state-in-effect
      setOpen(false)
    }
  }, [triggerDisabled])

  useLayoutEffect(() => {
    if (!open) return
    updatePosition()
    focusItem(pendingFocusRef.current === 'last' ? -1 : 0)
  }, [open, updatePosition, focusItem])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeMenu(true)
      }
    }
    const onViewportChange = () => updatePosition()
    document.addEventListener('mousedown', handleOutsidePointer)
    document.addEventListener('touchstart', handleOutsidePointer)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', onViewportChange)
    window.addEventListener('scroll', onViewportChange, true)
    return () => {
      document.removeEventListener('mousedown', handleOutsidePointer)
      document.removeEventListener('touchstart', handleOutsidePointer)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', onViewportChange)
      window.removeEventListener('scroll', onViewportChange, true)
    }
  }, [open, handleOutsidePointer, closeMenu, updatePosition])

  const handleTriggerClick = () => {
    if (triggerDisabled) return
    if (open) {
      setOpen(false)
    } else {
      pendingFocusRef.current = 'first'
      setOpen(true)
    }
  }

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (triggerDisabled) return
      pendingFocusRef.current = event.key === 'ArrowUp' ? 'last' : 'first'
      setOpen(true)
    } else if (event.key === 'Escape' && open) {
      event.preventDefault()
      closeMenu(true)
    }
  }

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [],
    )
    const currentIndex = items.indexOf(document.activeElement as HTMLElement)
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      focusItem(currentIndex + 1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      focusItem(currentIndex <= 0 ? items.length - 1 : currentIndex - 1)
    } else if (event.key === 'Home') {
      event.preventDefault()
      focusItem(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      focusItem(items.length - 1)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      closeMenu(true)
    } else if (event.key === 'Tab') {
      triggerRef.current?.focus()
      setOpen(false)
    }
  }

  const handleSelect = (sampleId: string) => {
    closeMenu(true)
    onSampleSelected(sampleId)
  }

  return (
    <div className="no-print relative inline-flex min-w-0">
      <button
        ref={triggerRef}
        type="button"
        disabled={triggerDisabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={activeSample ? `Sample file: ${activeSample.label}` : 'Sample file'}
        aria-busy={isBusy || undefined}
        title={
          activeSample
            ? `${activeSample.id} — ${activeSample.blurb}`
            : 'Choose a sample quality file'
        }
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
        className="inline-flex min-h-10 min-w-0 items-center gap-1 whitespace-nowrap rounded-lg sm:min-h-8 bg-ink-100/70 px-1.5 py-1 text-[11.5px] font-semibold text-ink-800 transition-colors hover:bg-ink-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-clinical-500 disabled:cursor-wait disabled:opacity-60 sm:gap-1.5 sm:px-2"
      >
        {isBusy ? (
          <LoaderCircle
            className="h-3 w-3 shrink-0 animate-spin text-clinical-600"
            aria-hidden="true"
          />
        ) : (
          <span
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
              activeSample ? dotClass[activeSample.tone] : 'bg-ink-400'
            }`}
            aria-hidden="true"
          />
        )}
        <span className="hidden max-w-[150px] truncate sm:inline">
          {activeSample ? activeSample.label : 'Sample file'}
        </span>
        <span className="sm:hidden">Sample</span>
        <ChevronDown
          className={`h-3 w-3 shrink-0 text-ink-500 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              aria-label="Sample quality files"
              aria-orientation="vertical"
              onKeyDown={handleMenuKeyDown}
              style={{
                position: 'fixed',
                top: position.top,
                left: position.left,
                width: position.width,
                zIndex: 60,
              }}
              className="max-h-[min(360px,calc(100vh-16px))] overflow-y-auto rounded-xl border border-rule bg-white p-1.5 shadow-xl"
            >
              {SAMPLE_FILES.map((sample) => {
                const active = activeSampleId === sample.id
                const busy = busySampleId === sample.id
                const recommended = sample.id === 'complete-with-pi-ia.xml'
                return (
                  <button
                    key={sample.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    disabled={disabled || isBusy}
                    title={`${sample.id} — ${sample.blurb}`}
                    onClick={() => handleSelect(sample.id)}
                    className={`flex min-h-10 w-full items-start gap-2 rounded-lg px-2 py-2 text-left transition-colors hover:bg-clinical-50 focus:bg-clinical-50 focus:outline-none disabled:cursor-wait disabled:opacity-60 ${
                      active ? 'bg-clinical-50/70' : ''
                    }`}
                  >
                    <span className="mt-1 flex h-4 w-4 shrink-0 items-center justify-center">
                      {busy ? (
                        <LoaderCircle
                          className="h-3.5 w-3.5 animate-spin text-clinical-600"
                          aria-hidden="true"
                        />
                      ) : (
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${dotClass[sample.tone]}`}
                          aria-hidden="true"
                        />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[12px] font-semibold leading-tight text-ink-900">
                          {sample.label}
                        </span>
                        {recommended ? (
                          <span className="rounded bg-clinical-50 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-clinical-700">
                            Recommended
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-ink-600">
                        {sample.blurb}
                      </span>
                    </span>
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
                      {active ? (
                        <Check className="h-3.5 w-3.5 text-clinical-700" aria-hidden="true" />
                      ) : null}
                    </span>
                  </button>
                )
              })}
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}

interface UploadTriggerProps {
  disabled?: boolean
  loading?: boolean
  onRequestUpload: () => void
  label?: string
  shortLabel?: string
  title?: string
  className?: string
  iconClassName?: string
}

export function UploadTrigger({
  disabled = false,
  loading = false,
  onRequestUpload,
  label = 'Upload QRDA-III',
  shortLabel,
  title = 'Upload a QRDA-III XML export from your EHR (or drag and drop anywhere on the page)',
  className = 'btn-primary min-h-7 whitespace-nowrap',
  iconClassName = 'h-3.5 w-3.5 shrink-0',
}: UploadTriggerProps) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      onClick={onRequestUpload}
      title={title}
      aria-label={label}
      aria-busy={loading || undefined}
      className={className}
    >
      {loading ? (
        <LoaderCircle className={`${iconClassName} animate-spin`} aria-hidden="true" />
      ) : (
        <Upload className={iconClassName} aria-hidden="true" />
      )}
      {shortLabel ? (
        <>
          <span className="hidden sm:inline">{label}</span>
          <span className="sm:hidden">{shortLabel}</span>
        </>
      ) : (
        <span>{label}</span>
      )}
    </button>
  )
}

interface ExportMenuProps {
  canExport: boolean
  onExportCsv: () => void
  onExportMarkdown: () => void
  onPrint: () => void
}

const MENU_WIDTH = 304
const MENU_MAX_HEIGHT = 340
const VIEWPORT_MARGIN = 8
const SAVED_FEEDBACK_MS = 2000

type ExportAction = 'csv' | 'print' | 'markdown'

export function ExportMenu({
  canExport,
  onExportCsv,
  onExportMarkdown,
  onPrint,
}: ExportMenuProps) {
  const [open, setOpen] = useState(false)
  const [saved, setSaved] = useState(false)
  const [position, setPosition] = useState({ top: 0, left: 0, width: MENU_WIDTH })
  const savedVisible = saved && canExport

  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const savedTimerRef = useRef<number | null>(null)
  const pendingFocusRef = useRef<'first' | 'last'>('first')
  const menuId = useId()

  const handleOutsidePointer = useCallback((event: MouseEvent | TouchEvent) => {
    const target = event.target as Node | null
    if (!target) return
    if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return
    setOpen(false)
  }, [])

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth || MENU_WIDTH + 16
    const viewportHeight =
      window.innerHeight || document.documentElement.clientHeight || MENU_MAX_HEIGHT + 16
    const width = Math.min(MENU_WIDTH, Math.max(220, viewportWidth - 16))
    const menuHeight = menuRef.current?.offsetHeight ?? 220
    const maxLeft = Math.max(VIEWPORT_MARGIN, viewportWidth - width - VIEWPORT_MARGIN)
    const left = Math.min(Math.max(VIEWPORT_MARGIN, rect.right - width), maxLeft)
    const below = rect.bottom + 6
    const above = rect.top - menuHeight - 6
    const top =
      below + menuHeight <= viewportHeight - VIEWPORT_MARGIN || above < VIEWPORT_MARGIN
        ? Math.min(below, Math.max(VIEWPORT_MARGIN, viewportHeight - menuHeight - VIEWPORT_MARGIN))
        : above
    setPosition({ top, left, width })
  }, [])

  const focusItem = useCallback((index: number) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    )
    if (items.length === 0) return
    const next = ((index % items.length) + items.length) % items.length
    items[next]?.focus()
  }, [])

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpen(false)
    if (restoreFocus) triggerRef.current?.focus()
  }, [])

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current)
    }
  }, [])

  useLayoutEffect(() => {
    if (!open) return
    updatePosition()
    focusItem(pendingFocusRef.current === 'last' ? -1 : 0)
  }, [open, updatePosition, focusItem])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeMenu(true)
      }
    }
    const onViewportChange = () => updatePosition()
    document.addEventListener('mousedown', handleOutsidePointer)
    document.addEventListener('touchstart', handleOutsidePointer)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', onViewportChange)
    window.addEventListener('scroll', onViewportChange, true)
    return () => {
      document.removeEventListener('mousedown', handleOutsidePointer)
      document.removeEventListener('touchstart', handleOutsidePointer)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', onViewportChange)
      window.removeEventListener('scroll', onViewportChange, true)
    }
  }, [open, handleOutsidePointer, closeMenu, updatePosition])

  const showSaved = useCallback(() => {
    setSaved(true)
    if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current)
    savedTimerRef.current = window.setTimeout(() => {
      setSaved(false)
      savedTimerRef.current = null
    }, SAVED_FEEDBACK_MS)
  }, [])

  const handleSelect = useCallback(
    (action: ExportAction) => {
      setOpen(false)
      triggerRef.current?.focus()
      if (action === 'csv') {
        onExportCsv()
        showSaved()
      } else if (action === 'markdown') {
        onExportMarkdown()
        showSaved()
      } else {
        onPrint()
      }
    },
    [onExportCsv, onExportMarkdown, onPrint, showSaved],
  )

  const handleTriggerClick = () => {
    if (open) {
      setOpen(false)
    } else if (canExport) {
      pendingFocusRef.current = 'first'
      setOpen(true)
    }
  }

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!canExport) return
      pendingFocusRef.current = event.key === 'ArrowUp' ? 'last' : 'first'
      setOpen(true)
    }
  }

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    )
    const currentIndex = items.indexOf(document.activeElement as HTMLElement)
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      focusItem(currentIndex + 1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      focusItem(currentIndex <= 0 ? items.length - 1 : currentIndex - 1)
    } else if (event.key === 'Home') {
      event.preventDefault()
      focusItem(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      focusItem(items.length - 1)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      closeMenu(true)
    } else if (event.key === 'Tab') {
      triggerRef.current?.focus()
      setOpen(false)
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="btn-ghost no-print min-h-10 sm:min-h-8 whitespace-nowrap px-1.5 sm:px-2.5"
        disabled={!canExport}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={savedVisible ? 'Action plan saved' : 'Export plan'}
        title={
          canExport
            ? 'Export action plan as CSV (Excel), Print / PDF, or Markdown'
            : 'Complete the MIPS score to export a plan'
        }
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
      >
        {savedVisible ? (
          <Check className="h-3 w-3 text-care-700 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
        ) : (
          <Download className="h-3 w-3 text-ink-500 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
        )}
        <span className="hidden sm:inline">{savedVisible ? 'Saved' : 'Export plan'}</span>
        <span className="sm:hidden">{savedVisible ? 'Saved' : 'Export'}</span>
        <ChevronDown
          className={`h-3 w-3 text-ink-500 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>
      <span className="sr-only" aria-live="polite">
        {savedVisible ? 'Action plan saved' : ''}
      </span>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              aria-label="Export action plan"
              aria-orientation="vertical"
              onKeyDown={handleMenuKeyDown}
              style={{
                position: 'fixed',
                top: position.top,
                left: position.left,
                width: position.width,
                zIndex: 60,
              }}
              className="max-h-[min(340px,calc(100vh-16px))] overflow-y-auto rounded-xl border border-rule bg-white p-1.5 shadow-xl"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => handleSelect('csv')}
                className="group flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-clinical-50 focus:bg-clinical-50 focus:outline-none"
              >
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-clinical-200 bg-clinical-50 text-clinical-700">
                  <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[12px] font-semibold text-ink-900">CSV (Excel)</span>
                    <span className="rounded border border-clinical-200 bg-clinical-50 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.05em] text-clinical-700">
                      Recommended
                    </span>
                  </span>
                  <span className="mt-0.5 block text-[10.5px] leading-snug text-ink-600">
                    Spreadsheet worklist · Quality, PI, IA
                  </span>
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => handleSelect('print')}
                className="group flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-clinical-50 focus:bg-clinical-50 focus:outline-none"
              >
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-rule bg-ink-50 text-clinical-700">
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[12px] font-semibold text-ink-900">Print / PDF</span>
                  <span className="mt-0.5 block text-[10.5px] leading-snug text-ink-600">
                    1-page clinic huddle sheet
                  </span>
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => handleSelect('markdown')}
                className="group flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-clinical-50 focus:bg-clinical-50 focus:outline-none"
              >
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-rule bg-ink-50 text-clinical-700">
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[12px] font-semibold text-ink-900">Markdown (.md)</span>
                  <span className="mt-0.5 block text-[10.5px] leading-snug text-ink-600">
                    Plain-text notes &amp; tables
                  </span>
                </span>
              </button>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

export function WorkspaceDropOverlay({ visible }: { visible: boolean }) {
  if (!visible) return null
  return (
    <div
      className="no-print pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-ink-900/25 p-6 backdrop-blur-[2px]"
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
