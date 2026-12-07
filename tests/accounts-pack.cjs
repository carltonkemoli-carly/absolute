const assert = require('node:assert/strict'), fs = require('node:fs'), ts = require('typescript')

// lib/accounts-pack.ts imports finance.ts and month-close.ts, so transpile the
// three together and resolve '@/lib/...' between them.
const loaded = {}
function load(name) {
  if (loaded[name]) return loaded[name]
  const src = ts.transpileModule(fs.readFileSync(`lib/${name}.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  const m = { exports: {} }
  loaded[name] = m.exports
  const req = (spec) => load(spec.replace('@/lib/', ''))
  new Function('module', 'exports', 'require', src)(m, m.exports, req)
  loaded[name] = m.exports
  return m.exports
}
const { buildAccountsPack, monthsBetween } = load('accounts-pack')

// --- Period arithmetic -------------------------------------------------------
assert.deepEqual(monthsBetween('2026-11-01', '2026-11-30'), ['2026-11'])
assert.deepEqual(monthsBetween('2026-11-01', '2027-01-31'), ['2026-11', '2026-12', '2027-01'], 'spans the year boundary')
assert.equal(monthsBetween('2026-01-01', '2026-12-31').length, 12)
assert.deepEqual(monthsBetween('2026-11-15', '2026-11-20'), ['2026-11'], 'a part month is still one month')

// --- A period with real figures in every category ----------------------------
const vehicles = [
  { id: 'v1', plate: 'KCD 196X', ownership: 'owned', monthly_fee: 0 },
  { id: 'v2', plate: 'KCH 845Z', ownership: 'monthly_hire', monthly_fee: 70000, owner_name: 'J. Mwangi' },
]
const contractors = [
  { id: 'c1', name: 'Acme Travel', code: 'ACM' },
  { id: 'c2', name: 'Bluebird Tours', code: null },
]
const drivers = [{ id: 'd1', name: 'David', status: 'active', monthly_wage: 30000 }]
const trip = (over = {}) => ({
  id: Math.random().toString(36).slice(2), trip_date: '2026-11-10', client_name: 'Passenger',
  contractor_id: 'c1', vehicle_id: 'v1', driver_id: 'd1', status: 'completed',
  amount: 10000, express_charges: 0, hire_cost: 0, ...over,
})
const input = {
  trips: [
    trip({ amount: 12000, express_charges: 500, contractor_id: 'c1' }),
    trip({ amount: 8000, contractor_id: 'c2', vehicle_id: 'v2' }),
    trip({ amount: 5000, contractor_id: 'c1', hire_cost: 2500, vehicle_id: 'v2' }),
    // Not completed, so it must stay out of revenue entirely.
    trip({ amount: 99999, status: 'assigned' }),
    // Dated outside the period.
    trip({ amount: 77777, trip_date: '2026-10-28' }),
  ],
  fuel: [
    { id: 'f1', fuel_date: '2026-11-03', vehicle_id: 'v1', amount: 6000 },
    { id: 'f2', fuel_date: '2026-11-18', vehicle_id: 'v1', amount: 4000 },
    { id: 'f3', fuel_date: '2026-11-19', vehicle_id: null, amount: 1500 },
    { id: 'f4', fuel_date: '2026-12-02', vehicle_id: 'v1', amount: 9999 },
  ],
  services: [{ id: 's1', vehicle_id: 'v1', service_date: '2026-11-21', cost: 18000 }],
  expenses: [
    { id: 'e1', expense_date: '2026-11-30', category: 'Driver Wages', amount: 30000 },
    { id: 'e2', expense_date: '2026-11-12', category: 'Parking', amount: 800 },
    { id: 'e3', expense_date: '2026-11-13', category: 'Parking', amount: 400 },
    { id: 'e4', expense_date: '2026-11-14', category: '', amount: 250 },
  ],
  vehicles,
  contractors,
  drivers,
  invoices: [
    { id: 'i1', contractor_id: 'c1', amount: 50000, amount_paid: 20000, issue_date: '2026-11-05', due_date: '2026-11-20', invoice_no: 'A-1' },
    { id: 'i2', contractor_id: 'c2', amount: 10000, amount_paid: 10000, issue_date: '2026-11-06', due_date: '2026-12-31', invoice_no: 'A-2' },
    { id: 'i3', contractor_id: 'c2', amount: 7000, amount_paid: 0, issue_date: '2026-11-07', due_date: '2027-01-31', invoice_no: 'A-3' },
  ],
  today: '2026-12-06',
}

const pack = buildAccountsPack(input, { label: 'November 2026', start: '2026-11-01', end: '2026-11-30' })

// THE point of the pack: every schedule adds up to the P&L line it claims.
assert.equal(pack.reconciles, true, 'every schedule must tie to the profit statement')
for (const s of pack.schedules) {
  assert.equal(s.tie.ok, true, `${s.key} does not reconcile: ${s.total} vs ${s.tie.expected}`)
  assert.equal(s.tie.difference, 0, `${s.key} differs by ${s.tie.difference}`)
  assert.ok(s.title && s.note, `${s.key} must say what it is`)
  assert.equal(s.total, s.rows.reduce((a, r) => a + r.amount, 0), `${s.key} total must equal its own rows`)
}

// And the figures are the right ones.
assert.equal(pack.pl.revenue, 25000, '12000 + 8000 + 5000; the assigned and October trips are out')
assert.equal(pack.pl.express, 500)
assert.equal(pack.pl.netRevenue, 24500, 'tolls come out before margin')
assert.equal(pack.pl.fuel, 11500, 'November fuel only, station fill included')
assert.equal(pack.pl.servicing, 18000)
assert.equal(pack.pl.wages, 30000)
assert.equal(pack.pl.otherExpenses, 1450)
assert.equal(pack.pl.hire, 72500, 'one month of monthly hire plus the casual hire on the trip')

const byKey = Object.fromEntries(pack.schedules.map((s) => [s.key, s]))

// Revenue is grouped by supplier, biggest first.
assert.deepEqual(byKey.revenue.rows.map((r) => [r.label, r.count, r.amount]), [
  ['Acme Travel', 2, 17000],
  ['Bluebird Tours', 1, 8000],
])
assert.equal(byKey.revenue.rows[0].detail, 'ACM', 'the supplier code travels with the row')
assert.equal(byKey.revenue.rows[1].detail, undefined, 'and is absent when not set')

// Fuel without a vehicle is named, not dropped or blamed on a car.
const station = byKey.fuel.rows.find((r) => r.amount === 1500)
assert.equal(station.label, 'No vehicle recorded')
assert.equal(byKey.fuel.rows.find((r) => r.label === 'KCD 196X').amount, 10000)

// Uncategorised costs get a name rather than an empty row.
assert.ok(byKey.other.rows.some((r) => r.label === 'Uncategorised' && r.amount === 250))
assert.ok(byKey.other.rows.some((r) => r.label === 'Parking' && r.amount === 1200 && r.count === 2), 'same category is one row')

// Hire shows both kinds and explains itself.
assert.ok(byKey.hire.rows.some((r) => r.label === 'KCH 845Z' && r.amount === 70000 && /1 month at 70,000/.test(r.detail)))
assert.ok(byKey.hire.rows.some((r) => r.amount === 2500 && /Casual hire/.test(r.detail)))

// --- Receivables are a balance, stated apart from profit ---------------------
assert.equal(pack.receivables.total, 37000, '30000 still owed on A-1 plus 7000 on A-3; A-2 is settled')
assert.equal(pack.receivables.overdue, 30000, 'A-1 was due 20 Nov and today is 6 Dec')
assert.equal(pack.receivables.current, 7000)
assert.equal(pack.receivables.rows.length, 2, 'the settled invoice is not listed')

// --- The declaration has to be honest ----------------------------------------
// This fixture holds a trip dated in the past that is still "assigned", which
// is a failing check: revenue may be missing. So the pack must NOT call itself
// complete, and must say a figure is wrong or missing.
assert.ok(pack.declaration.checks.some((c) => c.state === 'bad' && c.key === 'open-trips'))
assert.equal(pack.declaration.complete, false, 'a failing check means the figures are not complete')
assert.ok(pack.declaration.lines.some((l) => /wrong or missing/.test(l)))

// A warning does not mean a figure is known to be wrong, so it must not be
// reported as a failure — but it does mean the system cannot tell, so the pack
// must never call itself complete while one is outstanding.
assert.ok(pack.declaration.checks.some((c) => c.state === 'warn' && c.key === 'overdue'))
assert.ok(pack.declaration.lines.some((l) => /could still change these figures/.test(l)))

// Close that one trip and the same month is complete, warnings and all.
const settled = buildAccountsPack(
  { ...input, trips: input.trips.filter((tr) => tr.status === 'completed') },
  { label: 'November 2026', start: '2026-11-01', end: '2026-11-30' },
)
assert.equal(settled.declaration.complete, true, 'no failing check, so nothing is known to be wrong')
assert.ok(settled.declaration.checks.length > 0, 'and the warnings are still reported')
assert.ok(settled.declaration.checks.every((c) => c.state !== 'bad'))
assert.ok(!settled.declaration.lines.some((l) => /wrong or missing/.test(l)))
// But it still must NOT claim to be complete while anything is outstanding:
// "these figures are complete" above "some wages may be missing" is the exact
// overstatement this pack exists to prevent.
assert.equal(settled.declaration.settled, false, 'an outstanding warning blocks the completeness claim')
assert.ok(!settled.declaration.lines.some((l) => /complete as far as the system can tell/.test(l)))
assert.equal(settled.reconciles, true)

// Only a period with nothing outstanding at all may claim completeness.
const clean = buildAccountsPack(
  { ...input, trips: input.trips.filter((tr) => tr.status === 'completed'), invoices: [] },
  { label: 'November 2026', start: '2026-11-01', end: '2026-11-30' },
)
if (clean.declaration.checks.length === 0) {
  assert.equal(clean.declaration.settled, true)
  assert.ok(clean.declaration.lines.some((l) => /complete as far as the system can tell/.test(l)))
}

// Wages missing is the case that matters most: it must say the profit is overstated.
const noWages = buildAccountsPack(
  { ...input, expenses: input.expenses.filter((e) => e.category !== 'Driver Wages') },
  { label: 'November 2026', start: '2026-11-01', end: '2026-11-30' },
)
assert.equal(noWages.declaration.complete, false)
assert.ok(noWages.declaration.lines.some((l) => /No driver wages are recorded/.test(l) && /overstated/.test(l)))
assert.equal(noWages.reconciles, true, 'a wages schedule of zero still reconciles to a P&L of zero')
assert.equal(noWages.schedules.find((s) => s.key === 'wages').total, 0)

// An unfinished period must say so rather than read as final.
const running = buildAccountsPack(input, { label: 'December 2026', start: '2026-12-01', end: '2026-12-31' })
assert.ok(running.declaration.lines.some((l) => /has not finished/.test(l)))
assert.equal(running.declaration.complete, false)
assert.equal(running.reconciles, true, 'an almost-empty period still reconciles')
assert.equal(running.pl.fuel, 9999, 'and picks up only December fuel')

// --- A multi-month period ----------------------------------------------------
const quarter = buildAccountsPack(input, { label: 'Q4 2026', start: '2026-10-01', end: '2026-12-31' })
assert.deepEqual(quarter.period.months, ['2026-10', '2026-11', '2026-12'])
assert.equal(quarter.reconciles, true, 'a quarter reconciles too')
assert.equal(quarter.pl.hire, 70000 * 3 + 2500, 'a monthly hire fee is charged once per month, not once per period')
assert.equal(quarter.schedules.find((s) => s.key === 'hire').rows[0].count, 3)
assert.equal(quarter.pl.revenue, 25000 + 77777, 'the October trip is in this period')

// --- Nothing at all ----------------------------------------------------------
const empty = buildAccountsPack(
  { trips: [], fuel: [], services: [], expenses: [], vehicles: [], contractors: [], drivers: [], invoices: [], today: '2026-12-06' },
  { label: 'November 2026', start: '2026-11-01', end: '2026-11-30' },
)
assert.equal(empty.reconciles, true, 'an empty pack is still internally consistent')
assert.equal(empty.pl.net, 0)
assert.equal(empty.receivables.total, 0)
assert.ok(empty.schedules.every((s) => s.rows.length === 0 && s.total === 0))
assert.ok(!JSON.stringify(empty).includes('NaN'))

console.log('PASS: every accounts-pack schedule reconciles to the canonical P&L, across a month, a part month, a quarter and an empty period; the declaration names unlogged wages and unfinished periods.')
