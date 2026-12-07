'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { MONTH_NAMES } from '@/lib/format'
import type { PackSpan } from '@/lib/pack-period'

const SPANS: { key: PackSpan; label: string; hint: string }[] = [
  { key: 'month', label: 'Month', hint: 'The usual monthly handover' },
  { key: 'quarter', label: 'Quarter', hint: 'Three months together, for VAT' },
  { key: 'year', label: 'Year', hint: 'The whole year, for the annual return' },
]

export default function PeriodPicker({ span, year, month }: { span: PackSpan; year: number; month: number }) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()

  function go(next: { span?: PackSpan; year?: number; month?: number }) {
    const q = new URLSearchParams(params)
    q.set('span', next.span ?? span)
    q.set('y', String(next.year ?? year))
    q.set('m', String(next.month ?? month))
    router.push(`${pathname}?${q.toString()}`)
  }

  // Stepping back and forth moves by whatever the span is, so the arrows mean
  // what the label says.
  function step(direction: -1 | 1) {
    if (span === 'year') return go({ year: year + direction })
    const jump = span === 'quarter' ? 3 : 1
    const absolute = year * 12 + month + direction * jump
    go({ year: Math.floor(absolute / 12), month: ((absolute % 12) + 12) % 12 })
  }

  const label = span === 'year' ? String(year)
    : span === 'quarter' ? `Q${Math.floor(month / 3) + 1} ${year}`
      : `${MONTH_NAMES[month]} ${year}`

  return (
    <div className="pk">
      <div className="pk-spans" role="group" aria-label="Length of period">
        {SPANS.map((option) => (
          <button
            key={option.key}
            type="button"
            title={option.hint}
            aria-pressed={option.key === span}
            data-on={option.key === span || undefined}
            onClick={() => go({ span: option.key })}
          >
            {option.label}
          </button>
        ))}
      </div>
      <div className="pk-step">
        <button type="button" onClick={() => step(-1)} aria-label={`Previous ${span}`}>‹</button>
        <span className="pk-label font-display">{label}</span>
        <button type="button" onClick={() => step(1)} aria-label={`Next ${span}`}>›</button>
      </div>
    </div>
  )
}
