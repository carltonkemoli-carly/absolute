'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'
import PrintButton from '@/components/PrintButton'
import { packWorkbookAction } from './export-actions'

export default function PackActions({ start, end, label }: { start: string; end: string; label: string }) {
  const [busy, setBusy] = useState(false)

  async function download() {
    setBusy(true)
    try {
      const result = await packWorkbookAction(start, end, label)
      if ('error' in result) return void toast.error(result.error)

      // The action hands back base64 so the workbook never needs a public URL.
      const bytes = Uint8Array.from(atob(result.base64), (char) => char.charCodeAt(0))
      const url = URL.createObjectURL(new Blob([bytes], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = result.filename
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
      toast.success(`${result.filename} downloaded.`)
    } catch {
      toast.error('The workbook could not be built. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pack-actions no-print">
      <PrintButton />
      <button type="button" className="btn-primary" onClick={download} disabled={busy}>
        {busy ? 'Building…' : 'Download Excel'}
      </button>
    </div>
  )
}
