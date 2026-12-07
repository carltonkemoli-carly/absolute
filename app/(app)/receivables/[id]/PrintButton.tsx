'use client'

import { useRouter } from 'next/navigation'
import PrintButton from '@/components/PrintButton'

export default function PrintBar() {
  const router = useRouter()
  return (
    <div className="no-print invoice-bar">
      <button type="button" className="btn-ghost print-trigger" onClick={() => router.push('/receivables')}>&larr; Back</button>
      <div style={{ flex: 1 }} />
      <PrintButton variant="primary" />
    </div>
  )
}
