'use client'

// The last resort: an error in the root layout itself, where no shell and no
// stylesheet of ours is guaranteed to have loaded. It must therefore carry its
// own <html> and its own styling, and depend on nothing.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{
        margin: 0, minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24,
        background: '#f6f7fb', color: '#11204a',
        font: '400 15px/1.6 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      }}>
        <div style={{ maxWidth: 460, textAlign: 'center' }}>
          <h1 style={{ margin: '0 0 10px', fontSize: 20, fontWeight: 650 }}>Absolute Comfort Travel could not start</h1>
          <p style={{ margin: '0 0 8px', color: '#5b6782' }}>
            Something failed before the page could be drawn. Your records are not affected.
          </p>
          <p style={{ margin: '0 0 18px', color: '#5b6782' }}>
            Reload the page. If it keeps happening, the site needs attention rather than another try.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              padding: '10px 20px', border: 'none', borderRadius: 9, background: '#11204a',
              color: '#fff', font: 'inherit', fontWeight: 600, cursor: 'pointer',
            }}
          >
            Reload
          </button>
          {error.digest && <p style={{ marginTop: 16, fontSize: 12, color: '#8a93a8' }}>Reference: {error.digest}</p>}
        </div>
      </body>
    </html>
  )
}
