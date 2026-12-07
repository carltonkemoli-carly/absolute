const assert = require('node:assert/strict'), fs = require('node:fs'), ts = require('typescript')
const m = { exports: {} }
new Function('module', 'exports', ts.transpileModule(fs.readFileSync('lib/rate-card.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(m, m.exports)
const { normalisePlace, classOfVehicle, findRoute, cardPrice, priceCheck, suggestFare, underBilled } = m.exports

// --- Place names are typed by hand ------------------------------------------
assert.equal(normalisePlace(' JKIA '), 'jkia')
assert.equal(normalisePlace('J.K.I.A'), 'jkia', 'so an abbreviation written with dots still matches JKIA')
assert.equal(normalisePlace('J.K.I.A'), normalisePlace('JKIA'))
assert.equal(normalisePlace('Two Rivers'), 'two rivers', 'but real word breaks are kept')
assert.equal(normalisePlace("Nairobi  CBD"), 'nairobi cbd')
assert.equal(normalisePlace(null), '')
assert.equal(normalisePlace('Westlands'), normalisePlace('  westlands  '))

// --- Vehicle class comes off the vehicle type --------------------------------
assert.equal(classOfVehicle({ vehicle_type: 'Saloon' }), 'saloon')
assert.equal(classOfVehicle({ vehicle_type: 'sedan' }), 'saloon')
assert.equal(classOfVehicle({ vehicle_type: 'Wagon' }), 'wagon')
assert.equal(classOfVehicle({ vehicle_type: 'Van' }), 'van')
assert.equal(classOfVehicle({ vehicle_type: 'Toyota Noah' }), 'van', 'the fleet names vans by model')
assert.equal(classOfVehicle({ vehicle_type: 'Coaster' }), 'bus')
assert.equal(classOfVehicle({ vehicle_type: '' }), null)
assert.equal(classOfVehicle(undefined), null, 'an untagged trip has no class, and that is not an error')

// --- Finding the route -------------------------------------------------------
const routes = [
  { id: 'r1', pickup: 'JKIA', dropoff: 'Westlands', price_saloon: 4000, price_wagon: 4500, price_van: 6000, price_bus: 12000, active: true },
  { id: 'r2', pickup: 'JKIA', dropoff: 'Karen', price_saloon: 5500, price_wagon: 6000, price_van: 7500, price_bus: 0, active: true },
  { id: 'r3', pickup: 'JKIA', dropoff: 'Retired Place', price_saloon: 9999, price_wagon: 0, price_van: 0, price_bus: 0, active: false },
]
assert.equal(findRoute(routes, 'JKIA', 'Westlands').route.id, 'r1')
assert.equal(findRoute(routes, 'jkia  ', ' westlands').route.id, 'r1', 'matching ignores case and padding')

// A rate card lists a leg once; the run back is the same priced route.
const back = findRoute(routes, 'Westlands', 'JKIA')
assert.equal(back.route.id, 'r1')
assert.equal(back.reversed, true, 'and it says so, rather than pretending it was an exact hit')
assert.equal(findRoute(routes, 'JKIA', 'Westlands').reversed, false)

assert.equal(findRoute(routes, 'JKIA', 'Nowhere'), null)
assert.equal(findRoute(routes, '', 'Westlands'), null, 'half a journey is not a journey')
assert.equal(findRoute(routes, 'JKIA', 'Retired Place'), null, 'an inactive card entry is not a rate')

assert.equal(cardPrice(routes[0], 'van'), 6000)
assert.equal(cardPrice(routes[1], 'bus'), 0)

// --- The comparison ----------------------------------------------------------
const vehicles = [
  { id: 'v1', vehicle_type: 'Saloon' },
  { id: 'v2', vehicle_type: 'Van' },
  { id: 'v3', vehicle_type: null },
]
const check = (over = {}) => priceCheck(
  { pickup: 'JKIA', dropoff: 'Westlands', amount: 4000, express_charges: 0, vehicle_id: 'v1', ...over },
  routes, vehicles,
)

assert.equal(check().state, 'match')
assert.equal(check().expected, 4000)
assert.equal(check().note, '', 'a trip on the card says nothing')

// Tolls are a pass-through and must not count as fare on either side.
let c = check({ amount: 4330, express_charges: 330 })
assert.equal(c.state, 'match', 'the toll is excluded before comparing')
assert.equal(c.actual, 4000)

// Under-billing is the case worth money.
c = check({ amount: 3500 })
assert.equal(c.state, 'under')
assert.equal(c.difference, -500)
assert.match(c.note, /Ksh 500 below the saloon rate of Ksh 4,000 for JKIA → Westlands/)

c = check({ amount: 4600 })
assert.equal(c.state, 'over')
assert.equal(c.difference, 600)
assert.match(c.note, /above the saloon rate/)

// Small differences are noise: fares move for night runs and waiting time, and
// a flag on every shilling is a flag nobody reads.
// A gap must clear BOTH floors: at least 100 shillings AND at least 5%.
assert.equal(check({ amount: 3950 }).state, 'match', '50 clears neither floor')
assert.equal(check({ amount: 3900 }).state, 'match', '100 is the shilling floor but only 2.5% of a 4,000 fare')
assert.equal(check({ amount: 3801 }).state, 'match', '199 is just under 5%')
assert.equal(check({ amount: 3800 }).state, 'under', '200 is exactly 5% of 4,000, and counts')

// The share floor is what stops big fares being flagged for small change.
const coaster = [...vehicles, { id: 'v4', vehicle_type: 'Coaster' }]
const bus = (amount) => priceCheck({ pickup: 'JKIA', dropoff: 'Westlands', amount, express_charges: 0, vehicle_id: 'v4' }, routes, coaster)
assert.equal(bus(11700).state, 'match', '300 off 12,000 is 2.5% — over the shilling floor, under the share floor')
assert.equal(bus(11400).state, 'under', '600 is 5% of 12,000')

// And the shilling floor is what stops cheap fares being flagged for pennies.
const cheap = [{ id: 'r4', pickup: 'A', dropoff: 'B', price_saloon: 500, price_wagon: 0, price_van: 0, price_bus: 0, active: true }]
const short = (amount) => priceCheck({ pickup: 'A', dropoff: 'B', amount, express_charges: 0, vehicle_id: 'v1' }, cheap, vehicles)
assert.equal(short(450).state, 'match', '50 is 10% but under the shilling floor')
assert.equal(short(400).state, 'under', '100 is 20% and clears both')

// Honest about what it cannot judge.
assert.equal(check({ dropoff: 'Nowhere' }).state, 'no-route')
assert.equal(check({ vehicle_id: 'v3' }).state, 'no-class', 'an untyped vehicle is not a pricing error')
assert.equal(check({ vehicle_id: null }).state, 'no-class')
assert.equal(check({ dropoff: 'Karen', vehicle_id: 'v4' }).state, 'no-class', 'the card has no bus price for Karen')
assert.equal(check({ amount: 0 }).state, 'no-fare')
for (const state of ['no-route', 'no-class', 'no-fare']) {
  const found = [check({ dropoff: 'Nowhere' }), check({ vehicle_id: 'v3' }), check({ amount: 0 })]
    .find((r) => r.state === state)
  assert.equal(found.note, '', `${state} must stay silent rather than guess`)
}

// --- Prefilling a booking ----------------------------------------------------
assert.deepEqual(suggestFare(routes, 'JKIA', 'Westlands', 'van'), { amount: 6000, label: 'Van rate for JKIA → Westlands' })
assert.deepEqual(suggestFare(routes, 'Westlands', 'JKIA', 'saloon'), { amount: 4000, label: 'Saloon rate for JKIA → Westlands' })
assert.equal(suggestFare(routes, 'JKIA', 'Karen', 'bus'), null, 'no price means no suggestion, not a zero fare')
assert.equal(suggestFare(routes, 'JKIA', 'Nowhere', 'saloon'), null)
assert.equal(suggestFare(routes, 'JKIA', 'Westlands', null), null)

// --- The report: money left behind, worst first ------------------------------
const trips = [
  { id: 't1', pickup: 'JKIA', dropoff: 'Westlands', amount: 3500, express_charges: 0, vehicle_id: 'v1' },
  { id: 't2', pickup: 'JKIA', dropoff: 'Westlands', amount: 4000, express_charges: 0, vehicle_id: 'v1' },
  { id: 't3', pickup: 'JKIA', dropoff: 'Karen', amount: 4000, express_charges: 0, vehicle_id: 'v1' },
  { id: 't4', pickup: 'JKIA', dropoff: 'Nowhere', amount: 100, express_charges: 0, vehicle_id: 'v1' },
  { id: 't5', pickup: 'JKIA', dropoff: 'Westlands', amount: 9000, express_charges: 0, vehicle_id: 'v1' },
]
const under = underBilled(trips, routes, vehicles)
assert.deepEqual(under.map((row) => row.trip.id), ['t3', 't1'], 'worst gap first; on-card, unmatched and over-billed are out')
assert.equal(under[0].check.difference, -1500)
assert.equal(under[1].check.difference, -500)
assert.equal(underBilled([], routes, vehicles).length, 0)
assert.equal(underBilled(trips, [], vehicles).length, 0, 'no rate card means nothing to measure against, not everything flagged')

console.log('PASS: rate card matches journeys either way round, excludes tolls, ignores immaterial gaps, and reports money left behind.')
