// Check the reporting contract with mixed dispatch statuses and real costs.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const source = ts.transpileModule(fs.readFileSync('lib/finance.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText
const compiledModule = { exports: {} }
new Function('require', 'module', 'exports', source)(() => { throw new Error('Unexpected dependency') }, compiledModule, compiledModule.exports)
const { monthlyPL, periodPL, profitHeadline, marginIsMeaningful } = compiledModule.exports

const trip = (status, amount, month='2026-11', express=0, hire=0) => ({
  status, amount, trip_date: `${month}-10`, express_charges: express, hire_cost: hire,
})
const input = {
  trips: [
    trip('completed', 1000, '2026-11', 100, 40),
    trip('booked', 700, '2026-11', 50, 200),
    trip('assigned', 600), trip('cancelled', 500),
    trip('completed', 400, '2026-12'),
  ],
  fuel: [{ fuel_date: '2026-11-10', amount: 100 }],
  expenses: [{ expense_date: '2026-11-30', category: 'Driver Wages', amount: 200 }],
  services: [],
  vehicles: [{ ownership: 'monthly_hire', monthly_fee: 50 }],
}
const november = monthlyPL({ ...input, trips: input.trips.filter(t => t.trip_date.startsWith('2026-11')) })
assert.equal(november.revenue, 1000)
assert.equal(november.express, 100)
assert.equal(november.netRevenue, 900)
assert.equal(november.hire, 90)
assert.equal(november.net, 510)
assert.equal(november.margin, 510 / 900)
assert.equal(profitHeadline(november).label, 'Profit after recorded costs')
const both = periodPL(input, ['2026-11', '2026-12'])
assert.equal(both.revenue, 1400)
assert.equal(both.netRevenue, 1300)
assert.equal(both.hire, 140)
assert.equal(both.costsComplete, false)
console.log('PASS: only completed journeys earn revenue, trip hire follows completion, monthly hire repeats, and missing wages stay visible')

// A margin from part of a month against whole-month charges is noise.
{
  const pl = (netRevenue, net) => ({ netRevenue, net, margin: netRevenue > 0 ? net / netRevenue : 0 })
  const running = true, over = false
  assert.equal(marginIsMeaningful(pl(17040, -164000), running), false, 'one day in, a 962% loss is not a margin')
  assert.equal(marginIsMeaningful(pl(17040, -164000), over), true, 'a finished month reports what happened')
  assert.equal(marginIsMeaningful(pl(100000, -40000), running), true, 'a loss inside the size of revenue is real news')
  assert.equal(marginIsMeaningful(pl(100000, 25000), running), true)
  assert.equal(marginIsMeaningful(pl(100000, -100000), running), true, 'exactly -100% still reads')
  assert.equal(marginIsMeaningful(pl(0, -5000), running), false, 'no revenue, no margin')
  assert.equal(marginIsMeaningful(pl(0, 0), over), false)
  console.log('PASS: a part-month margin against whole-month costs is withheld, a finished month is not.')
}
