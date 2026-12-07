// The accounts pack as a real .xlsx workbook: one sheet for the profit
// statement, one per schedule, one for receivables and one for the
// declaration.
//
// CSV was the old answer and it is the wrong one here. An accountant opening
// this needs the schedules kept apart, the money formatted as money, and the
// reconciliation visible — a single flat file loses all three, and a column of
// bare numbers invites someone to retype them.
import ExcelJS from 'exceljs'
import type { AccountsPack } from '@/lib/accounts-pack'

const MONEY = '#,##0.00;[Red]-#,##0.00'
const INK = 'FF11204A'
const RULE = 'FFD6DCE8'

function sheetName(raw: string): string {
  // Excel refuses > 31 chars and the characters : \ / ? * [ ]
  return raw.replace(/[:\\/?*[\]]/g, ' ').slice(0, 31)
}

function titleBlock(sheet: ExcelJS.Worksheet, company: string, heading: string, period: string, width: number) {
  const name = sheet.addRow([company])
  name.font = { bold: true, size: 14, color: { argb: INK } }
  const title = sheet.addRow([heading])
  title.font = { bold: true, size: 11, color: { argb: INK } }
  const when = sheet.addRow([period])
  when.font = { size: 10, color: { argb: 'FF5B6782' } }
  sheet.addRow([])
  for (const row of [name, title, when]) sheet.mergeCells(row.number, 1, row.number, Math.max(2, width))
}

function headerRow(sheet: ExcelJS.Worksheet, labels: string[]) {
  const row = sheet.addRow(labels)
  row.font = { bold: true, size: 10, color: { argb: INK } }
  row.eachCell((cell) => {
    cell.border = { bottom: { style: 'thin', color: { argb: INK } } }
  })
  return row
}

function totalRow(sheet: ExcelJS.Worksheet, labels: (string | number)[], moneyFrom: number) {
  const row = sheet.addRow(labels)
  row.font = { bold: true, size: 10, color: { argb: INK } }
  row.eachCell((cell, col) => {
    cell.border = { top: { style: 'thin', color: { argb: INK } } }
    if (col >= moneyFrom) cell.numFmt = MONEY
  })
  return row
}

export async function packWorkbook(pack: AccountsPack, company: string): Promise<Buffer> {
  const book = new ExcelJS.Workbook()
  book.creator = company
  book.created = new Date()

  // ---- Profit statement -----------------------------------------------------
  const pl = book.addWorksheet('Profit statement', { views: [{ state: 'frozen', ySplit: 7 }] })
  pl.columns = [{ width: 44 }, { width: 18 }]
  titleBlock(pl, company, 'Profit and loss', pack.period.label, 2)
  headerRow(pl, ['', 'KES'])

  const line = (label: string, value: number, opts: { bold?: boolean; rule?: boolean; indent?: number } = {}) => {
    const row = pl.addRow([label, value])
    row.getCell(2).numFmt = MONEY
    if (opts.bold) row.font = { bold: true, color: { argb: INK } }
    if (opts.indent) row.getCell(1).alignment = { indent: opts.indent }
    if (opts.rule) row.eachCell((cell) => { cell.border = { top: { style: 'thin', color: { argb: RULE } } } })
    return row
  }

  line('Transport revenue (gross billings)', pack.pl.revenue, { bold: true })
  line('Less expressway tolls re-charged at cost', -pack.pl.express, { indent: 1 })
  line('Transport revenue after tolls', pack.pl.netRevenue, { bold: true, rule: true })
  pl.addRow([])
  pl.addRow(['Operating costs']).font = { bold: true, color: { argb: INK } }
  line('Fuel', pack.pl.fuel, { indent: 1 })
  line('Vehicle hire', pack.pl.hire, { indent: 1 })
  line('Servicing and repairs', pack.pl.servicing, { indent: 1 })
  line('Driver wages', pack.pl.wages, { indent: 1 })
  line('Other operating costs', pack.pl.otherExpenses, { indent: 1 })
  line('Total recorded costs', pack.pl.costs, { bold: true, rule: true })
  pl.addRow([])
  const net = line(pack.pl.wages > 0 ? 'Result after recorded costs' : 'Result before unrecorded wages', pack.pl.net, { bold: true, rule: true })
  net.font = { bold: true, size: 11, color: { argb: pack.pl.net < 0 ? 'FFB3261E' : INK } }
  const marginRow = pl.addRow(['Margin on revenue after tolls', pack.pl.netRevenue > 0 ? pack.pl.net / pack.pl.netRevenue : 0])
  marginRow.getCell(2).numFmt = '0.0%'
  pl.addRow([])
  const caveat = pl.addRow(['This is a result after the costs entered into the system. It is not an attested accounting net profit.'])
  caveat.font = { italic: true, size: 9, color: { argb: 'FF5B6782' } }
  pl.mergeCells(caveat.number, 1, caveat.number, 2)

  // ---- One sheet per schedule ----------------------------------------------
  for (const schedule of pack.schedules) {
    const sheet = book.addWorksheet(sheetName(schedule.title.replace(/^Schedule (\d+) — /, 'S$1 ')))
    sheet.columns = [{ width: 38 }, { width: 24 }, { width: 14 }, { width: 18 }]
    titleBlock(sheet, company, schedule.title, pack.period.label, 4)
    const note = sheet.addRow([schedule.note])
    note.font = { italic: true, size: 9, color: { argb: 'FF5B6782' } }
    note.alignment = { wrapText: true }
    sheet.mergeCells(note.number, 1, note.number, 4)
    sheet.addRow([])
    headerRow(sheet, [schedule.rowHeading, 'Detail', schedule.columns.count ?? '', schedule.columns.amount])

    for (const row of schedule.rows) {
      const added = sheet.addRow([row.label, row.detail ?? '', row.count ?? '', row.amount])
      added.getCell(4).numFmt = MONEY
    }
    if (schedule.rows.length === 0) {
      sheet.addRow(['Nothing recorded in this period']).font = { italic: true, color: { argb: 'FF5B6782' } }
    }
    totalRow(sheet, ['Total', '', '', schedule.total], 4)

    // The reconciliation, stated in the file rather than left to be trusted.
    sheet.addRow([])
    const tieRow = sheet.addRow([`Agrees to "${schedule.tie.line}" in the profit statement`, '', '', schedule.tie.expected])
    tieRow.getCell(4).numFmt = MONEY
    tieRow.font = { size: 10, color: { argb: schedule.tie.ok ? 'FF1B7A4B' : 'FFB3261E' } }
    const diffRow = sheet.addRow([schedule.tie.ok ? 'Difference: none' : 'DIFFERENCE — this schedule does not agree', '', '', schedule.tie.difference])
    diffRow.getCell(4).numFmt = MONEY
    diffRow.font = { bold: !schedule.tie.ok, size: 10, color: { argb: schedule.tie.ok ? 'FF1B7A4B' : 'FFB3261E' } }
  }

  // ---- Receivables ----------------------------------------------------------
  const owed = book.addWorksheet('Receivables')
  owed.columns = [{ width: 38 }, { width: 20 }, { width: 14 }, { width: 18 }]
  titleBlock(owed, company, 'Money owed at period end', pack.period.label, 4)
  const owedNote = owed.addRow(['A balance outstanding, not income for the period. Unpaid invoices only.'])
  owedNote.font = { italic: true, size: 9, color: { argb: 'FF5B6782' } }
  owed.mergeCells(owedNote.number, 1, owedNote.number, 4)
  owed.addRow([])
  headerRow(owed, ['Supplier', 'Code', 'Invoices', 'Still owed'])
  for (const row of pack.receivables.rows) {
    owed.addRow([row.label, row.detail ?? '', row.count ?? '', row.amount]).getCell(4).numFmt = MONEY
  }
  if (pack.receivables.rows.length === 0) owed.addRow(['Nothing outstanding']).font = { italic: true }
  totalRow(owed, ['Total owed', '', '', pack.receivables.total], 4)
  owed.addRow([])
  owed.addRow(['Of which past its due date', '', '', pack.receivables.overdue]).getCell(4).numFmt = MONEY
  owed.addRow(['Not yet due', '', '', pack.receivables.current]).getCell(4).numFmt = MONEY

  // ---- Declaration ----------------------------------------------------------
  const dec = book.addWorksheet('What is missing')
  dec.columns = [{ width: 100 }]
  titleBlock(dec, company, 'Completeness of these figures', pack.period.label, 1)
  const verdict = dec.addRow([pack.declaration.settled
    ? 'These figures are complete as far as the system can tell.'
    : 'These figures are NOT confirmed complete. Read the notes below before relying on them.'])
  verdict.font = { bold: true, size: 11, color: { argb: pack.declaration.settled ? 'FF1B7A4B' : 'FFB3261E' } }
  dec.addRow([])
  for (const note of pack.declaration.lines) {
    dec.addRow([note]).alignment = { wrapText: true }
  }
  if (pack.declaration.checks.length > 0) {
    dec.addRow([])
    dec.addRow(['Outstanding record checks']).font = { bold: true, color: { argb: INK } }
    for (const check of pack.declaration.checks) {
      const row = dec.addRow([`${check.state === 'bad' ? 'FAILING' : 'Look at'} — ${check.title}: ${check.detail}`])
      row.alignment = { wrapText: true }
      row.font = { size: 10, color: { argb: check.state === 'bad' ? 'FFB3261E' : 'FF5B6782' } }
    }
  }
  if (!pack.reconciles) {
    dec.addRow([])
    const broken = dec.addRow(['A schedule in this pack does not agree with the profit statement. Treat the pack as unreliable and report it.'])
    broken.font = { bold: true, color: { argb: 'FFB3261E' } }
  }

  const out = await book.xlsx.writeBuffer()
  return Buffer.from(out)
}
