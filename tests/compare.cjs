const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')

// lib/compare.ts is pure, but it imports the real P&L engine — and that is the
// point of these tests: a comparison must agree with the figures the rest of
// the app shows, so the engine is compiled in rather than stubbed.
function compile(path, deps = {}) {
  const code = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
  const m = { exports: {} }
  new Function('require', 'module', 'exports', code)(
    (name) => { if (!(name in deps)) throw new Error(`Unexpected dependency ${name}`); return deps[name] },
    m, m.exports,
  )
  return m.exports
}
const finance = compile('lib/finance.ts', { '@/lib/types': {} })
const compare = compile('lib/compare.ts', { '@/lib/finance': finance, '@/lib/types': {} })
const { comparePeriods, profitBridge, daysBetween, addDays, monthKeys } = compare
// The real format helpers, so month names and ranges are the app's own.
const format = compile('lib/format.ts', { '@/lib/types': {} })
const { resolveReportPeriod, baselineFor } =
  compile('lib/report-period.ts', { '@/lib/format': format, '@/lib/compare': compare })

const trip = (date, amount, express = 0) => ({
  trip_date: date, status: 'completed', amount, express_charges: express, hire_cost: 0,
})
const fuel = (date, amount) => ({ fuel_date: date, amount })
const expense = (date, amount, category = 'Car Wash') => ({ expense_date: date, amount, category })
const input = (over = {}) => ({ trips: [], fuel: [], expenses: [], services: [], vehicles: [], ...over })
const line = (c, key) => c.lines.find((l) => l.key === key)

// --- Date arithmetic --------------------------------------------------------
assert.equal(daysBetween('2026-11-01', '2026-11-30'), 30, 'a 30-day month is 30 days, counted inclusively')
assert.equal(daysBetween('2026-11-05', '2026-11-05'), 1, 'one day is one day, not zero')
assert.equal(daysBetween('2024-02-01', '2024-02-29'), 29, 'February 2024 is a leap February')
assert.equal(addDays('2026-12-31', 1), '2027-01-01', 'adding a day crosses the year')
assert.deepEqual(monthKeys('2026-11-20', '2027-01-04'), ['2026-11', '2026-12', '2027-01'],
  'a range spanning a year end names every month it touches')

// --- Which period, and against what -----------------------------------------
// The baseline for a named calendar unit is the previous calendar unit. An
// earlier version matched lengths instead and offered "2 Oct – 31 Oct" as
// November's baseline: defensible arithmetic, not what anyone means.
{
  const november = resolveReportPeriod({ span: 'month', y: '2026', m: '10' }, '2026-12-08')
  assert.equal(november.label, 'November 2026')
  assert.equal(november.start, '2026-11-01')
  assert.equal(november.end, '2026-11-30')
  assert.equal(baselineFor(november, 'previous').label, 'October 2026', 'the month before November is October')
  assert.equal(baselineFor(november, 'previous').start, '2026-10-01')
  assert.equal(baselineFor(november, 'last-year').label, 'November 2025', 'and the same month last year is November 2025')

  const january = resolveReportPeriod({ span: 'month', y: '2026', m: '0' }, '2026-12-08')
  assert.equal(baselineFor(january, 'previous').label, 'December 2025', 'the month before January is in the previous year')

  const q1 = resolveReportPeriod({ span: 'quarter', y: '2026', m: '1' }, '2026-12-08')
  assert.equal(q1.label, 'Q1 2026')
  assert.equal(q1.start, '2026-01-01')
  assert.equal(q1.end, '2026-03-31')
  assert.equal(baselineFor(q1, 'previous').label, 'Q4 2025', 'the quarter before Q1 is Q4 of the year before')

  const year = resolveReportPeriod({ span: 'year', y: '2026' }, '2026-12-08')
  assert.equal(year.start, '2026-01-01')
  assert.equal(year.end, '2026-12-31')
  assert.equal(baselineFor(year, 'previous').label, '2025')

  // A custom range has no calendar unit to step back through, so here — and
  // only here — the baseline is the same number of days ending the day before.
  const custom = resolveReportPeriod({ span: 'custom', from: '2026-11-10', to: '2026-11-19' }, '2026-12-08')
  assert.equal(daysBetween(custom.start, custom.end), 10)
  const customBase = baselineFor(custom, 'previous')
  assert.equal(customBase.end, '2026-11-09', 'it ends the day before the range starts')
  assert.equal(daysBetween(customBase.start, customBase.end), 10, 'and covers the same number of days')

  // Dates given the wrong way round still draw something.
  const flipped = resolveReportPeriod({ span: 'custom', from: '2026-11-19', to: '2026-11-10' }, '2026-12-08')
  assert.equal(flipped.start, '2026-11-10')
  assert.equal(flipped.end, '2026-11-19')

  // 29 February has no counterpart in a common year.
  const leap = resolveReportPeriod({ span: 'custom', from: '2024-02-01', to: '2024-02-29' }, '2024-03-10')
  assert.equal(baselineFor(leap, 'last-year').end, '2023-02-28',
    'the leap day falls back to the 28th rather than rolling into March')
}

// --- A finished period against a finished period ----------------------------
{
  const books = input({
    trips: [trip('2026-10-04', 10000), trip('2026-11-06', 8000)],
    fuel: [fuel('2026-10-05', 2000), fuel('2026-11-07', 1500)],
  })
  const c = comparePeriods(
    books,
    { start: '2026-11-01', end: '2026-11-30', label: 'November 2026' },
    { start: '2026-10-01', end: '2026-10-31', label: 'October 2026' },
    '2026-12-08',
  )
  assert.equal(line(c, 'revenue').current, 8000)
  assert.equal(line(c, 'revenue').baseline, 10000)
  assert.equal(line(c, 'revenue').change, -2000)
  assert.equal(line(c, 'revenue').percent, -0.2)
  assert.equal(line(c, 'net').comparable, true, 'both periods are over, so profit compares')
  assert.equal(c.likeForLike.applied, false, 'nothing is trimmed when both are finished')
  // The day-count difference is real even when both are over.
  assert.ok(c.caveats.some((t) => /30 days and October 2026 has 31/.test(t)),
    'the unequal month lengths are stated')
}

// --- An unfinished period ---------------------------------------------------
{
  const books = input({
    trips: [
      trip('2026-12-03', 5000), trip('2026-12-20', 9000), // the 20th is after today
      trip('2026-11-03', 4000), trip('2026-11-20', 9000),
    ],
  })
  const c = comparePeriods(
    books,
    { start: '2026-12-01', end: '2026-12-31', label: 'December 2026' },
    { start: '2026-11-01', end: '2026-11-30', label: 'November 2026' },
    '2026-12-08',
  )
  assert.equal(c.likeForLike.applied, true)
  assert.equal(c.likeForLike.elapsedDays, 8, 'December is 8 days old on the 8th')
  assert.equal(c.likeForLike.currentCutoff, '2026-12-08')
  assert.equal(c.likeForLike.baselineCutoff, '2026-11-08', 'November is cut at its own 8th day')
  assert.equal(line(c, 'revenue').current, 5000, 'a trip later this month is not counted yet')
  assert.equal(line(c, 'revenue').baseline, 4000, 'and neither is its counterpart in the baseline')

  // The lines trimming cannot rescue.
  for (const key of ['hire', 'wages', 'costs', 'net']) {
    assert.equal(line(c, key).comparable, false, `${key} is charged monthly, so it is withheld`)
    assert.match(line(c, key).note, /until December 2026 is over/)
  }
  assert.equal(line(c, 'revenue').comparable, true, 'revenue accrues per trip, so it compares fine')
  assert.equal(line(c, 'fuel').comparable, true, 'so does fuel')
}

// --- A baseline of zero -----------------------------------------------------
{
  const books = input({ trips: [trip('2026-11-06', 8000)] })
  const c = comparePeriods(
    books,
    { start: '2026-11-01', end: '2026-11-30', label: 'November 2026' },
    { start: '2026-10-01', end: '2026-10-31', label: 'October 2026' },
    '2026-12-08',
  )
  assert.equal(line(c, 'revenue').baseline, 0)
  assert.equal(line(c, 'revenue').change, 8000)
  assert.equal(line(c, 'revenue').percent, null,
    'there is no percentage of nothing, so it is null rather than Infinity')
}

// --- Agreement with the rest of the app -------------------------------------
// A whole month compared by this engine must equal what periodPL gives for the
// same month, or the report and the dashboard would disagree.
{
  const books = input({
    trips: [trip('2026-11-06', 8000, 500), trip('2026-11-18', 12000)],
    fuel: [fuel('2026-11-07', 1500)],
    expenses: [expense('2026-11-30', 20000, 'Driver wages'), expense('2026-11-12', 800)],
    services: [{ service_date: '2026-11-10', cost: 3000 }],
    vehicles: [{ ownership: 'monthly_hire', monthly_fee: 45000 }],
  })
  const c = comparePeriods(
    books,
    { start: '2026-11-01', end: '2026-11-30', label: 'November 2026' },
    { start: '2026-10-01', end: '2026-10-31', label: 'October 2026' },
    '2026-12-08',
  )
  const direct = finance.periodPL(books, ['2026-11'])
  for (const key of ['revenue', 'express', 'netRevenue', 'fuel', 'wages', 'servicing', 'hire', 'costs', 'net']) {
    assert.equal(c.current[key], direct[key], `${key} must match what periodPL gives for the same month`)
  }
}

// --- Why the result moved ---------------------------------------------------
// The whole claim of the bridge is that the effects add up. If they do not, it
// is not an explanation, it is a list of numbers next to a total that happens
// to disagree with them — worse than showing nothing, because it invites a
// decision. So this is checked to the shilling, on books where every kind of
// cost moves at once and in both directions.
{
  const books = input({
    trips: [
      // October: four earning trips and a toll re-charge.
      trip('2026-10-04', 12000), trip('2026-10-11', 9500), trip('2026-10-18', 14000, 600),
      trip('2026-10-25', 8000),
      // November: fewer fares, so revenue falls.
      trip('2026-11-06', 11000), trip('2026-11-14', 7500), trip('2026-11-21', 9000, 300),
    ],
    fuel: [
      fuel('2026-10-05', 4200), fuel('2026-10-19', 3800),
      fuel('2026-11-07', 3100), // fuel falls, which helps
    ],
    expenses: [
      expense('2026-10-09', 1500), expense('2026-10-28', 900),
      expense('2026-11-12', 2600), // other costs rise, which hurts
      // Wages recorded in both, so neither side is flagged as understated.
      expense('2026-10-31', 18000, 'Driver wages'), expense('2026-11-30', 19500, 'Driver wages'),
    ],
    services: [{ service_date: '2026-11-18', cost: 7400 }],
  })

  const november = { start: '2026-11-01', end: '2026-11-30', label: 'November 2026' }
  const october = { start: '2026-10-01', end: '2026-10-31', label: 'October 2026' }
  // After both periods closed, so nothing is trimmed.
  const comparison = comparePeriods(books, november, october, '2026-12-08')
  const bridge = profitBridge(comparison)

  assert.equal(bridge.comparable, true, 'both periods are over, so the result is comparable')
  assert.equal(bridge.from, comparison.baseline.net, 'the bridge starts at the baseline result')
  assert.equal(bridge.to, comparison.current.net, "and ends at this period's result")
  assert.equal(bridge.change, comparison.current.net - comparison.baseline.net)

  const summed = bridge.drivers.reduce((total, driver) => total + driver.effect, 0)
  assert.ok(Math.abs(summed - bridge.change) < 0.005,
    `the drivers must account for the whole movement: they add to ${summed}, the result moved ${bridge.change}`)

  // Direction. Income lines keep their sign; cost lines have it flipped,
  // because spending more on fuel is a rise in fuel and a fall in the result.
  const driver = (key) => bridge.drivers.find((d) => d.key === key)
  assert.ok(driver('netRevenue').effect < 0, 'fares fell, so fares hurt the result')
  assert.ok(driver('fuel').movement < 0, 'fuel spend fell')
  assert.ok(driver('fuel').effect > 0, 'and a fall in fuel helps, so its effect is the other sign')
  assert.ok(driver('otherExpenses').effect < 0, 'other costs rose, so they hurt')
  assert.ok(driver('servicing').effect < 0, 'a service in November and none in October hurts')

  // Biggest cause first: the order the question is asked in.
  const magnitudes = bridge.drivers.map((d) => Math.abs(d.effect))
  assert.deepEqual(magnitudes, [...magnitudes].sort((a, b) => b - a),
    'drivers are ordered by how much they moved the result, largest first')

  // Weights size the bars, so they must be shares of something that cannot be
  // smaller than the parts. Against the net change they would exceed 1.
  for (const d of bridge.drivers) {
    assert.ok(d.weight >= 0 && d.weight <= 1, `${d.key} weight ${d.weight} is outside 0..1`)
  }
  assert.ok(Math.abs(bridge.drivers.reduce((t, d) => t + d.weight, 0) - 1) < 1e-9,
    'weights are shares of the total movement, so they add to 1')
}

// A period still running cannot be explained, for the same reason it cannot be
// compared: a full month of hire and wages sits against part of a month of
// fares, so every driver below revenue is wrong by however many days are left.
{
  const books = input({ trips: [trip('2026-12-03', 9000), trip('2026-11-03', 9000)] })
  const bridge = profitBridge(comparePeriods(
    books,
    { start: '2026-12-01', end: '2026-12-31', label: 'December 2026' },
    { start: '2026-11-01', end: '2026-11-30', label: 'November 2026' },
    '2026-12-08',
  ))
  assert.equal(bridge.comparable, false, 'December is still running, so the account is withheld')
  assert.match(bridge.reason, /whole month/, 'and it says why rather than going quiet')
}

// Two periods that traded identically moved the result by nothing, and nothing
// is the cause. A zero denominator must not become NaN weights.
{
  const books = input({ trips: [trip('2026-10-04', 9000), trip('2026-11-04', 9000)] })
  const bridge = profitBridge(comparePeriods(
    books,
    { start: '2026-11-01', end: '2026-11-30', label: 'November 2026' },
    { start: '2026-10-01', end: '2026-10-31', label: 'October 2026' },
    '2026-12-08',
  ))
  assert.equal(bridge.change, 0, 'identical trading moved the result by nothing')
  for (const d of bridge.drivers) {
    assert.equal(d.weight, 0, `${d.key} weight should be 0, not NaN, when nothing moved`)
  }
}

console.log('PASS: periods compare against the previous calendar unit or the same stretch last year; an unfinished period trims both sides to the same number of days, refuses to compare the whole-month charges that trimming cannot fix, says why, never invents a percentage out of a zero baseline, and the account of what moved the result adds up to the shilling.')
