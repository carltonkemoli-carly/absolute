// Shown while a page's data is being fetched. It holds the shape of a typical
// page — a heading, a row of figures, two panels — so the real content lands in
// place rather than pushing a blank screen around.
export default function Loading() {
  return (
    <div aria-busy="true" aria-live="polite">
      <span className="workspace-sr-only">Loading</span>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, marginBottom: 22 }}>
        <div style={{ flex: 1, maxWidth: 320 }}>
          <div className="m-skeleton" style={{ height: 26, width: '55%' }} />
          <div className="m-skeleton m-skeleton-text" style={{ width: '80%', marginTop: 10 }} />
        </div>
        <div className="m-skeleton" style={{ height: 36, width: 180, borderRadius: 9 }} />
      </div>
      <div className="grid-stats" style={{ marginBottom: 14 }}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card" style={{ padding: '15px 17px 14px' }}>
            <div className="m-skeleton m-skeleton-text" style={{ width: '45%' }} />
            <div className="m-skeleton" style={{ height: 26, width: '70%', margin: '10px 0 12px' }} />
            <div className="m-skeleton m-skeleton-text" style={{ width: '60%' }} />
          </div>
        ))}
      </div>
      <div className="grid-2">
        {[0, 1].map((i) => (
          <div key={i} className="card" style={{ padding: '16px 18px' }}>
            <div className="m-skeleton m-skeleton-text" style={{ width: '35%', marginBottom: 16 }} />
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '7px 0' }}>
                <div className="m-skeleton" style={{ height: 10, width: 10, borderRadius: 99 }} />
                <div className="m-skeleton m-skeleton-text" style={{ flex: 1 }} />
                <div className="m-skeleton m-skeleton-text" style={{ width: 70 }} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
