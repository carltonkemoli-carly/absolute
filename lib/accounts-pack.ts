// The accounts pack: the thing you hand to an accountant.
//
// A trend chart is not a handover. What a bookkeeper needs is a profit and
// loss with supporting schedules that add up to it, so each figure can be
// traced back to the records behind it, plus an honest note about what is
// still missing. That last part matters more than it sounds: a pack that
// quietly omits unlogged wages looks like a profitable month.
//
// Every schedule carries a `tie`, which is the P&L line it must equal. The
// page shows whether it does, and tests/accounts-pack.cjs fails if it does
// not. A schedule that does not reconcile is a bug, not a rounding opinion.
import type { Contractor, Driver, Invoice } from '@/lib/types'
import { WAGES_CATEGORY, isEarnedTrip, periodPL, type PL, type PLInput } from '@/lib/finance'
import { monthCloseChecks, type CloseCheck } from '@/lib/month-close'

export interface PackRow {
  label: string
  /** Secondary identifier — a plate, a code, a category. */
  detail?: string
  /** How many records make up the amount, where that helps. */
  count?: number
  amount: number
}

export interface PackSchedule {
  key: string
  title: string
  /** Heading for the first column, e.g. "Supplier" or "Vehicle". */
  rowHeading: string
  /** What this schedule is for, in one sentence, printed under the heading. */
  note: string
  columns: { count?: string; amount: string }
  rows: PackRow[]
  total: number
  /** The P&L line this must equal, and whether it does. */
  tie: { line: string; expected: number; difference: number; ok: boolean }
}

export interface PackPeriod {
  label: string
  start: string
  end: string
  /** 'YYYY-MM' keys, in order. */
  months: string[]
}

export interface AccountsPack {
  period: PackPeriod
  pl: PL
  schedules: PackSchedule[]
  /** Balances at the period end — not P&L, stated separately. */
  receivables: { total: number; current: number; overdue: number; rows: PackRow[] }
  /** What is missing or unfinished, so the pack never overstates itself. */
  declaration: {
    /** No check is failing: no figure is known to be wrong. */
    complete: boolean
    /** Nothing outstanding at all — the only state that may claim completeness. */
    settled: boolean
    lines: string[]
    checks: CloseCheck[]
  }
  /** True when every schedule reconciles to its P&L line. */
  reconciles: boolean
}

export interface PackInput extends PLInput {
  contractors: Contractor[]
  drivers: Driver[]
  invoices: Invoice[]
  today: string
}

const sum = <T>(rows: T[], pick: (row: T) => number): number =>
  rows.reduce((total, row) => total + Number(pick(row) || 0), 0)

const round2 = (n: number): number => Math.round(n * 100) / 100

// Amounts are stored to 2dp, so anything under half a cent is representation
// noise rather than a real break.
const TIE_TOLERANCE = 0.005

function tie(line: string, expected: number, total: number): PackSchedule['tie'] {
  const difference = round2(total - expected)
  return { line, expected: round2(expected), difference, ok: Math.abs(difference) < TIE_TOLERANCE }
}

/** Group rows by a key, then sort biggest first so the page reads top-down. */
function group<T>(rows: T[], keyOf: (row: T) => string, amountOf: (row: T) => number): Map<string, { count: number; amount: number }> {
  const out = new Map<string, { count: number; amount: number }>()
  for (const row of rows) {
    const key = keyOf(row)
    const entry = out.get(key) ?? { count: 0, amount: 0 }
    entry.count += 1
    entry.amount += Number(amountOf(row) || 0)
    out.set(key, entry)
  }
  return out
}

function toRows(
  grouped: Map<string, { count: number; amount: number }>,
  name: (key: string) => { label: string; detail?: string },
): PackRow[] {
  return Array.from(grouped.entries())
    .map(([key, entry]) => ({ ...name(key), count: entry.count, amount: round2(entry.amount) }))
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label))
}

export function monthsBetween(start: string, end: string): string[] {
  const months: string[] = []
  let [year, month] = [Number(start.slice(0, 4)), Number(start.slice(5, 7))]
  const last = end.slice(0, 7)
  for (let guard = 0; guard < 240; guard++) {
    const key = `${year}-${String(month).padStart(2, '0')}`
    months.push(key)
    if (key >= last) break
    month += 1
    if (month > 12) { month = 1; year += 1 }
  }
  return months
}

export function buildAccountsPack(input: PackInput, period: { label: string; start: string; end: string }): AccountsPack {
  const months = monthsBetween(period.start, period.end)
  const inPeriod = <T>(rows: T[], dateOf: (row: T) => string) =>
    rows.filter((row) => {
      const date = dateOf(row)
      return date >= period.start && date <= period.end
    })

  const trips = inPeriod(input.trips, (t) => t.trip_date)
  const fuel = inPeriod(input.fuel, (f) => f.fuel_date)
  const expenses = inPeriod(input.expenses, (e) => e.expense_date)
  const services = inPeriod(input.services, (s) => s.service_date)
  const earned = trips.filter(isEarnedTrip)

  // The P&L is the canonical one. The pack never recomputes profit.
  const pl = periodPL({ trips, fuel, expenses, services, vehicles: input.vehicles }, months)

  const plateOf = (id: string | null): string =>
    input.vehicles.find((v) => v.id === id)?.plate ?? 'No vehicle recorded'
  const supplierOf = (id: string | null): { label: string; detail?: string } => {
    const found = input.contractors.find((c) => c.id === id)
    return found ? { label: found.name, detail: found.code ?? undefined } : { label: 'No supplier recorded' }
  }

  const schedules: PackSchedule[] = []

  // 1 — Revenue. Gross billings, which is what the P&L calls revenue: fares
  // plus the expressway tolls re-charged to the client.
  schedules.push({
    key: 'revenue',
    rowHeading: 'Supplier',
    title: 'Schedule 1 — Transport revenue by supplier',
    note: 'Completed trips only. Gross billings, so expressway tolls re-charged to the client are included; they are taken out again in the profit statement because they are a pass-through.',
    columns: { count: 'Trips', amount: 'Billed' },
    rows: toRows(group(earned, (t) => t.contractor_id ?? '', (t) => Number(t.amount)), supplierOf),
    total: round2(sum(earned, (t) => t.amount)),
    tie: tie('Transport revenue', pl.revenue, sum(earned, (t) => t.amount)),
  })

  // 2 — Tolls, separated so the pass-through is visible rather than asserted.
  const tolls = earned.filter((t) => Number(t.express_charges || 0) > 0)
  schedules.push({
    key: 'express',
    rowHeading: 'Supplier',
    title: 'Schedule 2 — Expressway tolls re-charged',
    note: 'Paid on the client\'s behalf and billed back at cost. Included in revenue above and deducted before margin, so it creates no profit either way.',
    columns: { count: 'Trips', amount: 'Tolls' },
    rows: toRows(group(tolls, (t) => t.contractor_id ?? '', (t) => Number(t.express_charges)), supplierOf),
    total: round2(sum(tolls, (t) => t.express_charges)),
    tie: tie('Expressway tolls', pl.express, sum(tolls, (t) => t.express_charges)),
  })

  // 3 — Fuel.
  schedules.push({
    key: 'fuel',
    rowHeading: 'Vehicle',
    title: 'Schedule 3 — Fuel by vehicle',
    note: 'Every fuel entry dated in the period. Entries recorded at a station without a vehicle are listed separately.',
    columns: { count: 'Fills', amount: 'Cost' },
    rows: toRows(group(fuel, (f) => f.vehicle_id ?? '', (f) => Number(f.amount)), (id) => ({ label: plateOf(id || null) })),
    total: round2(sum(fuel, (f) => f.amount)),
    tie: tie('Fuel', pl.fuel, sum(fuel, (f) => f.amount)),
  })

  // 4 — Servicing.
  schedules.push({
    key: 'servicing',
    rowHeading: 'Vehicle',
    title: 'Schedule 4 — Servicing and repairs by vehicle',
    note: 'Garage work dated in the period, at the cost recorded against it.',
    columns: { count: 'Jobs', amount: 'Cost' },
    rows: toRows(group(services, (s) => s.vehicle_id ?? '', (s) => Number(s.cost)), (id) => ({ label: plateOf(id || null) })),
    total: round2(sum(services, (s) => s.cost)),
    tie: tie('Servicing', pl.servicing, sum(services, (s) => s.cost)),
  })

  // 5 — Wages, which is the line most often incomplete.
  const wageRuns = expenses.filter((e) => e.category === WAGES_CATEGORY)
  schedules.push({
    key: 'wages',
    rowHeading: 'Month',
    title: 'Schedule 5 — Driver wages',
    note: 'Posted by the monthly wage run. A month with no entry here is a month whose profit is overstated.',
    columns: { count: 'Entries', amount: 'Paid' },
    rows: toRows(group(wageRuns, (e) => e.expense_date.slice(0, 7), (e) => Number(e.amount)), (ym) => ({ label: ym })),
    total: round2(sum(wageRuns, (e) => e.amount)),
    tie: tie('Driver wages', pl.wages, sum(wageRuns, (e) => e.amount)),
  })

  // 6 — Everything else, by the category it was filed under.
  const other = expenses.filter((e) => e.category !== WAGES_CATEGORY)
  schedules.push({
    key: 'other',
    rowHeading: 'Category',
    title: 'Schedule 6 — Other operating costs by category',
    note: 'All remaining recorded expenses, grouped by the category they were entered under.',
    columns: { count: 'Entries', amount: 'Cost' },
    rows: toRows(group(other, (e) => e.category || 'Uncategorised', (e) => Number(e.amount)), (c) => ({ label: c })),
    total: round2(sum(other, (e) => e.amount)),
    tie: tie('Other operating costs', pl.otherExpenses, sum(other, (e) => e.amount)),
  })

  // 7 — Vehicle hire. Monthly-hire fees accrue per month in the period; casual
  // hire is carried on the trip that used the car.
  const hireRows: PackRow[] = input.vehicles
    .filter((v) => v.ownership === 'monthly_hire' && Number(v.monthly_fee) > 0)
    .map((v) => ({
      label: v.plate,
      detail: `${v.owner_name ?? 'Owner not recorded'} · ${months.length} ${months.length === 1 ? 'month' : 'months'} at ${Math.round(Number(v.monthly_fee)).toLocaleString('en-KE')}`,
      count: months.length,
      amount: round2(Number(v.monthly_fee) * months.length),
    }))
  const casual = group(earned.filter((t) => Number(t.hire_cost || 0) > 0), (t) => t.vehicle_id ?? '', (t) => Number(t.hire_cost))
  for (const row of toRows(casual, (id) => ({ label: plateOf(id || null), detail: 'Casual hire, per trip' }))) hireRows.push(row)
  schedules.push({
    key: 'hire',
    rowHeading: 'Vehicle',
    title: 'Schedule 7 — Vehicle hire',
    note: 'Cars worked but not owned. A monthly-hire fee is charged for the whole month; casual hire is charged on the trip that used the car.',
    columns: { count: 'Months / trips', amount: 'Cost' },
    rows: hireRows,
    total: round2(sum(hireRows, (r) => r.amount)),
    tie: tie('Vehicle hire', pl.hire, sum(hireRows, (r) => r.amount)),
  })

  // Receivables are a balance at the period end, not a P&L figure, so they sit
  // outside the schedules and are labelled as such.
  const openInvoices = input.invoices
    .filter((invoice) => Number(invoice.amount) - Number(invoice.amount_paid) > 0.005)
    .filter((invoice) => !invoice.issue_date || invoice.issue_date <= period.end)
  const owedRows = toRows(
    group(openInvoices, (i) => i.contractor_id ?? '', (i) => Number(i.amount) - Number(i.amount_paid)),
    supplierOf,
  )
  const overdue = sum(
    openInvoices.filter((i) => i.due_date && i.due_date < input.today),
    (i) => Number(i.amount) - Number(i.amount_paid),
  )
  const owedTotal = round2(sum(openInvoices, (i) => Number(i.amount) - Number(i.amount_paid)))

  // The declaration. Run the month-close checks over each month in the period
  // and carry forward anything unresolved, so the pack states its own gaps.
  const checks: CloseCheck[] = []
  for (const ym of months) {
    const found = monthCloseChecks({
      trips: trips.filter((t) => t.trip_date.slice(0, 7) === ym),
      fuel: fuel.filter((f) => f.fuel_date.slice(0, 7) === ym),
      expenses: expenses.filter((e) => e.expense_date.slice(0, 7) === ym),
      drivers: input.drivers,
      invoices: input.invoices,
      today: input.today,
    }).filter((check) => check.state !== 'ok')
    for (const check of found) checks.push({ ...check, title: months.length > 1 ? `${check.title} (${ym})` : check.title })
  }

  const lines: string[] = []
  if (pl.wages <= 0) {
    lines.push('No driver wages are recorded for this period. Wages are normally the largest running cost, so the profit below is overstated until they are entered.')
  }
  const missing = (['fuel', 'servicing', 'hire'] as const).filter((key) => pl[key] <= 0)
  if (missing.length > 0 && pl.revenue > 0) {
    lines.push(`Nothing is recorded for ${missing.join(', ')} in this period. If those costs were incurred, the profit below is overstated.`)
  }
  if (period.end >= input.today) {
    lines.push('This period has not finished. Figures can still change.')
  }
  // A failed check means a figure is wrong or missing. A warning means the
  // system cannot tell — an invoice past its due date says nothing about
  // whether the profit is complete, so it is reported without being allowed to
  // brand the whole pack unreliable.
  const failed = checks.filter((check) => check.state === 'bad')
  if (failed.length > 0) {
    lines.push(`${failed.length} record ${failed.length === 1 ? 'check' : 'checks'} ${failed.length === 1 ? 'is' : 'are'} failing, so a figure in this pack is wrong or missing. ${failed.length === 1 ? 'It is' : 'They are'} listed at the end.`)
  }
  // A warning means the system cannot tell whether something is missing — so
  // it is never grounds for claiming the figures are complete. Saying "these
  // figures are complete" directly above "some wages may be missing" is
  // exactly the overstatement this pack exists to prevent.
  const warned = checks.filter((check) => check.state !== 'bad')
  if (warned.length > 0) {
    lines.push(`No check is failing, but ${warned.length} ${warned.length === 1 ? 'item' : 'items'} listed at the end could still change these figures. Read ${warned.length === 1 ? 'it' : 'them'} before relying on this pack.`)
  }
  if (lines.length === 0) {
    lines.push('Every cost category has figures, the period is closed, and every record check passes. These figures are complete as far as the system can tell.')
  }

  return {
    period: { ...period, months },
    pl,
    schedules,
    receivables: { total: owedTotal, current: round2(owedTotal - overdue), overdue: round2(overdue), rows: owedRows },
    declaration: {
      complete: pl.wages > 0 && failed.length === 0 && period.end < input.today,
      settled: pl.wages > 0 && checks.length === 0 && period.end < input.today,
      lines,
      checks,
    },
    reconciles: schedules.every((schedule) => schedule.tie.ok),
  }
}
