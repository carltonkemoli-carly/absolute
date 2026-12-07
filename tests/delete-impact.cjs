const assert = require('node:assert/strict'), fs = require('node:fs'), ts = require('typescript')
const m = { exports: {} }
new Function('module', 'exports', ts.transpileModule(fs.readFileSync('lib/delete-impact.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(m, m.exports)
const { assessDelete, verdictText } = m.exports

// --- The schema trap this module exists for ----------------------------------
// fuel_entries.vehicle_id and vehicle_services.vehicle_id are `on delete
// cascade`, so deleting a car deletes its cost history with it.
let v = assessDelete('vehicle', 'KCD 196X', {
  destroys: [
    { label: 'fuel entries', count: 47, value: 288400, kind: 'cost' },
    { label: 'service records', count: 6, value: 24000, kind: 'cost' },
  ],
  detaches: [{ label: 'trips', count: 210, value: 1400000, kind: 'revenue' }],
})
assert.equal(v.allowed, false, 'a car carrying cost history cannot be deleted')
assert.equal(v.severity, 'destroys')
assert.match(v.headline, /47 fuel entries/)
assert.match(v.headline, /6 service records/)
// The money is stated once, as a total, not repeated after every group.
assert.match(v.headline, /Ksh 312,400 of recorded costs/)
assert.equal(v.headline.match(/of recorded costs/g).length, 1, 'said once, not per group')
assert.ok(v.detail.some((line) => /312,400 more profit/.test(line)), 'it states the profit distortion in shillings')
assert.ok(v.detail.some((line) => /210 trips/.test(line)), 'and mentions what else comes loose')
assert.match(v.instead, /Retired/, 'it offers the alternative that already exists in the data model')

// A car with no history is an ordinary delete.
v = assessDelete('vehicle', 'KDA 001A', { destroys: [{ label: 'fuel entries', count: 0, value: 0 }], detaches: [{ label: 'trips', count: 0, value: 0 }] })
assert.equal(v.allowed, true)
assert.equal(v.severity, 'safe')
assert.equal(v.requireTypedName, false)
assert.match(v.detail[0], /Nothing else in the books/)

// Zero-count groups must never produce "0 fuel entries" in the sentence.
v = assessDelete('vehicle', 'KDB 002B', {
  destroys: [{ label: 'fuel entries', count: 3, value: 9000, kind: 'cost' }, { label: 'service records', count: 0, value: 0, kind: 'cost' }],
})
assert.ok(!/0 service records/.test(v.headline), 'empty groups are left out, not printed as zero')
assert.match(v.headline, /3 fuel entries/)

// Singular reads as singular.
v = assessDelete('vehicle', 'KDC 003C', { destroys: [{ label: 'fuel entries', count: 1, value: 4000, kind: 'cost' }] })
assert.match(v.headline, /1 fuel entry\b/, 'one entry, not "1 fuel entries"')

// Destroyed records with no money attached still read cleanly.
v = assessDelete('vehicle', 'KDD 004D', { destroys: [{ label: 'service records', count: 2, value: 0 }] })
assert.match(v.headline, /would erase 2 service records$/, 'no dangling dash when there is no value')
assert.ok(v.detail.some((line) => /re-state itself/.test(line)))

// --- Detach-only: allowed, but it has to say what it costs -------------------
v = assessDelete('driver', 'David Matista', {
  detaches: [
    { label: 'trips', count: 96, value: 620000, kind: 'revenue' },
    { label: 'fuel entries', count: 12, value: 48000, kind: 'cost' },
  ],
})
assert.equal(v.allowed, true, 'a driver delete only breaks links, so it is permitted')
assert.equal(v.severity, 'detaches')
assert.equal(v.requireTypedName, true, '96 trips is well past the point of a one-click delete')
assert.match(v.headline, /96 trips, Ksh 620,000 of fares/)
assert.ok(v.detail.some((line) => /still counts/.test(line)), 'it is honest that the money is not lost')
assert.ok(v.instead === undefined || /Inactive/.test(v.instead ?? ''))

// Small detach: no typing gate, the warning is enough.
v = assessDelete('driver', 'New Hire', { detaches: [{ label: 'trips', count: 2, value: 9000, kind: 'revenue' }] })
assert.equal(v.allowed, true)
assert.equal(v.requireTypedName, false, 'two trips does not need a typed confirmation')

// Exactly at the threshold.
v = assessDelete('driver', 'Edge', { detaches: [{ label: 'trips', count: 20, value: 1, kind: 'revenue' }] })
assert.equal(v.requireTypedName, true, '20 is the line and is included')
v = assessDelete('driver', 'Edge', { detaches: [{ label: 'trips', count: 19, value: 1, kind: 'revenue' }] })
assert.equal(v.requireTypedName, false)

// --- Hard blocks beat everything --------------------------------------------
v = assessDelete('trip', 'Safaricom Ltd', { hardBlock: 'This trip is billed on invoice ACT-0042.' })
assert.equal(v.allowed, false, 'an invoiced trip cannot be deleted')
assert.equal(v.detail[0], 'This trip is billed on invoice ACT-0042.')
assert.match(v.headline, /Safaricom Ltd cannot be deleted/)

// A hard block wins even when the dependent lists would have allowed it.
v = assessDelete('contractor', 'Acme Travel', {
  hardBlock: 'This supplier still owes Ksh 240,000 on 3 invoices.',
  detaches: [{ label: 'trips', count: 1, value: 5000, kind: 'revenue' }],
})
assert.equal(v.allowed, false)
assert.equal(v.detail.length, 1, 'the blocker is the whole message')

// An un-invoiced trip is an ordinary delete.
v = assessDelete('trip', 'Walk-in', {})
assert.equal(v.allowed, true)
assert.equal(v.severity, 'safe')

// --- The message a thrown server error carries -------------------------------
const text = verdictText(assessDelete('vehicle', 'KCD 196X', {
  destroys: [{ label: 'fuel entries', count: 47, value: 288400, kind: 'cost' }],
}))
assert.match(text, /KCD 196X/)
assert.match(text, /Retired/, 'the refusal a direct POST receives still tells you what to do instead')
assert.ok(text.split('\n').length > 3, 'it is the full explanation, not just a headline')

// An unnamed record still produces a readable sentence.
v = assessDelete('contractor', '   ', { detaches: [{ label: 'trips', count: 4, value: 0 }] })
assert.match(v.detail[0], /this supplier/, 'falls back to the record type')
assert.ok(!/undefined|NaN/.test(JSON.stringify(v)))

console.log('PASS: delete guard refuses cascading cost history, gates large detaches, and honours hard blocks.')
