const assert = require('node:assert/strict'), fs = require('node:fs'), ts = require('typescript')
const m = { exports: {} }
new Function('module', 'exports', ts.transpileModule(fs.readFileSync('lib/setup.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(m, m.exports)
const { setupState } = m.exports
const counts = (over = {}) => ({ vehicles: 0, drivers: 0, routes: 0, trips: 0, fuel: 0, wagedDrivers: 0, ...over })

let s = setupState(counts())
assert.equal(s.untouched, true); assert.equal(s.show, true); assert.equal(s.done, 0)
assert.equal(s.next.key, 'vehicles', 'the first thing is a vehicle to record against')
assert.deepEqual(s.steps.filter((step) => step.essential).map((step) => step.key), ['vehicles', 'drivers', 'trips'])

s = setupState(counts({ vehicles: 2 }))
assert.equal(s.untouched, false); assert.equal(s.done, 1); assert.equal(s.next.key, 'drivers')
assert.equal(s.steps[0].done, true)

// Optional steps done first must not let the guide claim the essentials are in.
s = setupState(counts({ routes: 9, fuel: 30, wagedDrivers: 4 }))
assert.equal(s.show, true, 'essentials still missing')
assert.equal(s.next.key, 'vehicles', 'the next step is the first unfinished one, in order')
assert.equal(s.done, 3)

// Essentials in place: the guide gets out of the way even with optional steps left.
s = setupState(counts({ vehicles: 3, drivers: 4, trips: 120 }))
assert.equal(s.show, false, 'a running business is not shown a setup list')
assert.equal(s.next.key, 'routes', 'but there is still a sensible next thing')

s = setupState(counts({ vehicles: 3, drivers: 4, trips: 120, routes: 10, fuel: 40, wagedDrivers: 4 }))
assert.equal(s.show, false); assert.equal(s.done, s.total); assert.equal(s.next, null, 'nothing left to suggest')
for (const step of s.steps) assert.ok(step.title && step.detail && step.href.startsWith('/') && step.action, 'every step says what to do and where')
console.log('PASS: setup order, essentials vs optional, progress and when the guide shows.')
