'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { MONTH_NAMES } from '@/lib/format'
import type { Baseline, ResolvedReportPeriod } from '@/lib/report-period'

/**
 * Picking the period and what to measure it against.
 *
 * Every choice goes into the URL rather than component state, so a comparison
 * can be bookmarked, sent to the accountant, or reached with the back button,
 * and the server renders the figures rather than the browser.
 */
export default function ReportControls({
  period, baseline, today,
}: { period: ResolvedReportPeriod; baseline: Baseline; today: string }) {
  const router = useRouter()
  const params = useSearchParams()

  function go(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params.toString())
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key)
      else next.set(key, value)
    }
    router.push(`/reports?${next.toString()}`)
  }

  // Stepping is always one unit of whatever is being shown, so the arrows mean
  // the same thing whichever span is selected.
  function step(direction: -1 | 1) {
    if (period.span === 'custom') {
      const length = days(period.start, period.end)
      const start = shift(period.start, direction * length)
      const end = shift(period.end, direction * length)
      return go({ from: start, to: end })
    }
    if (period.span === 'year') return go({ y: String(period.year + direction) })
    const stepSize = period.span === 'quarter' ? 3 : 1
    const moved = period.month + direction * stepSize
    const year = period.year + Math.floor(moved / 12)
    const month = ((moved % 12) + 12) % 12
    go({ y: String(year), m: String(month) })
  }

  const thisYear = Number(today.slice(0, 4))
  const years = [thisYear + 1, thisYear, thisYear - 1, thisYear - 2]

  return (
    <div className="rc no-print">
      <div className="rc-group" role="group" aria-label="Length of period">
        {(['month', 'quarter', 'year', 'custom'] as const).map((span) => (
          <button
            key={span}
            type="button"
            className="rc-span"
            aria-pressed={period.span === span}
            onClick={() => go({ span })}
          >
            {span === 'custom' ? 'Custom' : span.charAt(0).toUpperCase() + span.slice(1)}
          </button>
        ))}
      </div>

      {period.span === 'custom' ? (
        <div className="rc-dates">
          <label>
            From
            <input
              type="date" className="input" value={period.start} max={period.end}
              onChange={(event) => go({ from: event.target.value })}
            />
          </label>
          <label>
            To
            <input
              type="date" className="input" value={period.end} min={period.start}
              onChange={(event) => go({ to: event.target.value })}
            />
          </label>
        </div>
      ) : (
        <div className="rc-pick">
          <button type="button" className="rc-step" onClick={() => step(-1)} aria-label={`Previous ${period.span}`}>
            <span aria-hidden="true">‹</span>
          </button>

          {period.span !== 'year' && (
            <label className="rc-field">
              <span className="rc-label">{period.span === 'quarter' ? 'Quarter' : 'Month'}</span>
              <select
                className="input" value={String(period.month)}
                onChange={(event) => go({ m: event.target.value })}
                aria-label={period.span === 'quarter' ? 'Quarter' : 'Month'}
              >
                {period.span === 'quarter'
                  ? [0, 1, 2, 3].map((q) => (
                    <option key={q} value={String(q * 3)}>{`Q${q + 1}`}</option>
                  ))
                  : MONTH_NAMES.map((name, index) => (
                    <option key={name} value={String(index)}>{name}</option>
                  ))}
              </select>
            </label>
          )}

          <label className="rc-field">
            <span className="rc-label">Year</span>
            <select
              className="input" value={String(period.year)}
              onChange={(event) => go({ y: event.target.value })}
              aria-label="Year"
            >
              {years.map((year) => <option key={year} value={String(year)}>{year}</option>)}
            </select>
          </label>

          <button type="button" className="rc-step" onClick={() => step(1)} aria-label={`Next ${period.span}`}>
            <span aria-hidden="true">›</span>
          </button>
        </div>
      )}

      <label className="rc-field rc-baseline">
        <span className="rc-label">Compared with</span>
        <select
          className="input" value={baseline}
          onChange={(event) => go({ b: event.target.value })}
          aria-label="Compared with"
        >
          <option value="previous">
            {period.span === 'custom' ? 'The stretch before it' : `The ${period.span} before`}
          </option>
          <option value="last-year">The same {period.span === 'custom' ? 'dates' : period.span} last year</option>
        </select>
      </label>
    </div>
  )
}

const DAY = 86_400_000
const utc = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))
const days = (start: string, end: string) => Math.round((utc(end) - utc(start)) / DAY) + 1
const shift = (iso: string, by: number) => new Date(utc(iso) + by * DAY).toISOString().slice(0, 10)
