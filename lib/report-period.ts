import { MONTH_NAMES, monthRange } from '@/lib/format'
import { addDays, daysBetween, type ComparePeriod } from '@/lib/compare'

/**
 * Which stretch of trading a report is about, and what to measure it against.
 *
 * All of it lives in the URL, so a comparison can be bookmarked or sent to
 * someone and come back the same.
 *
 * The baseline rule is the part worth stating. For a named calendar unit —
 * a month, a quarter, a year — "last month" means the previous calendar
 * month, not the 30 days before this one. An early version matched lengths
 * instead and offered "2 Oct – 31 Oct" as November's baseline, which is
 * arithmetically defensible and not what anybody means. Length-matching is
 * kept only for a custom range, where there is no calendar unit to step back
 * through.
 */

export type ReportSpan = 'month' | 'quarter' | 'year' | 'custom'
export type Baseline = 'previous' | 'last-year'

export interface ResolvedReportPeriod extends ComparePeriod {
  span: ReportSpan
  year: number
  /** 0-indexed, matching the rest of the app's month handling. */
  month: number
}

export function isReportSpan(value: string | undefined): value is ReportSpan {
  return value === 'month' || value === 'quarter' || value === 'year' || value === 'custom'
}

export function isBaseline(value: string | undefined): value is Baseline {
  return value === 'previous' || value === 'last-year'
}

const isDate = (value: string | undefined): value is string => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value)

function toInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value)
  return Number.isInteger(parsed) ? parsed : fallback
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

function previousMonth(today: string): { year: number; month: number } {
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7)) - 1 // 0-indexed, this month
  return month === 0 ? { year: year - 1, month: 11 } : { year, month: month - 1 }
}

export function rangeLabel(start: string, end: string): string {
  const name = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTH_NAMES[Number(iso.slice(5, 7)) - 1].slice(0, 3)}`
  const sameYear = start.slice(0, 4) === end.slice(0, 4)
  return sameYear
    ? `${name(start)} – ${name(end)} ${end.slice(0, 4)}`
    : `${name(start)} ${start.slice(0, 4)} – ${name(end)} ${end.slice(0, 4)}`
}

export function resolveReportPeriod(
  sp: { span?: string; y?: string; m?: string; from?: string; to?: string },
  today: string,
): ResolvedReportPeriod {
  const span: ReportSpan = isReportSpan(sp.span) ? sp.span : 'month'

  if (span === 'custom') {
    // Either end may be missing or the wrong way round; a report should still
    // draw something rather than throw at a hand-edited URL.
    const a = isDate(sp.from) ? sp.from : addDays(today, -29)
    const b = isDate(sp.to) ? sp.to : today
    const [start, end] = a <= b ? [a, b] : [b, a]
    return { span, year: Number(start.slice(0, 4)), month: Number(start.slice(5, 7)) - 1, start, end, label: rangeLabel(start, end) }
  }

  const fallback = previousMonth(today)
  const year = toInt(sp.y, fallback.year)
  const month = clamp(toInt(sp.m, fallback.month), 0, 11)

  if (span === 'year') {
    return { span, year, month: 0, start: `${year}-01-01`, end: `${year}-12-31`, label: String(year) }
  }
  if (span === 'quarter') {
    const quarter = Math.floor(month / 3)
    const first = quarter * 3
    return {
      span, year, month: first,
      start: monthRange(year, first).start,
      end: monthRange(year, first + 2).end,
      label: `Q${quarter + 1} ${year}`,
    }
  }
  const { start, end } = monthRange(year, month)
  return { span, year, month, start, end, label: `${MONTH_NAMES[month]} ${year}` }
}

/**
 * The stretch to measure a period against.
 *
 * For a named unit this steps back through the calendar, which is what the
 * words mean. For a custom range there is no unit to step through, so the
 * baseline is the same number of days ending the day before it starts.
 */
export function baselineFor(period: ResolvedReportPeriod, kind: Baseline): ComparePeriod {
  const back = kind === 'last-year' ? 'year' : period.span

  if (period.span === 'custom') {
    if (kind === 'last-year') {
      const shift = (iso: string) => `${Number(iso.slice(0, 4)) - 1}${iso.slice(4)}`
      const start = safeDate(shift(period.start))
      const end = safeDate(shift(period.end))
      return { start, end, label: rangeLabel(start, end) }
    }
    const length = daysBetween(period.start, period.end)
    const end = addDays(period.start, -1)
    const start = addDays(end, -(length - 1))
    return { start, end, label: rangeLabel(start, end) }
  }

  if (period.span === 'year' || back === 'year') {
    if (period.span === 'year') {
      const year = period.year - 1
      return { start: `${year}-01-01`, end: `${year}-12-31`, label: String(year) }
    }
    const year = period.year - 1
    if (period.span === 'quarter') {
      const first = period.month
      return {
        start: monthRange(year, first).start,
        end: monthRange(year, first + 2).end,
        label: `Q${Math.floor(first / 3) + 1} ${year}`,
      }
    }
    const { start, end } = monthRange(year, period.month)
    return { start, end, label: `${MONTH_NAMES[period.month]} ${year}` }
  }

  if (period.span === 'quarter') {
    const first = period.month - 3
    const year = first < 0 ? period.year - 1 : period.year
    const normalised = first < 0 ? first + 12 : first
    return {
      start: monthRange(year, normalised).start,
      end: monthRange(year, normalised + 2).end,
      label: `Q${Math.floor(normalised / 3) + 1} ${year}`,
    }
  }

  const month = period.month - 1
  const year = month < 0 ? period.year - 1 : period.year
  const normalised = month < 0 ? 11 : month
  const { start, end } = monthRange(year, normalised)
  return { start, end, label: `${MONTH_NAMES[normalised]} ${year}` }
}

// 29 February has no counterpart in a common year. Falling back to the 28th
// keeps the comparison inside the right month instead of rolling into March.
function safeDate(iso: string): string {
  const year = Number(iso.slice(0, 4))
  const month = Number(iso.slice(5, 7)) - 1
  const day = Number(iso.slice(8, 10))
  const lastOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(Math.min(day, lastOfMonth)).padStart(2, '0')}`
}
