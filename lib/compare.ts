import { monthlyPL, combinePL, type PL, type PLInput } from '@/lib/finance'

/**
 * Comparing two stretches of trading.
 *
 * The trend chart answers "how is the business doing" only if you can hold
 * twelve months in your head and do the subtraction yourself. This does the
 * subtraction, and — the harder half — is honest about when a comparison is
 * not yet a comparison:
 *
 *   - A period still running is trimmed on both sides. December measured to
 *     the 8th is set against November's first 8 days, so the two cover the
 *     same amount of trading rather than the same calendar names.
 *   - Trimming cannot fix a charge that lands per month rather than per trip.
 *     Vehicle hire and the wage run are charged in full whatever the date, so
 *     a part-month holds all of them against a few days of fares. Those lines
 *     are withheld with a reason rather than shown as a number that is wrong
 *     by three weeks.
 *   - Unequal calendar lengths are stated, not absorbed.
 *   - A baseline of zero yields no percentage at all, rather than infinity.
 *
 * Everything here is pure: the caller fetches once, wide enough for both
 * periods, and passes the records in.
 */

export interface ComparePeriod {
  start: string
  end: string
  label: string
}

export interface LineChange {
  key: string
  label: string
  current: number
  baseline: number
  change: number
  /** null when the baseline is zero: there is no percentage of nothing. */
  percent: number | null
  risingIsGood: boolean
  comparable: boolean
  note?: string
}

export interface LikeForLike {
  applied: boolean
  elapsedDays: number
  totalDays: number
  currentCutoff: string
  baselineCutoff: string
}

export interface Comparison {
  period: ComparePeriod
  baselinePeriod: ComparePeriod
  current: PL
  baseline: PL
  lines: LineChange[]
  likeForLike: LikeForLike
  caveats: string[]
}

// --- Dates ------------------------------------------------------------------
// Plain ISO strings throughout. Dates are counted inclusively, because a
// period that runs from the 1st to the 1st is one day of trading, not zero.
const DAY = 86_400_000

function utc(iso: string): number {
  return Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))
}

export function daysBetween(start: string, end: string): number {
  return Math.round((utc(end) - utc(start)) / DAY) + 1
}

export function addDays(iso: string, days: number): string {
  return new Date(utc(iso) + days * DAY).toISOString().slice(0, 10)
}

function minDate(a: string, b: string): string {
  return a <= b ? a : b
}

/** Every YYYY-MM the range touches, so the P&L can be built month by month. */
export function monthKeys(start: string, end: string): string[] {
  const keys: string[] = []
  let year = Number(start.slice(0, 4))
  let month = Number(start.slice(5, 7))
  const last = end.slice(0, 7)
  for (;;) {
    const key = `${year}-${String(month).padStart(2, '0')}`
    keys.push(key)
    if (key >= last) break
    month += 1
    if (month > 12) { month = 1; year += 1 }
  }
  return keys
}

// --- The P&L of an arbitrary stretch ----------------------------------------
// finance.ts works a month at a time, because the monthly-hire charge is a
// monthly fact. A range that starts or ends mid-month is built from the
// records inside it and costed by the same engine, so a comparison can never
// disagree with the figures the rest of the app shows.
function plFor(input: PLInput, start: string, end: string): PL {
  const within = (date: string) => date >= start && date <= end
  const months = monthKeys(start, end)
  const parts = months.map((ym) => {
    const inMonth = (date: string) => date.slice(0, 7) === ym && within(date)
    return monthlyPL({
      trips: input.trips.filter((t) => inMonth(t.trip_date)),
      fuel: input.fuel.filter((f) => inMonth(f.fuel_date)),
      expenses: input.expenses.filter((e) => inMonth(e.expense_date)),
      services: input.services.filter((s) => inMonth(s.service_date)),
      vehicles: input.vehicles,
    })
  })
  return combinePL(parts)
}

// --- The comparison ---------------------------------------------------------
const LINES: { key: keyof PL; label: string; risingIsGood: boolean; monthlyCharge?: boolean }[] = [
  { key: 'revenue', label: 'Transport revenue (gross billings)', risingIsGood: true },
  { key: 'express', label: 'Expressway tolls re-charged', risingIsGood: true },
  { key: 'netRevenue', label: 'Revenue after tolls', risingIsGood: true },
  { key: 'fuel', label: 'Fuel', risingIsGood: false },
  // Charged for the whole month on the first of it, so a part-month holds a
  // full month of these against a few days of fares.
  { key: 'hire', label: 'Vehicle hire', risingIsGood: false, monthlyCharge: true },
  { key: 'wages', label: 'Driver wages', risingIsGood: false, monthlyCharge: true },
  { key: 'servicing', label: 'Servicing and repairs', risingIsGood: false },
  { key: 'otherExpenses', label: 'Other operating costs', risingIsGood: false },
  { key: 'costs', label: 'Total recorded costs', risingIsGood: false, monthlyCharge: true },
  { key: 'net', label: 'Result after recorded costs', risingIsGood: true, monthlyCharge: true },
]

/**
 * Compare a period against a baseline, both costed by the canonical P&L.
 *
 * `input` must hold every record either period could touch — the caller
 * fetches from the baseline's start to the period's end in one go.
 */
export function comparePeriods(
  input: PLInput,
  period: ComparePeriod,
  baselinePeriod: ComparePeriod,
  today: string,
): Comparison {
  const totalDays = daysBetween(period.start, period.end)
  // A period that has not finished holds only the days up to today.
  const unfinished = today < period.end
  const currentCutoff = unfinished ? (today < period.start ? period.start : today) : period.end
  const elapsedDays = today < period.start ? 0 : daysBetween(period.start, currentCutoff)

  // Trim the baseline to the same number of days from its own start, so the
  // two sides hold the same amount of trading, not the same calendar names.
  const baselineCutoff = unfinished && elapsedDays > 0
    ? minDate(addDays(baselinePeriod.start, elapsedDays - 1), baselinePeriod.end)
    : baselinePeriod.end

  const current = plFor(input, period.start, currentCutoff)
  const baseline = plFor(input, baselinePeriod.start, baselineCutoff)

  const caveats: string[] = []
  if (unfinished) {
    caveats.push(
      `${period.label} is still running: ${elapsedDays} of ${totalDays} days. ` +
      `${baselinePeriod.label} is measured over its first ${elapsedDays} days too, so the two cover the same amount of trading.`,
    )
    caveats.push(
      'Vehicle hire and the wage run are charged for a whole month whatever the date, so a part-month ' +
      'carries a full month of them against part of a month of fares. Profit and the costs that make it up ' +
      'are left uncompared until the period is over.',
    )
  }
  // Calendar units are not all the same length. October is a day longer than
  // November — about 3% more trading — and that difference is real even when
  // both periods are over, so it is stated rather than silently absorbed.
  const baselineDays = daysBetween(baselinePeriod.start, baselinePeriod.end)
  if (!unfinished && baselineDays !== totalDays) {
    const gap = Math.abs(baselineDays - totalDays)
    caveats.push(
      `${period.label} has ${totalDays} days and ${baselinePeriod.label} has ${baselineDays}, ` +
      `so ${baselineDays > totalDays ? baselinePeriod.label : period.label} had ` +
      `${gap} more ${gap === 1 ? 'day' : 'days'} to trade in.`,
    )
  }

  if (!current.costsComplete) caveats.push(`No wages are recorded in ${period.label}, so its costs are understated.`)
  if (!baseline.costsComplete) caveats.push(`No wages are recorded in ${baselinePeriod.label}, so its costs are understated.`)

  const lines = LINES.map(({ key, label, risingIsGood, monthlyCharge }) => {
    const a = Number(current[key])
    const b = Number(baseline[key])
    // A whole-month charge compared against part of a month is the one case
    // trimming cannot rescue.
    const comparable = !(unfinished && monthlyCharge)
    return {
      key: String(key),
      label,
      current: a,
      baseline: b,
      change: a - b,
      percent: b === 0 ? null : (a - b) / Math.abs(b),
      risingIsGood,
      comparable,
      note: comparable ? undefined : `Charged monthly in full, so it cannot be compared until ${period.label} is over.`,
    }
  })

  return {
    period,
    baselinePeriod,
    current,
    baseline,
    lines,
    likeForLike: {
      applied: unfinished && elapsedDays > 0,
      elapsedDays,
      totalDays,
      currentCutoff,
      baselineCutoff,
    },
    caveats,
  }
}

// --- Why the result moved ---------------------------------------------------
// The table says every line moved. It does not say which of those movements
// is the reason the result moved, and that is the question actually asked:
// "we made less last month — what happened?"
//
// Because net = netRevenue - costs and costs is the sum of its five parts,
// the answer is arithmetic rather than estimation. Each part's effect on the
// result is its own change, signed by whether it is income or cost, and those
// effects add up to the movement exactly. The test asserts that identity to
// the shilling; if finance.ts ever composes net differently it breaks, rather
// than quietly reporting effects that do not add up.
//
// netRevenue is one driver rather than revenue and tolls separately. Tolls are
// re-charged to the client, so they sit in revenue as income and in express as
// cost: splitting them would draw two large bars that cancel and explain
// nothing.
//
// `short` is for running prose. The full label belongs in a table column where
// there is room to be exact; dropped into a sentence it reads "the largest
// cause was fares, after tolls passed through, down Ksh 23,090", which is
// three commas doing two different jobs.
const DRIVERS: { key: keyof PL; label: string; short: string; income?: boolean }[] = [
  { key: 'netRevenue', label: 'Fares, after tolls passed through', short: 'fares', income: true },
  { key: 'fuel', label: 'Fuel', short: 'fuel' },
  { key: 'hire', label: 'Vehicle hire', short: 'vehicle hire' },
  { key: 'wages', label: 'Driver wages', short: 'driver wages' },
  { key: 'servicing', label: 'Servicing and repairs', short: 'servicing and repairs' },
  { key: 'otherExpenses', label: 'Other operating costs', short: 'other operating costs' },
]

export interface BridgeDriver {
  key: string
  label: string
  /** The same line named for use inside a sentence. */
  short: string
  /** What this line did to the result. Positive helped, negative hurt. */
  effect: number
  /** Its own movement, before the sign flip that cost lines get. */
  movement: number
  income: boolean
  /** Share of the total movement of all drivers, for sizing a bar: 0 to 1. */
  weight: number
}

export interface ProfitBridge {
  from: number
  to: number
  change: number
  /** Biggest cause first, which is the order the question is asked in. */
  drivers: BridgeDriver[]
  /**
   * False while the period is still running: the result itself is not
   * comparable then, so neither is the account of why it moved.
   */
  comparable: boolean
  reason?: string
}

export function profitBridge(comparison: Comparison): ProfitBridge {
  const { current, baseline, lines, period } = comparison
  const netLine = lines.find((line) => line.key === 'net')
  const comparable = netLine ? netLine.comparable : true

  const raw = DRIVERS.map(({ key, label, short, income }) => {
    const movement = Number(current[key]) - Number(baseline[key])
    return { key: String(key), label, short, movement, income: !!income, effect: income ? movement : -movement }
  })

  // Weights are shares of total movement, not of the net change. A month where
  // revenue fell 100k and costs fell 95k moved the result by only 5k, and
  // sizing bars against that 5k would draw both twenty times the width of the
  // box.
  const totalMovement = raw.reduce((sum, driver) => sum + Math.abs(driver.effect), 0)

  const drivers = raw
    .map((driver) => ({ ...driver, weight: totalMovement === 0 ? 0 : Math.abs(driver.effect) / totalMovement }))
    .sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect))

  return {
    from: baseline.net,
    to: current.net,
    change: current.net - baseline.net,
    drivers,
    comparable,
    reason: comparable
      ? undefined
      : `Vehicle hire and wages are charged for a whole month whatever the date, so what moved the result cannot be totted up until ${period.label} is over.`,
  }
}
