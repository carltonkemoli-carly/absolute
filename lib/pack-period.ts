// Which stretch of time an accounts pack covers. A month is the usual handover,
// a quarter suits VAT, a year suits the annual return — so the pack takes all
// three rather than hard-coding the month.
import { monthRange, MONTH_NAMES, resolvePeriod } from '@/lib/format'

export type PackSpan = 'month' | 'quarter' | 'year'

export interface ResolvedPackPeriod {
  span: PackSpan
  year: number
  /** 0-11. For a quarter this is its first month; for a year it is 0. */
  month: number
  start: string
  end: string
  label: string
}

export function isPackSpan(value: string | undefined): value is PackSpan {
  return value === 'month' || value === 'quarter' || value === 'year'
}

export function resolvePackPeriod(
  sp: { y?: string; m?: string; span?: string },
  today: string,
): ResolvedPackPeriod {
  const span: PackSpan = isPackSpan(sp.span) ? sp.span : 'month'
  // Default to the month just gone, not the one still running: a pack is
  // something you hand over after a period has closed.
  const fallback = previousMonth(today)
  const { year, month } = sp.y !== undefined || sp.m !== undefined
    ? resolvePeriod(sp.y, sp.m)
    : fallback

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

function previousMonth(today: string): { year: number; month: number } {
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7)) - 1 // 0-11
  return month === 0 ? { year: year - 1, month: 11 } : { year, month: month - 1 }
}
