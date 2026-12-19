import { ShieldExclamationPoint } from 'lucide-react'
import { DISCLAIMER } from '../lib/constants'

export function Banner() {
  return (
    <div className="sticky top-0 z-50 border-b border-amber-400/40 bg-ink-950 text-amber-50">
      <div className="mx-auto flex max-w-[1480px] items-center gap-2.5 px-4 py-2.5 sm:px-6 lg:px-8">
        <ShieldExclamationPoint className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
        <p className="text-[12.5px] font-medium leading-snug tracking-[0.005em] text-amber-50/95 sm:text-[13px]">
          {DISCLAIMER}
        </p>
      </div>
    </div>
  )
}
