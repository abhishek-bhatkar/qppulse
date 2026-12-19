import { Info } from 'lucide-react'
import { DISCLAIMER } from '../lib/constants'

export function Banner() {
  return (
    <div className="border-b border-ink-200 bg-ink-100/90 text-ink-700">
      <div className="mx-auto flex max-w-[1440px] items-center gap-2 px-4 py-1.5 sm:px-6 lg:px-8">
        <Info className="h-3.5 w-3.5 shrink-0 text-ink-500" aria-hidden="true" />
        <p className="text-[11.5px] font-medium leading-snug text-ink-700">{DISCLAIMER}</p>
      </div>
    </div>
  )
}
