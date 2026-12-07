// The rate card, applied to actual trips.
//
// Routes & rates already holds a price per route per vehicle class, but until
// now it only fed the Quote page. The fare on a booking was typed from memory,
// which is slower and quietly loses money: a saloon run to Westlands billed at
// 3,500 when the card says 4,000 is a 500-shilling hole that nothing reports.
//
// This matches a trip to its route and says what the card would have charged.
// It is pure, so the booking form, the trips list and the tests all agree.
import type { Route, Trip, Vehicle } from '@/lib/types'

export type VehicleClass = 'saloon' | 'wagon' | 'van' | 'bus'

export const CLASS_LABELS: Record<VehicleClass, string> = {
  saloon: 'Saloon', wagon: 'Wagon', van: 'Van', bus: 'Bus / Coaster',
}

// A difference only counts when it is worth someone's attention. Fares move
// for night runs, waiting time and goodwill, so a flag on every shilling would
// be noise nobody reads — and a noisy flag is an ignored flag.
export const MATERIAL_SHARE = 0.05
export const MATERIAL_AMOUNT = 100

/** Place names are typed by hand: "JKIA ", "jkia", "J.K.I.A" are one place. */
export function normalisePlace(value: string | null | undefined): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[.'’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function classOfVehicle(vehicle: Vehicle | null | undefined): VehicleClass | null {
  const type = normalisePlace(vehicle?.vehicle_type)
  if (!type) return null
  if (type.includes('saloon') || type.includes('sedan')) return 'saloon'
  if (type.includes('wagon') || type.includes('estate')) return 'wagon'
  if (type.includes('van') || type.includes('noah') || type.includes('hiace')) return 'van'
  if (type.includes('bus') || type.includes('coaster')) return 'bus'
  return null
}

export function cardPrice(route: Route, cls: VehicleClass): number {
  const prices: Record<VehicleClass, number> = {
    saloon: Number(route.price_saloon || 0),
    wagon: Number(route.price_wagon || 0),
    van: Number(route.price_van || 0),
    bus: Number(route.price_bus || 0),
  }
  return prices[cls]
}

export interface RouteMatch {
  route: Route
  /** True when the card holds the journey the other way round. */
  reversed: boolean
}

/**
 * Find the card entry for a journey. A rate card lists a leg once, so an
 * airport pickup and the run back out are the same priced route.
 */
export function findRoute(routes: Route[], pickup: string | null, dropoff: string | null): RouteMatch | null {
  const from = normalisePlace(pickup)
  const to = normalisePlace(dropoff)
  if (!from || !to) return null

  const live = routes.filter((route) => route.active !== false)
  const exact = live.find((route) => normalisePlace(route.pickup) === from && normalisePlace(route.dropoff) === to)
  if (exact) return { route: exact, reversed: false }

  const reverse = live.find((route) => normalisePlace(route.pickup) === to && normalisePlace(route.dropoff) === from)
  if (reverse) return { route: reverse, reversed: true }

  return null
}

export type PriceState =
  | 'match'    // billed at the card rate
  | 'under'    // billed materially below the card — money left behind
  | 'over'     // billed materially above the card
  | 'no-route' // the journey is not on the card
  | 'no-class' // the card has no price for this vehicle class
  | 'no-fare'  // nothing to compare yet

export interface PriceCheck {
  state: PriceState
  match: RouteMatch | null
  cls: VehicleClass | null
  /** What the card says this journey costs, or null when it cannot say. */
  expected: number | null
  /** What the trip actually charges, tolls excluded. */
  actual: number
  /** actual − expected. Negative means under-billed. */
  difference: number
  /** One line, or '' when there is nothing worth saying. */
  note: string
}

const kes = (n: number) => `Ksh ${Math.round(Math.abs(n)).toLocaleString('en-KE')}`

/**
 * Compare a trip's fare with the rate card. Tolls are excluded on both sides:
 * the expressway charge is a pass-through, not part of the fare.
 */
export function priceCheck(
  trip: Pick<Trip, 'pickup' | 'dropoff' | 'amount' | 'express_charges' | 'vehicle_id'>,
  routes: Route[],
  vehicles: Vehicle[],
): PriceCheck {
  const actual = Math.max(0, Number(trip.amount || 0) - Number(trip.express_charges || 0))
  const match = findRoute(routes, trip.pickup, trip.dropoff)
  const cls = classOfVehicle(vehicles.find((vehicle) => vehicle.id === trip.vehicle_id))
  const base: Omit<PriceCheck, 'state' | 'note'> = { match, cls, expected: null, actual, difference: 0 }

  if (!match) return { ...base, state: 'no-route', note: '' }
  if (!cls) return { ...base, state: 'no-class', note: '' }

  const expected = cardPrice(match.route, cls)
  if (expected <= 0) return { ...base, expected: null, state: 'no-class', note: '' }
  if (actual <= 0) return { ...base, expected, state: 'no-fare', note: '' }

  const difference = Math.round((actual - expected) * 100) / 100
  const material = Math.abs(difference) >= MATERIAL_AMOUNT && Math.abs(difference) / expected >= MATERIAL_SHARE
  if (!material) return { ...base, expected, difference, state: 'match', note: '' }

  const direction = difference < 0 ? 'below' : 'above'
  return {
    ...base,
    expected,
    difference,
    state: difference < 0 ? 'under' : 'over',
    note: `${kes(difference)} ${direction} the ${CLASS_LABELS[cls].toLowerCase()} rate of ${kes(expected)} for ${match.route.pickup} → ${match.route.dropoff}.`,
  }
}

/** What the rate card suggests for a journey, for prefilling the fare. */
export function suggestFare(routes: Route[], pickup: string, dropoff: string, cls: VehicleClass | null)
  : { amount: number; label: string } | null {
  const match = findRoute(routes, pickup, dropoff)
  if (!match || !cls) return null
  const amount = cardPrice(match.route, cls)
  if (amount <= 0) return null
  return { amount, label: `${CLASS_LABELS[cls]} rate for ${match.route.pickup} → ${match.route.dropoff}` }
}

/** Trips billed materially below the card, worst first — money left behind. */
export function underBilled(trips: Trip[], routes: Route[], vehicles: Vehicle[])
  : { trip: Trip; check: PriceCheck }[] {
  return trips
    .map((trip) => ({ trip, check: priceCheck(trip, routes, vehicles) }))
    .filter((row) => row.check.state === 'under')
    .sort((a, b) => a.check.difference - b.check.difference)
}
