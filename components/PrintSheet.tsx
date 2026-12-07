import type { Company } from '@/lib/types'
import '@/app/print.css'

/**
 * Wraps a page that is meant to be handed in, and puts the company name, the
 * document and the period at the top and bottom of *every* printed sheet —
 * not just the first.
 *
 * Why a table and not `position: fixed`: a fixed element in a print stylesheet
 * reads like the obvious answer, and it is what the first version of this did,
 * but Chromium paints it on one sheet only — the PDF had a lone footer floating
 * in the middle of the last page. A thead/tfoot is the one construct browsers
 * genuinely repeat on each page of a table that spans several, which is the
 * same mechanism that keeps a schedule's column headings on page 2. So the
 * whole document is laid out as one single-cell table.
 *
 * Page numbers are deliberately not here. CSS `counter(page)` is only defined
 * inside `@page` margin boxes, which Chromium does not implement; attempting it
 * printed "Page 0 of 0". The browser's own print dialog adds real page numbers
 * when "Headers and footers" is ticked, and that one works.
 */
export default function PrintSheet({ company, document, period, children }: {
  company: Company
  /** What this is, e.g. "Accounts pack" or "Invoice INV-0041". */
  document: string
  /** The period or date the figures cover, if the document has one. */
  period?: string
  children: React.ReactNode
}) {
  // The day the paper was produced. A hand-in that does not say when it was run
  // cannot be told apart from a stale copy of the same document.
  const printed = new Date().toLocaleDateString('en-KE', {
    day: 'numeric', month: 'short', year: 'numeric',
  })
  const caption = `${company.name} · ${document}${period ? ` · ${period}` : ''}`

  return (
    <table className="print-frame">
      <thead className="print-run-head">
        <tr><th scope="col">{caption}</th></tr>
      </thead>
      <tfoot className="print-run-foot">
        <tr><td>{caption} · Printed {printed}</td></tr>
      </tfoot>
      <tbody>
        <tr><td>{children}</td></tr>
      </tbody>
    </table>
  )
}
