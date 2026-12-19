import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)'

function subscribeReducedMotion(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {}
  }
  const media = window.matchMedia(REDUCED_QUERY)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

function getReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia(REDUCED_QUERY).matches
}

/**
 * Eases a displayed number toward `target` over `duration` ms with
 * exponential ease-out. Snaps immediately when reduced motion is active.
 */
export function useAnimatedNumber(target: number, duration = 360): number {
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    () => false,
  )
  const [value, setValue] = useState(target)
  const currentRef = useRef(target)
  const frameRef = useRef<number | null>(null)

  useEffect(() => {
    if (!Number.isFinite(target) || duration <= 0 || reducedMotion) {
      currentRef.current = target
      return
    }
    const from = currentRef.current
    if (from === target) return

    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration))
      const eased = 1 - Math.pow(1 - t, 3)
      const next = from + (target - from) * eased
      currentRef.current = next
      setValue(next)
      if (t < 1) {
        frameRef.current = requestAnimationFrame(step)
      } else {
        currentRef.current = target
        setValue(target)
        frameRef.current = null
      }
    }

    frameRef.current = requestAnimationFrame(step)
    return () => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current)
        frameRef.current = null
      }
    }
  }, [target, duration, reducedMotion])

  if (!Number.isFinite(target) || duration <= 0 || reducedMotion) return target
  return value
}
