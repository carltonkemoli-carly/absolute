// Canonical profit-and-loss. One source of truth so the dashboard, Insights,
// Reports and Goals can never drift apart. Every finance surface goes through
// monthlyPL() or periodPL() — nothing recomputes revenue or profit by hand.
//
// Honesty rule: wages are the largest recurring cost often left unrecorded.
// Even when wages exist, this is only a result after costs entered into the
// system; it is not an attested accounting net profit.
// Callers pass data already filtered to the period.
import type { Trip, FuelEntry, Expense, VehicleService, Vehicle } from '@/lib/types'

// Booked, assigned, travelling and cancelled jobs are operational work, not
// earned transport revenue. Complete the job before it enters P&L reporting.
export const isEarnedTrip = (trip: Trip): boolean => trip.status === 'completed'

// Expenses posted by the monthly wage run carry this category.
export const WAGES_CATEGORY = 'Driver Wages'

export interface PL {
  revenue: number
  express: number
  netRevenue: number // revenue minus pass-through expressway tolls
  fuel: number
  wages: number
  otherExpenses: number // logged expenses that aren't driver wages
  servicing: number
  hire: number
  costs: number // fuel + wages + otherExpenses + servicing + hire
  net: number // fare revenue − costs logged so far; tolls are pass-through
  margin: number // net / fare revenue
  costsComplete: boolean // legacy flag: wages logged, not proof every cost is present
  loggedCosts: string[] // which cost kinds actually have figures
}

const sum = <T>(rows: T[], f: (r: T) => number): number =>
  rows.reduce((s, r) => s + Number(f(r) || 0), 0)

export interface PLInput {
  trips: Trip[]
  fuel: FuelEntry[]
  expenses: Expense[]
  services: VehicleService[]
  vehicles: Vehicle[]
}

export function monthlyPL(args: PLInput): PL {
  const earnedTrips = args.trips.filter(isEarnedTrip)
  const revenue = sum(earnedTrips, (t) => t.amount)
  const express = sum(earnedTrips, (t) => t.express_charges)
  const fuel = sum(args.fuel, (f) => f.amount)
  const wages = sum(args.expenses.filter((e) => e.category === WAGES_CATEGORY), (e) => e.amount)
  const otherExpenses = sum(args.expenses.filter((e) => e.category !== WAGES_CATEGORY), (e) => e.amount)
  const servicing = sum(args.services, (s) => s.cost)
  // Monthly-hire vehicles cost a flat fee each month; casual hire is per trip.
  const monthlyHire = sum(args.vehicles.filter((v) => v.ownership === 'monthly_hire'), (v) => v.monthly_fee)
  const hire = monthlyHire + sum(earnedTrips, (t) => t.hire_cost)

  return finalise({ revenue, express, fuel, wages, otherExpenses, servicing, hire })
}

// Sum several months into one P&L — a quarter, a year, any range. Months are
// 'YYYY-MM' keys; each is costed on its own so a monthly hire fee is counted
// once per month rather than once per period.
export function periodPL(args: PLInput, months: string[]): PL {
  const ymOf = (d: string) => d.slice(0, 7)
  const parts = months.map((ym) =>
    monthlyPL({
      trips: args.trips.filter((t) => ymOf(t.trip_date) === ym),
      fuel: args.fuel.filter((f) => ymOf(f.fuel_date) === ym),
      expenses: args.expenses.filter((e) => ymOf(e.expense_date) === ym),
      services: args.services.filter((s) => ymOf(s.service_date) === ym),
      vehicles: args.vehicles,
    }),
  )
  return combinePL(parts)
}

export function combinePL(parts: PL[]): PL {
  const add = (f: (p: PL) => number) => parts.reduce((s, p) => s + f(p), 0)
  const combined = finalise({
    revenue: add((p) => p.revenue),
    express: add((p) => p.express),
    fuel: add((p) => p.fuel),
    wages: add((p) => p.wages),
    otherExpenses: add((p) => p.otherExpenses),
    servicing: add((p) => p.servicing),
    hire: add((p) => p.hire),
  })
  // A period is only "complete" if every month that actually earned has wages;
  // one unpaid month would otherwise be hidden by the others.
  const earning = parts.filter((p) => p.revenue > 0)
  return {
    ...combined,
    costsComplete: earning.length > 0 && earning.every((p) => p.costsComplete),
  }
}

function finalise(v: {
  revenue: number; express: number; fuel: number
  wages: number; otherExpenses: number; servicing: number; hire: number
}): PL {
  const costs = v.fuel + v.wages + v.otherExpenses + v.servicing + v.hire
  // Expressway charges reimburse a toll paid on the client's behalf. They
  // belong in gross billings, but do not create transport margin.
  const netRevenue = v.revenue - v.express
  const net = netRevenue - costs
  const loggedCosts: string[] = []
  if (v.fuel > 0) loggedCosts.push('fuel')
  if (v.hire > 0) loggedCosts.push('hire')
  if (v.servicing > 0) loggedCosts.push('servicing')
  if (v.otherExpenses > 0) loggedCosts.push('other costs')
  if (v.wages > 0) loggedCosts.push('wages')
  return {
    ...v,
    netRevenue,
    costs,
    net,
    margin: netRevenue > 0 ? net / netRevenue : 0,
    costsComplete: v.wages > 0,
    loggedCosts,
  }
}

// A hire fee and a wage run are charged for the whole month on the first of it,
// while fares arrive day by day. Early in a month the two are not comparable,
// and a margin worked out from them is noise: one day into December a full
// month of hire against one day of fares reads as a 900% loss. So a margin is
// only offered when the month is over, or when the result is at least within
// the size of the revenue itself.
export function marginIsMeaningful(pl: PL, monthStillRunning: boolean): boolean {
  if (pl.netRevenue <= 0) return false
  if (!monthStillRunning) return true
  return Math.abs(pl.margin) <= 1
}

// Join a list the way a person writes one: "fuel, hire & servicing".
export function listCosts(items: string[]): string {
  if (items.length === 0) return 'nothing yet'
  if (items.length === 1) return items[0]
  return `${items.slice(0, -1).join(', ')} & ${items[items.length - 1]}`
}

// What to headline on a dashboard/report. Never claim all costs are present.
export function profitHeadline(pl: PL): { label: string; value: number; margin: number; hint: string } {
  if (pl.costsComplete) {
    return { label: 'Profit after recorded costs', value: pl.net, margin: pl.margin, hint: 'unrecorded costs may still change this' }
  }
  return {
    label: 'Profit before unrecorded wages',
    value: pl.net,
    margin: pl.margin,
    hint: 'wages not logged yet',
  }
}
