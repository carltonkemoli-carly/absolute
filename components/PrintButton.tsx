'use client'

/**
 * The one print control in the app. Every page that is meant to be handed in
 * uses this, so the button sits in the same place, says the same thing, and
 * produces the same A4 document (see app/print.css).
 */
export default function PrintButton({ label = 'Print / Save PDF', variant = 'ghost' }: {
  label?: string
  /** 'primary' on a document page where printing is the point of the page. */
  variant?: 'ghost' | 'primary'
}) {
  return (
    <button
      type="button"
      className={`${variant === 'primary' ? 'btn-primary' : 'btn-ghost'} print-trigger no-print`}
      onClick={() => window.print()}
    >
      {label}
    </button>
  )
}
