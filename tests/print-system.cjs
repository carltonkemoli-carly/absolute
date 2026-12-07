const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

// The print system is CSS and markup, so what is worth testing is not a
// calculation but the *invariant* that made it necessary: before this, printing
// was improvised per page — three different inline print buttons, an inline
// <style> tag inside Reports, and pages that printed with no letterhead and no
// page numbers. These tests fail if that drift starts again.

const APP = path.join(__dirname, '..', 'app')
const COMPONENTS = path.join(__dirname, '..', 'components')

function walk(dir) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full))
    else if (/\.(tsx|css)$/.test(entry.name)) out.push(full)
  }
  return out
}

const files = [...walk(APP), ...walk(COMPONENTS)]
const read = (f) => fs.readFileSync(f, 'utf8')
const rel = (f) => path.relative(path.join(__dirname, '..'), f)

// --- 1. One print control ---------------------------------------------------
// window.print() is called in exactly one place. Anywhere else is a second
// button with its own styling and its own idea of what a printed page is.
const callers = files
  .filter((f) => f.endsWith('.tsx') && read(f).includes('window.print()'))
  .map(rel)
assert.deepEqual(callers, ['components/PrintButton.tsx'],
  `window.print() must live only in components/PrintButton.tsx; also found in: ${callers.join(', ')}`)

// --- 2. One print stylesheet ------------------------------------------------
// A page-level @media print block overrides, or is overridden by, the shared
// one depending on import order — which is exactly the bug that let tables
// print without their header row.
const printCss = files.filter((f) => f.endsWith('.css') && read(f).includes('@media print')).map(rel)
assert.deepEqual(printCss, ['app/print.css'],
  `@media print must live only in app/print.css; also found in: ${printCss.join(', ')}`)

// And no page may smuggle one back in through an inline <style> tag.
for (const f of files.filter((f) => f.endsWith('.tsx'))) {
  const source = read(f)
  assert.ok(!/<style>[^]*?@media print/.test(source),
    `${rel(f)} inlines a <style> with @media print; put the rule in app/print.css`)
}

// --- 3. The stylesheet does the things paper needs --------------------------
const css = read(path.join(APP, 'print.css'))
assert.match(css, /@page\s*\{[^}]*size:\s*A4/, 'the paper has to be A4, not the browser default')
assert.match(css, /thead\s*\{\s*display:\s*table-header-group/,
  'a table running onto a second sheet must repeat its header row, or page 2 is unlabelled columns of numbers')
// The running head and foot must repeat on every sheet. The only construct
// browsers actually honour for that is a table header/footer group: the first
// version of this used `position: fixed`, and Chromium painted the footer on
// one page only.
assert.match(css, /\.print-run-head\s*\{\s*display:\s*table-header-group/,
  'the running head must be a table header group, or it prints on one sheet only')
assert.match(css, /\.print-run-foot\s*\{\s*display:\s*table-footer-group/,
  'the running foot must be a table footer group, or it prints on one sheet only')
// And it must not claim page numbers it cannot deliver: CSS counter(page) is
// only defined inside @page margin boxes, which Chromium does not implement.
// It printed "Page 0 of 0".
assert.ok(!/counter\(page\)/.test(css),
  'CSS counter(page) does not work in Chromium outside @page margin boxes; it printed "Page 0 of 0"')

// The base rules and the print rules have the same specificity, so whichever
// is written later wins. The first version of this file put the base rules at
// the bottom and they silently beat the print block.
assert.ok(css.indexOf('@media print {') > css.indexOf('.print-run-head,'),
  'the base rules must be written before @media print, or they override it at equal specificity')

// On screen the frame must not behave as a table, or it would impose table
// layout on every page it wraps.
assert.match(css.slice(0, css.indexOf('@media print {')), /\.print-frame,[^{]*\{[^}]*display:\s*block/,
  'the print frame must be plain blocks on screen')

// --- 4. Nothing prints without a letterhead and a foot ----------------------
// Any page offering to print has to be inside a PrintSheet, which is what
// supplies the company name, the period and the page numbers.
const offersPrint = files.filter((f) =>
  f.endsWith('.tsx') &&
  f.includes(`${path.sep}app${path.sep}`) &&
  /PrintButton|PrintActions|PrintBar|StatementActions|PackActions/.test(read(f)) &&
  !/^components\b/.test(rel(f)))

assert.ok(offersPrint.length >= 8, `expected the hand-in pages to offer printing, found ${offersPrint.length}`)

for (const f of offersPrint) {
  // The page component itself, not the client bar it renders.
  if (path.basename(f) !== 'page.tsx') continue
  assert.ok(read(f).includes('<PrintSheet'),
    `${rel(f)} can be printed but is not wrapped in <PrintSheet>, so it would print with no company name, period or page numbers`)
}

// --- 5. The letterhead is shared, not a page's private CSS ------------------
// It lived in app/(app)/pack/pack.css, so only the pack could print one.
assert.ok(fs.existsSync(path.join(COMPONENTS, 'letterhead.css')),
  'the letterhead CSS must be shared so any document can print one')
assert.match(read(path.join(COMPONENTS, 'Letterhead.tsx')), /import '\.\/letterhead\.css'/,
  'Letterhead must bring its own styles, so a page cannot render it unstyled')

console.log(`PASS: one print control, one print stylesheet, A4 paper with repeating table headers and a running head and foot on every sheet, and all ${offersPrint.filter((f) => path.basename(f) === 'page.tsx').length} printable pages carry a letterhead and running foot.`)
