const assert = require('node:assert/strict'), fs = require('node:fs'), ts = require('typescript')

// lib/devmode.ts reads process.env at module load, so each case is a fresh
// evaluation with a fresh environment.
const source = ts.transpileModule(fs.readFileSync('lib/devmode.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
function evaluate(env) {
  const m = { exports: {} }
  const saved = process.env
  process.env = { ...env }
  try {
    new Function('module', 'exports', 'process', source)(m, m.exports, { env: { ...env } })
  } finally {
    process.env = saved
  }
  return m.exports
}

const SUPABASE = { NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co' }

// --- Development ------------------------------------------------------------
let v = evaluate({ NODE_ENV: 'development' })
assert.equal(v.DEV_MODE, true, 'no Supabase locally means the demo store, as before')
assert.equal(v.UNSAFE_DEMO_IN_PRODUCTION, false, 'and that is perfectly safe on a laptop')

v = evaluate({ NODE_ENV: 'development', ...SUPABASE })
assert.equal(v.DEV_MODE, false, 'adding keys switches to the real database with no code change')

v = evaluate({ NODE_ENV: 'development', ...SUPABASE, NEXT_PUBLIC_DEV_MODE: 'true' })
assert.equal(v.DEV_MODE, true, 'the demo can still be forced on while developing')
assert.equal(v.UNSAFE_DEMO_IN_PRODUCTION, false)

// --- Production: the case that matters --------------------------------------
// A deployed build whose Supabase variables did not make it into the
// environment. Before this guard the app fell back to the demo and served the
// whole business to anyone with the URL, signed in as the owner, no password.
v = evaluate({ NODE_ENV: 'production' })
assert.equal(v.DEV_MODE, true, 'the fallback still happens…')
assert.equal(v.UNSAFE_DEMO_IN_PRODUCTION, true, '…but it is now detected and refused')
assert.match(v.DEMO_REASON, /NEXT_PUBLIC_SUPABASE_URL is not set/, 'and it says which variable is missing')

// A correctly configured deployment is untouched.
v = evaluate({ NODE_ENV: 'production', ...SUPABASE })
assert.equal(v.DEV_MODE, false)
assert.equal(v.UNSAFE_DEMO_IN_PRODUCTION, false)

// Publishing the demo on purpose has to be asked for, and either switch is
// enough — one states the intent, the other allows the fallback.
v = evaluate({ NODE_ENV: 'production', NEXT_PUBLIC_DEV_MODE: 'true' })
assert.equal(v.DEV_MODE, true)
assert.equal(v.UNSAFE_DEMO_IN_PRODUCTION, false, 'asked for out loud, so it is allowed')
assert.match(v.DEMO_REASON, /NEXT_PUBLIC_DEV_MODE/)

v = evaluate({ NODE_ENV: 'production', NEXT_PUBLIC_ALLOW_DEMO: 'true' })
assert.equal(v.UNSAFE_DEMO_IN_PRODUCTION, false)

// Near-misses must not count as consent: a typo'd value is not an opt-in.
for (const value of ['TRUE', 'True', '1', 'yes', '']) {
  v = evaluate({ NODE_ENV: 'production', NEXT_PUBLIC_DEV_MODE: value })
  assert.equal(v.UNSAFE_DEMO_IN_PRODUCTION, true, `NEXT_PUBLIC_DEV_MODE="${value}" must not be read as consent`)
  v = evaluate({ NODE_ENV: 'production', NEXT_PUBLIC_ALLOW_DEMO: value })
  assert.equal(v.UNSAFE_DEMO_IN_PRODUCTION, true, `NEXT_PUBLIC_ALLOW_DEMO="${value}" must not be read as consent`)
}

// An empty Supabase URL is the same as a missing one, not a configured one.
v = evaluate({ NODE_ENV: 'production', NEXT_PUBLIC_SUPABASE_URL: '' })
assert.equal(v.UNSAFE_DEMO_IN_PRODUCTION, true, 'a blank variable is not a database')

console.log('PASS: a production build with no database refuses to serve the passwordless demo, and only an explicit opt-in lets it.')
