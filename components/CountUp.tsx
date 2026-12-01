'use client'

import { useEffect, useRef, useState } from 'react'
import { kes } from '@/lib/format'

// Named rather than a function, because a server component cannot hand a
// function to a client one.
export type CountFormat = 'kes' | 'number' | 'percent'
const FORMATS: Record<CountFormat, (n: number) => string> = {
  kes,
  number: (n) => String(Math.round(n)),
  percent: (n) => `${n.toFixed(1)}%`,
}

// A figure that counts up to its value the first time it is seen. The point is
// to make a large number feel large, so the count is eased, not linear.
//
// The finished text is rendered on the server and is what a screen reader
// reads; only the visible digits change. If the script never runs, or the
// system asks for reduced motion, the final value is simply there.
export default function CountUp({
  value, format = 'number', duration = 900, children,
}: {
  value: number
  format?: CountFormat
  duration?: number
  /** What the server rendered: the final text. Used until the count starts. */
  children: React.ReactNode
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [display, setDisplay] = useState<string | null>(null)

  useEffect(() => {
    const node = ref.current
    if (!node || !Number.isFinite(value) || value === 0) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const show = FORMATS[format] ?? FORMATS.number
    let frame = 0
    let start = 0
    const run = () => {
      const step = (now: number) => {
        if (!start) start = now
        const t = Math.min(1, (now - start) / duration)
        // Fast at first, settling at the end, so the final digits are readable.
        const eased = 1 - Math.pow(1 - t, 3)
        setDisplay(show(value * eased))
        if (t < 1) frame = requestAnimationFrame(step)
        else setDisplay(null) // hand back to the server-rendered text
      }
      frame = requestAnimationFrame(step)
    }

    if (!('IntersectionObserver' in window)) { run(); return () => cancelAnimationFrame(frame) }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { observer.disconnect(); run() }
    }, { threshold: 0.3 })
    observer.observe(node)
    return () => { observer.disconnect(); cancelAnimationFrame(frame) }
  }, [value, format, duration])

  return (
    <span ref={ref}>
      {display === null ? children : <span aria-hidden="true">{display}</span>}
    </span>
  )
}
