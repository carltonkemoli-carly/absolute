// Runs axe-core over every page of the app, in both themes, at desktop and
// phone width, and fails on any WCAG 2.1 A/AA violation.
//
// This needs a built app and a running server, so it is not part of `npm test`
// — the same split as the PostgreSQL suite. Run it with:
//
//     NEXT_PUBLIC_ALLOW_DEMO=true npm run build
//     NEXT_PUBLIC_ALLOW_DEMO=true npx next start -p 3400 &
//     node tests/a11y.cjs            (or: node tests/a11y.cjs http://host:port)
//
// tests/contrast.cjs guards the colour tokens on every `npm test` without a
// browser; this catches everything a static check cannot see — a control with
// no accessible name, a heading level skipped, a landmark missing, a colour
// pairing that only arises once the page is composited.
const { chromium } = require('playwright')
const fs = require('node:fs')

const BASE = process.argv[2] || 'http://127.0.0.1:3400'
const AXE = require.resolve('axe-core/axe.min.js')

const ROUTES = [
  '/', '/workday', '/dispatch', '/trips', '/quote', '/attention', '/search',
  '/vehicles', '/drivers', '/fuel', '/services', '/expressway', '/expenses', '/routes',
  '/receivables', '/suppliers', '/clients', '/reports', '/insights', '/goals',
  '/close', '/payback', '/pack', '/compliance', '/data-health', '/backup', '/settings',
]

// Both themes and both widths: the dark theme has its own colour tokens, and
// the phone layout shows controls the desktop one does not.
const VIEWS = [
  { name: 'light 1440', theme: 'light', width: 1440 },
  { name: 'light 390', theme: 'light', width: 390 },
  { name: 'dark 1440', theme: 'dark', width: 1440 },
  { name: 'dark 390', theme: 'dark', width: 390 },
]

;(async () => {
  if (!fs.existsSync(AXE)) throw new Error('axe-core is not installed')
  const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  const failures = []
  let checked = 0

  for (const view of VIEWS) {
    const context = await browser.newContext({ viewport: { width: view.width, height: 900 } })
    await context.addCookies([{ name: 'theme', value: view.theme, url: BASE }])
    const page = await context.newPage()

    for (const route of ROUTES) {
      const response = await page.goto(BASE + route, { waitUntil: 'networkidle' })
      if (!response || response.status() !== 200) {
        failures.push(`${view.name} ${route}: HTTP ${response ? response.status() : 'no response'}`)
        continue
      }
      // A misconfigured server would serve the "not connected" notice on every
      // route, and a clean sweep of 27 identical error pages proves nothing.
      if ((await page.textContent('body') ?? '').includes('not connected to its database')) {
        throw new Error('The server is serving the misconfiguration notice, not the app. Build and start it with a database, or with NEXT_PUBLIC_ALLOW_DEMO=true for the demo.')
      }

      // Nothing should push the page sideways on a phone. A horizontal scroll
      // there is miserable to use and almost always accidental — an invisible
      // element escaping its container, a table that will not wrap. It is not
      // a WCAG rule axe checks, so it is measured here: scroll the window and
      // see whether it moved.
      if (view.width === 390) {
        const sideways = await page.evaluate(() => {
          window.scrollTo(500, 0)
          const moved = window.scrollX
          window.scrollTo(0, 0)
          if (moved === 0) return null
          const vw = window.innerWidth
          // Name what is out there, so the failure says what to fix. An
          // element inside its own scroll container is doing its job and is
          // not the cause.
          const culprits = [...document.querySelectorAll('body *')]
            .filter((node) => {
              if (node.getBoundingClientRect().right <= vw + 1) return false
              for (let p = node.parentElement; p && p !== document.body; p = p.parentElement) {
                if (getComputedStyle(p).overflowX !== 'visible') return false
              }
              return true
            })
            .slice(0, 3)
            .map((node) => `${node.tagName}.${String(node.className).split(' ')[0]}`)
          return { moved, culprits }
        })
        if (sideways) {
          failures.push(`${view.name} ${route}: the page scrolls ${sideways.moved}px sideways on a phone` +
            (sideways.culprits.length ? ` — ${sideways.culprits.join(', ')} reach past the screen` : ''))
        }
      }

      await page.addScriptTag({ path: AXE })
      const violations = await page.evaluate(async () => {
        const result = await window.axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
        })
        return result.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          count: v.nodes.length,
          // The measured numbers, so a failure says what to change rather than
          // just that something is wrong.
          detail: v.nodes.slice(0, 3).map((n) => {
            const data = (n.any && n.any[0] && n.any[0].data) || {}
            const measured = data.contrastRatio
              ? ` [${data.fgColor} on ${data.bgColor} = ${data.contrastRatio}:1, needs ${data.expectedContrastRatio}]`
              : ''
            return `${n.html.slice(0, 100)}${measured}`
          }),
        }))
      })
      checked++
      for (const v of violations) {
        failures.push(`${view.name} ${route}: [${v.impact}] ${v.id} — ${v.help} (${v.count} nodes)\n` +
          v.detail.map((d) => `      ${d}`).join('\n'))
      }
    }
    await context.close()
  }

  // --- The keyboard and screen-reader journey -------------------------------
  // axe inspects a page as it sits; these are about moving through the app,
  // which it cannot see. Each one failed before it was fixed, and the numbers
  // in the messages are the measured ones.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  await page.goto(BASE + '/workday', { waitUntil: 'networkidle' })

  // 1. The skip link comes first, and it works. Without it, reaching the
  //    content of any page meant 14 tab stops through the sidebar.
  await page.keyboard.press('Tab')
  const firstStop = await page.evaluate(() => (document.activeElement.textContent || '').trim())
  if (!/skip to main content/i.test(firstStop)) {
    failures.push(`journey: the first tab stop is "${firstStop}", not the skip link`)
  } else {
    await page.keyboard.press('Enter')
    await page.waitForTimeout(150)
    const landed = await page.evaluate(() => document.activeElement.id)
    if (landed !== 'workspace-content') failures.push(`journey: the skip link left focus on "${landed}", not the content region`)
  }

  // 2. A client-side navigation announces the new page and moves focus into
  //    it. Before this, activeElement was <body> and nothing was announced.
  await page.goto(BASE + '/workday', { waitUntil: 'networkidle' })
  await page.click('a[href="/trips"]')
  await page.waitForURL('**/trips')
  await page.waitForTimeout(1200)
  const after = await page.evaluate(() => ({
    focus: document.activeElement.id || document.activeElement.tagName,
    // Pages have live regions of their own (Trips announces its result
    // count), so address the route announcer itself rather than the first
    // polite region on the page.
    spoken: (document.querySelector('[data-route-announcer]')?.textContent || '').trim(),
    announcerPresent: !!document.querySelector('[data-route-announcer]'),
  }))
  if (after.focus !== 'workspace-content') failures.push(`journey: after navigating, focus is on ${after.focus}, not the content region`)
  if (!after.announcerPresent) failures.push('journey: there is no route announcer, so a client-side navigation is never announced')
  else if (!/^Trips, loaded\.$/.test(after.spoken)) failures.push(`journey: after navigating, the announcer says "${after.spoken}" — it should name the page that loaded`)

  // 3. Table semantics. A nine-column table with no scope reads as nine bare
  //    values with nothing saying which column each belongs to.
  const table = await page.evaluate(() => {
    const t = document.querySelector('.data-table table')
    if (!t) return null
    return {
      caption: (t.querySelector('caption')?.textContent || '').trim(),
      scopedCols: t.querySelectorAll('thead th[scope="col"]').length,
      cols: t.querySelectorAll('thead th').length,
      rowHeaders: t.querySelectorAll('tbody th[scope="row"]').length,
      rows: t.querySelectorAll('tbody tr').length,
    }
  })
  if (!table) failures.push('journey: no data table found on /trips to check')
  else {
    if (!table.caption) failures.push('journey: the Trips table has no caption, so a screen reader announces it as just "table"')
    if (table.scopedCols !== table.cols) failures.push(`journey: ${table.cols - table.scopedCols} of ${table.cols} column headers have no scope`)
    if (table.rowHeaders !== table.rows) failures.push(`journey: ${table.rows - table.rowHeaders} of ${table.rows} rows have no row header naming the record`)
  }

  // 4. A modal keeps the keyboard inside it, and gives focus back when it
  //    closes. Neither dialog did either, and no automated check noticed:
  //    axe reads the rendered tree, it never presses Tab. Open the palette
  //    from a table row, tab right round it, and come back to the same row.
  await page.goto(BASE + '/trips', { waitUntil: 'networkidle' })
  await page.evaluate(() => {
    // Something deep in the page, so losing the place is unmistakable.
    const rows = document.querySelectorAll('.data-table tbody a[href], .data-table tbody button:not([disabled])')
    const target = rows[rows.length - 1]
    if (target) { target.id = 'journey-anchor'; target.focus() }
  })
  const anchored = await page.evaluate(() => document.activeElement.id)
  if (anchored !== 'journey-anchor') {
    failures.push('journey: could not focus a control inside a table row on /trips to test focus return from')
  } else {
    await page.keyboard.press('Control+k')
    await page.waitForSelector('[role="dialog"][aria-label="Search and jump"]')
    const inDialog = await page.evaluate(() => !!document.activeElement.closest('[role="dialog"]'))
    if (!inDialog) failures.push('journey: opening the command palette left focus outside the dialog')

    // Tab further than there are stops inside, from both directions. Any
    // escape puts focus on an element behind the overlay.
    let escaped = null
    for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
      await page.keyboard.press(key)
      const outside = await page.evaluate(() => {
        const active = document.activeElement
        if (active.closest('[role="dialog"]')) return null
        return `${active.tagName}${active.className ? '.' + String(active.className).split(' ')[0] : ''}`
      })
      if (outside) { escaped = outside; break }
    }
    if (escaped) failures.push(`journey: Tab escaped the command palette onto ${escaped}, which sits behind the overlay`)

    await page.keyboard.press('Escape')
    await page.waitForTimeout(150)
    const returned = await page.evaluate(() => document.activeElement.id)
    if (returned !== 'journey-anchor') {
      failures.push(`journey: closing the command palette left focus on "${returned || '<body>'}", not the row it was opened from`)
    }
  }

  // 5. The same for the delete dialog, which has the harder version of the
  //    problem: it opens before it knows what the delete would affect, so for
  //    a moment it has no buttons to focus at all.
  await page.goto(BASE + '/vehicles', { waitUntil: 'networkidle' })
  const deleteButton = page.locator('button', { hasText: /^Delete$/ }).first()
  if (await deleteButton.count() === 0) {
    failures.push('journey: no delete button on /vehicles to check the delete dialog with')
  } else {
    await deleteButton.evaluate((node) => { node.id = 'journey-delete'; node.focus() })
    await page.keyboard.press('Enter')
    await page.waitForSelector('[role="dialog"][aria-modal="true"]')
    const named = await page.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"][aria-modal="true"]')
      return {
        focusInside: !!document.activeElement.closest('[role="dialog"]'),
        // A dialog whose aria-labelledby points at an id that does not exist
        // yet has no accessible name at all.
        name: dialog.getAttribute('aria-label')
          || (dialog.getAttribute('aria-labelledby')
            ? (document.getElementById(dialog.getAttribute('aria-labelledby'))?.textContent || '').trim()
            : ''),
      }
    })
    if (!named.focusInside) failures.push('journey: opening the delete dialog left focus outside it')
    if (!named.name) failures.push('journey: the delete dialog has no accessible name while it is still checking what the delete would affect')

    await page.keyboard.press('Escape')
    await page.waitForTimeout(150)
    const back = await page.evaluate(() => document.activeElement.id)
    if (back !== 'journey-delete') {
      failures.push(`journey: closing the delete dialog left focus on "${back || '<body>'}", not the Delete button that opened it`)
    }
  }

  await context.close()
  await browser.close()

  if (failures.length > 0) {
    console.error(`FAIL: ${failures.length} accessibility violations\n`)
    failures.forEach((f) => console.error('  ' + f))
    process.exit(1)
  }
  console.log(`PASS: ${checked} page views (${ROUTES.length} routes x ${VIEWS.length} views) have no WCAG 2.1 A or AA violations, the skip link reaches the content in one stop, a navigation announces the page it loaded, tables name their columns and rows, both modals hold the keyboard inside and hand focus back to what opened them, and no page scrolls sideways on a phone.`)
})()
