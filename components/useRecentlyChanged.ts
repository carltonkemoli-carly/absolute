'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

// Remembers what the person just changed, for a couple of seconds.
//
// These pages re-render from the server after a save, so a row can move to a
// different column, leave a filtered list, or simply look identical to the
// fifty rows around it. Marking the changed records lets the list hold their
// colour briefly, which is the difference between "did that work?" and seeing
// that it did.
export function useRecentlyChanged(holdMs = 2000) {
  const [marked, setMarked] = useState<Set<string>>(() => new Set())
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  const mark = useCallback((ids: string | string[]) => {
    const list = Array.isArray(ids) ? ids : [ids]
    if (list.length === 0) return
    setMarked((previous) => {
      const next = new Set(previous)
      for (const id of list) next.add(id)
      return next
    })
    for (const id of list) {
      clearTimeout(timers.current.get(id))
      timers.current.set(id, setTimeout(() => {
        timers.current.delete(id)
        setMarked((previous) => {
          if (!previous.has(id)) return previous
          const next = new Set(previous)
          next.delete(id)
          return next
        })
      }, holdMs))
    }
  }, [holdMs])

  // A timer that fires after the component has gone would set state on nothing.
  useEffect(() => {
    const pending = timers.current
    return () => { for (const timer of pending.values()) clearTimeout(timer); pending.clear() }
  }, [])

  const has = useCallback((id: string) => marked.has(id), [marked])
  return { mark, has, count: marked.size }
}
