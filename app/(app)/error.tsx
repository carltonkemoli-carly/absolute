'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import '@/components/failure.css'

// Every page in here is force-dynamic and reads from Supabase on each request,
// so a dropped connection, a timeout or a missing staff profile throws. Without
// this file that showed the framework's own crash screen: a blank page and
// "Application error: a client-side exception has occurred". This says what
// happened, in words, with a way back.
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('[page] ', error)
  }, [error])

  // A thrown guard is not a system fault, and should not be dressed as one.
  const denied = /not authorized|staff profile required/i.test(error.message)

  return (
    <main className="fail">
      <div className="fail-card">
        <h1>{denied ? 'You do not have access to that page' : 'That page could not be loaded'}</h1>
        {denied ? (
          <p>Your account does not cover this part of the system. If that looks wrong, ask the owner to check your role in Settings.</p>
        ) : (
          <>
            <p>
              Something went wrong fetching the records for this page. Nothing you have entered has
              been lost — this is about reading, not saving.
            </p>
            <p className="fail-why">
              It is usually a brief connection problem. Try again in a moment; if it keeps
              happening, check that the database is reachable.
            </p>
          </>
        )}
        <div className="fail-actions">
          {!denied && <button type="button" className="btn-primary" onClick={reset}>Try again</button>}
          <Link className="btn-ghost" href="/workday">Go to Today&rsquo;s work</Link>
        </div>
        {error.digest && <p className="fail-digest">Reference: {error.digest}</p>}
      </div>
    </main>
  )
}
