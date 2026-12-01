'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'

// Content that arrives as it is scrolled to.
//
// React owns the shown/hidden state rather than a script reaching in and
// setting an attribute: these pages stream, so an outside mutation can land on
// a branch React has not hydrated yet, and React then reports a mismatch and
// refuses to patch it. Children are still rendered on the server.
export default function Reveal({
  as: Tag = 'div', className = '', children, ...rest
}: {
  as?: 'div' | 'section'
  className?: string
  children: ReactNode
} & React.HTMLAttributes<HTMLElement>) {
  const ref = useRef<HTMLElement>(null)
  const [shown, setShown] = useState(false)

  useEffect(() => {
    const node = ref.current
    if (!node || shown) return
    if (!('IntersectionObserver' in window)) {
      // Nothing to watch with. Show it and leave it: the stylesheet's
      // reduced-motion block already shows every `.m-reveal` outright, so
      // readers who ask for less movement never depend on this at all.
      node.setAttribute('data-shown', 'true')
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        setShown(true)
      },
      // A little before it is fully in view, so it has settled by the time it
      // is being read.
      { rootMargin: '0px 0px -8% 0px', threshold: 0.01 },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [shown])

  return (
    <Tag
      ref={ref as React.Ref<HTMLDivElement & HTMLElement>}
      className={`m-reveal ${className}`.trim()}
      data-shown={shown || undefined}
      {...rest}
    >
      {children}
    </Tag>
  )
}
