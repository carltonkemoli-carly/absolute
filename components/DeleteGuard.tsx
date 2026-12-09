'use client'

import { useEffect, useState } from 'react'
import { useDialogFocus } from './useDialogFocus'
import toast from 'react-hot-toast'
import type { DeleteTarget, DeleteVerdict } from '@/lib/delete-impact'
import { checkDeleteAction, deactivateDriverAction, retireVehicleAction } from '@/lib/delete-actions'
import './delete-guard.css'

// Replaces confirm('Delete X?') on records the books depend on.
//
// The old dialog asked a one-line question about a car whose deletion would
// also delete every fuel entry and service ever logged against it. This one
// asks the server what the delete would really do, then says so in shillings
// before offering the button — and where history would be destroyed, it does
// not offer the button at all.
export default function DeleteGuard({
  target, id, name, onDeleted, label = 'Delete', className = 'btn-ghost',
}: {
  target: DeleteTarget
  id: string
  name: string
  /** Runs the actual delete. Throws (server guard) are caught and shown. */
  onDeleted: () => Promise<void>
  label?: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [verdict, setVerdict] = useState<DeleteVerdict | null>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  // Focus goes to the box, traps inside it, and returns to the Delete button
  // that opened it. The old code focused a ref on the Cancel button, which is
  // null at this point: the buttons do not exist until the server says what
  // the delete would affect, and .focus() on null is a silent no-op.
  const boxRef = useDialogFocus(open)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  async function ask() {
    setOpen(true); setVerdict(null); setTyped('')
    setVerdict(await checkDeleteAction(target, id, name))
  }

  async function confirm() {
    setBusy(true)
    try {
      await onDeleted()
      setOpen(false)
    } catch (error) {
      // The server guard is the real gate; surface its wording verbatim.
      toast.error((error as Error).message || 'Could not delete that.', { duration: 9000 })
    } finally {
      setBusy(false)
    }
  }

  async function alternative() {
    setBusy(true)
    const run = target === 'vehicle' ? retireVehicleAction : deactivateDriverAction
    const { error } = await run(id)
    setBusy(false)
    if (error) return toast.error(error)
    toast.success(target === 'vehicle' ? `${name} is retired. Its records stay in the books.` : `${name} is now inactive.`)
    setOpen(false)
  }

  const canRetire = verdict && !verdict.allowed && (target === 'vehicle' || target === 'driver') && !!verdict.instead
  const nameMatches = !verdict?.requireTypedName || typed.trim().toLowerCase() === name.trim().toLowerCase()

  return (
    <>
      <button type="button" className={className} onClick={ask}>{label}</button>

      {open && (
        <div className="dg-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false) }}>
          <div
            className="dg"
            role="dialog"
            aria-modal="true"
            tabIndex={-1}
            ref={boxRef}
            // While the server is still answering there is no headline to
            // point at, and aria-labelledby to a missing id leaves the dialog
            // with no name at all. aria-busy tells a screen reader to expect
            // the content to change rather than read an empty box.
            {...(verdict
              ? { 'aria-labelledby': 'dg-title' }
              : { 'aria-label': `Checking what deleting ${name} would affect`, 'aria-busy': true })}
          >
            {!verdict ? (
              <p className="dg-checking">Checking what this would affect…</p>
            ) : (
              <>
                <div className="dg-head" data-severity={verdict.severity}>
                  <span className="dg-mark" aria-hidden="true">{verdict.allowed ? (verdict.severity === 'safe' ? '?' : '!') : '✕'}</span>
                  <h2 id="dg-title">{verdict.headline}</h2>
                </div>

                <div className="dg-body">
                  {verdict.detail.map((line) => <p key={line}>{line}</p>)}
                  {verdict.instead && <p className="dg-instead">{verdict.instead}</p>}
                </div>

                {verdict.allowed && verdict.requireTypedName && (
                  <label className="dg-type">
                    Type <b>{name}</b> to confirm
                    <input className="input" value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" />
                  </label>
                )}

                <div className="dg-actions">
                  <button type="button" className="btn-ghost" onClick={() => setOpen(false)} disabled={busy}>
                    {verdict.allowed ? 'Cancel' : 'Close'}
                  </button>
                  {canRetire && (
                    <button type="button" className="btn-primary" onClick={alternative} disabled={busy}>
                      {busy ? 'Saving…' : target === 'vehicle' ? 'Retire this car' : 'Mark inactive'}
                    </button>
                  )}
                  {verdict.allowed && (
                    <button type="button" className="dg-delete" onClick={confirm} disabled={busy || !nameMatches}>
                      {busy ? 'Deleting…' : `Delete ${name}`}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
