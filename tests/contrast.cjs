const assert = require('node:assert/strict')
const fs = require('node:fs')

// A static check on the colour tokens, so `npm test` catches a contrast
// regression without a browser. tests/a11y.cjs measures the real composited
// pages; this one guards the decisions those pages are built from, and runs
// in milliseconds.
//
// WCAG AA wants 4.5:1 for normal text. The trick is that a token is not used
// on one background: --ink3 appears on the page, on cards, and on the tinted
// status surfaces, and it has to clear 4.5 on every one of them. Choosing
// against white alone is how the app ended up with 862 failures traced to a
// single token.

function parse(hex) {
  const h = hex.replace('#', '')
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}

// sRGB relative luminance, per WCAG.
function luminance(hex) {
  const [r, g, b] = parse(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function ratio(fg, bg) {
  const a = luminance(fg)
  const b = luminance(bg)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

// A translucent tint over its surface is what the eye actually sees, so the
// check has to composite it rather than measure the tint on its own.
function over(fg, alpha, bg) {
  const f = parse(fg)
  const b = parse(bg)
  return '#' + f.map((c, i) => Math.round(c * alpha + b[i] * (1 - alpha))
    .toString(16).padStart(2, '0')).join('')
}

const css = fs.readFileSync('app/globals.css', 'utf8')

function token(name, theme) {
  // :root holds the light theme; the dark block overrides it.
  const darkAt = css.indexOf('[data-theme="dark"]')
  assert.ok(darkAt > 0, 'the dark theme block was not found in globals.css')
  const scope = theme === 'dark' ? css.slice(darkAt) : css.slice(0, darkAt)
  const match = scope.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`))
  assert.ok(match, `${name} is not defined in the ${theme} theme`)
  return match[1]
}

const THEMES = ['light', 'dark']
const failures = []

for (const theme of THEMES) {
  const surface = token('--surface', theme)
  const surface2 = token('--surface2', theme)
  const bg = token('--bg', theme)

  // Every background a text token actually lands on, including the status
  // tints composited over the surface beneath them.
  const backgrounds = [
    ['the page', bg],
    ['a card', surface],
    ['a sunken panel', surface2],
    ['the ok tint', over(token('--ok', theme), theme === 'dark' ? 0.16 : 0.10, surface)],
    ['the danger tint', over(token('--danger', theme), theme === 'dark' ? 0.16 : 0.10, surface)],
    ['the gold tint', over(token('--gold', theme), theme === 'dark' ? 0.16 : 0.10, surface)],
  ]

  for (const ink of ['--ink', '--ink2', '--ink3', '--ink-soft']) {
    for (const [where, background] of backgrounds) {
      const measured = ratio(token(ink, theme), background)
      if (measured < 4.5) {
        failures.push(`${theme} ${ink} on ${where}: ${measured.toFixed(2)}:1, needs 4.5`)
      }
    }
  }

  // Status colours carry meaning, so they are read as text too.
  for (const status of ['--ok', '--danger', '--gold']) {
    for (const [where, background] of [['a card', surface], ['the page', bg], ['a sunken panel', surface2],
      [`its own tint`, over(token(status, theme), theme === 'dark' ? 0.16 : 0.10, surface)]]) {
      const measured = ratio(token(status, theme), background)
      if (measured < 4.5) {
        failures.push(`${theme} ${status} on ${where}: ${measured.toFixed(2)}:1, needs 4.5`)
      }
    }
  }
}

assert.deepEqual(failures, [], `these colour pairings fall below WCAG AA:\n  ${failures.join('\n  ')}`)

// Every stylesheet in the app, needed by both checks below.
const styles = []
;(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.next') continue
    const full = `${dir}/${entry.name}`
    if (entry.isDirectory()) walk(full)
    else if (entry.name.endsWith('.css')) styles.push(full)
  }
})('app')
for (const entry of fs.readdirSync('components', { withFileTypes: true })) {
  if (entry.isFile() && entry.name.endsWith('.css')) styles.push(`components/${entry.name}`)
}

// Every rule in every stylesheet, tagged with the file it came from. Blocks
// that hold other blocks (@media, @supports) are skipped by the regex, so the
// rules inside them are matched directly and their selectors read normally.
const rules = []
for (const file of styles) {
  // Comments first, or a note above a rule is read as part of its selector.
  const text = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim()
    if (!selector || selector.startsWith('@')) continue
    rules.push({ file, selector, body: m[2] })
  }
}

// --- A fade anywhere above the text ------------------------------------------
// opacity multiplies against whatever is behind it, so fading an element whose
// colour came from a token silently spends the contrast that token was picked
// for. The catch is that the fade and the colour are usually in DIFFERENT
// rules: .cmp-change[data-good='true'] set the colour and .cmp-change small
// set opacity: 0.85, which took --ok to 3.87 and --danger to 4.48. So collect
// the selectors that colour text with a token, then flag any rule that fades
// one of them or anything inside one of them.
//
// Normalising drops attribute selectors and pseudo-classes, so
// .cmp-change[data-good='true'] and .cmp-change count as the same element.
const normalise = (sel) => sel
  .replace(/\[[^\]]*\]/g, '')
  .replace(/::?[\w-]+(\([^)]*\))?/g, '')
  .trim()

const tokenColoured = new Set()
for (const rule of rules) {
  if (!/(^|[^-])color:\s*var\(\s*--/.test(rule.body)) continue
  for (const sel of rule.selector.split(',')) {
    const parts = normalise(sel).split(/\s+|>/).filter(Boolean)
    const last = parts[parts.length - 1]
    if (last) tokenColoured.add(last)
  }
}

// A fade on a decorative layer is a choice, not an oversight: these carry no
// text of their own.
const FADE_IS_FINE = ['.scrim', '.backdrop']

// WCAG 1.4.3 exempts inactive controls from the contrast minimum, and a fade
// is how a disabled button says it is disabled. Checked on the raw selector,
// because normalising is what strips the pseudo-class off.
const isDisabledState = (sel) => /:disabled|\[disabled|\[aria-disabled/.test(sel)

const fadedRules = []
for (const rule of rules) {
  const fade = rule.body.match(/opacity:\s*(0?\.\d+)/)
  if (!fade || Number(fade[1]) >= 0.9) continue
  for (const sel of rule.selector.split(',')) {
    if (isDisabledState(sel)) continue
    const normalised = normalise(sel)
    if (FADE_IS_FINE.some((ok) => normalised.includes(ok))) continue
    const parts = normalised.split(/\s+|>/).filter(Boolean)
    if (parts.some((part) => tokenColoured.has(part))) {
      fadedRules.push(`${rule.file}: ${sel.trim()} { opacity: ${fade[1]} }`)
    }
  }
}
assert.equal(fadedRules.length, 0,
  'these rules fade text whose colour came from a token, which spends the contrast ' +
  `the token was chosen for: ${fadedRules.join(' | ')}`)

// --- A token nothing defines fails in silence -------------------------------
// --ink-soft was asked for 24 times across five stylesheets and defined
// nowhere. CSS does not complain: every one of those rules quietly fell back
// to the inherited colour, so the softer tier the design asked for simply
// never appeared, and nothing in the build or the browser said a word. A
// contrast check cannot catch it either — the fallback was darker, not
// lighter. So check that every token referenced is a token that exists.

// Set on <html> at runtime by the geist package (GeistSans.variable), so no
// stylesheet in this repository declares them.
const SET_ELSEWHERE = ['--font-geist-sans', '--font-geist-mono']

const defined = new Set(SET_ELSEWHERE)
for (const file of styles) {
  for (const m of fs.readFileSync(file, 'utf8').matchAll(/(--[\w-]+)\s*:/g)) defined.add(m[1])
}

const missing = new Map()
for (const file of styles) {
  const text = fs.readFileSync(file, 'utf8')
  // A var() with its own fallback is a deliberate choice, not an oversight.
  for (const m of text.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)) {
    if (!defined.has(m[1])) {
      if (!missing.has(m[1])) missing.set(m[1], new Set())
      missing.get(m[1]).add(file)
    }
  }
}
assert.equal(missing.size, 0,
  'these custom properties are used but never defined, so every rule using them silently falls back: ' +
  [...missing.entries()].map(([name, files]) => `${name} (${[...files].join(', ')})`).join('; '))

console.log('PASS: every ink and status colour clears 4.5:1 on every surface it is used on, in both themes, no rule fades one back below it, and every custom property a stylesheet uses is one that exists.')
