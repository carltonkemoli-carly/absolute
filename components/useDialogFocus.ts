'use client'

import { useEffect, useRef } from 'react'

// Everything a modal owes a keyboard, in one place.
//
// The automated sweep cannot see any of this. axe reads a rendered tree and
// checks names, roles and contrast; it never presses Tab. So both dialogs in
// this app passed every check while doing two things that make them unusable
// without a mouse:
//
//   1. Tab walked straight out of the dialog into the page behind it. The
//      page is still there, still focusable, just covered over — so the next
//      Tab moved focus to a button nobody can see, and the one after that to
//      another. A sighted keyboard user watches the focus ring vanish; a
//      screen-reader user is read a page that is not on screen.
//
//   2. Closing lost the user's place entirely. The delete button that opened
//      the dialog sits in a table row two thirds of the way down Vehicles.
//      Press Escape and focus fell back to <body>, so the next Tab started
//      again at the skip link and every row had to be walked a second time.
//      Nothing is announced, nothing looks broken, and the work is simply
//      gone.
//
// Focus goes to the dialog box itself rather than to its first button. That
// is deliberate: the box is what the screen reader should read on arrival
// (its name, its role, then its contents), and it is the only thing certain
// to exist. DeleteGuard opens before it knows what the delete would affect,
// so for a moment it has no buttons to focus at all — the previous code
// called .focus() on a ref that was still null and silently did nothing.
//
// Focusables are re-queried on every Tab rather than cached on open, for the
// same reason: the buttons arrive once the server answers.
export function useDialogFocus(open: boolean) {
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const box = boxRef.current
    if (!box) return

    // Where to put the user back. Captured before anything moves.
    const returnTo = document.activeElement as HTMLElement | null

    box.focus({ preventScroll: true })

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Tab') return
      const focusable = [...box!.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )].filter((element) => element.offsetParent !== null)

      // Nothing to move between: hold still rather than let Tab escape.
      if (focusable.length === 0) return event.preventDefault()

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement

      // Wrap at both ends. Focus sitting on the box itself counts as being
      // before the first item, so Tab enters the dialog and Shift+Tab lands
      // on the last item instead of leaving.
      if (active === box) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
      } else if (event.shiftKey && active === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      // Only if it is still on the page and still focusable. A delete that
      // succeeded has taken its own row away, and focusing a detached node
      // sends focus to <body> — the very thing this is here to prevent.
      if (returnTo && returnTo.isConnected && typeof returnTo.focus === 'function') {
        returnTo.focus({ preventScroll: true })
      }
    }
  }, [open])

  return boxRef
}
