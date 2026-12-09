'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'

/**
 * Says which page just loaded, and puts focus into it.
 *
 * A client-side navigation replaces the content without a page load, so a
 * screen reader is told nothing: the user activates a link and, as far as the
 * announcement goes, nothing happens. Focus stays on <body> too, so the next
 * Tab starts again at the top of the document.
 *
 * The timing is the whole difficulty. The heading arrives with the streamed
 * server component, not with the route change, so reading it on a fixed delay
 * announced the layout's title — "Absolute Comfort Travel, loaded." — on every
 * page. Polling until the heading commits says the right thing without
 * guessing how long the server will take.
 */
export default function RouteAnnouncer({ contentId }: { contentId: string }) {
  const pathname = usePathname()
  const [message, setMessage] = useState('')
  // On a fresh page load the browser already puts focus at the start of the
  // document, which is where it belongs: that is what makes the skip link and
  // the navigation reachable with one Tab. Moving focus into the content on
  // first mount would take that away and leave the whole sidebar behind the
  // user. Only a navigation needs focus moved, because only a navigation
  // replaces the content without the browser doing anything about it.
  const firstRender = useRef(true)

  useEffect(() => {
    let cancelled = false
    let timer = 0
    const deadline = Date.now() + 2000

    function announce() {
      if (cancelled) return
      const region = document.getElementById(contentId)
      const heading = region?.querySelector('h1')?.textContent?.trim()
      if (!heading && Date.now() < deadline) {
        timer = window.setTimeout(announce, 60)
        return
      }
      setMessage(`${heading || document.title.split('·')[0].trim() || 'Page'}, loaded.`)

      // Moving focus is right after a navigation and wrong in the middle of
      // typing: a background refresh must not pull the caret out of a form.
      const active = document.activeElement as HTMLElement | null
      const busy = active && active !== document.body &&
        active.closest('input, textarea, select, [contenteditable="true"]')
      if (!firstRender.current && !busy) region?.focus({ preventScroll: true })
      firstRender.current = false
    }

    timer = window.setTimeout(announce, 60)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [pathname, contentId])

  return (
    <div
      data-route-announcer
      className="workspace-sr-only"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {message}
    </div>
  )
}
