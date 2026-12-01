// A list page waits differently from a dashboard: a toolbar, then rows.
export default function Loading() {
  return (
    <div aria-busy="true" aria-live="polite">
      <span className="workspace-sr-only">Loading trips</span>
      <div className="m-skeleton" style={{ height: 26, width: 160, marginBottom: 10 }} />
      <div className="m-skeleton m-skeleton-text" style={{ width: 280, marginBottom: 22 }} />
      <div className="card" style={{ padding: '12px 14px', marginBottom: 14 }}>
        <div style={{ display: 'flex', gap: 10 }}>
          <div className="m-skeleton" style={{ height: 36, flex: 1, maxWidth: 420, borderRadius: 7 }} />
          <div className="m-skeleton" style={{ height: 36, width: 110, borderRadius: 7, marginLeft: 'auto' }} />
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          {[120, 130, 110, 120, 140].map((w, i) => <div key={i} className="m-skeleton" style={{ height: 34, width: w, borderRadius: 7 }} />)}
        </div>
      </div>
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {Array.from({ length: 8 }, (_, row) => (
          <div key={row} style={{ display: 'flex', gap: 16, alignItems: 'center', padding: '14px 16px', borderTop: row ? '1px solid var(--border)' : undefined }}>
            <div className="m-skeleton m-skeleton-text" style={{ width: 88 }} />
            <div className="m-skeleton m-skeleton-text" style={{ flex: 2 }} />
            <div className="m-skeleton m-skeleton-text" style={{ flex: 2 }} />
            <div className="m-skeleton m-skeleton-text" style={{ width: 90 }} />
          </div>
        ))}
      </div>
    </div>
  )
}
